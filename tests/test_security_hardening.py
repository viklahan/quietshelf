"""Security hardening: three holes an automated review found in code prod serves.

1. Scout had no guard - the one AI endpoint anyone could call without the
   access code or the rate limit, spending the paid provider quota.
2. /api/promote/extract read uploads with no size cap (format had one).
3. /api/format/fetch-cover-image checked the host once, then followed
   redirects anywhere and echoed back whatever content-type came home.
"""
from __future__ import annotations

import io

import httpx
import pytest

# ---------------------------------------------------------------- 1. Scout guard


@pytest.mark.parametrize("path,body", [
    ("/api/scout/harvest", {"sources": ["r/writing"]}),
    ("/api/scout/synthesize", {"material": "m " * 30, "prompt": "p " * 15}),
])
def test_scout_requires_access_code_when_set(client, monkeypatch, path, body):
    monkeypatch.setenv("ACCESS_CODE", "sekrit")
    assert client.post(path, json=body).status_code == 401


def test_scout_synthesize_accepts_correct_code(client, monkeypatch):
    monkeypatch.setenv("ACCESS_CODE", "sekrit")
    from app.providers import registry

    class _Fake:
        def generate(self, *a, **kw):
            return "topic cards"

    monkeypatch.setattr(registry, "get_provider", lambda: _Fake())
    r = client.post("/api/scout/synthesize",
                    json={"material": "m " * 30, "prompt": "p " * 15},
                    headers={"X-Access-Code": "sekrit"})
    assert r.status_code == 200


# ---------------------------------------------------- 2. promote/extract caps


def test_promote_extract_rejects_oversize_upload(client, monkeypatch):
    monkeypatch.setenv("MAX_UPLOAD_MB", "1")
    big = b"word " * (1024 * 1024 // 5 + 10)  # just over 1 MB
    r = client.post("/api/promote/extract",
                    files={"file": ("big.txt", io.BytesIO(big), "text/plain")})
    assert r.status_code == 413


def test_promote_extract_corrupt_docx_is_415_not_500(client):
    r = client.post("/api/promote/extract",
                    files={"file": ("x.docx", io.BytesIO(b"not a zip"), "application/octet-stream")})
    assert r.status_code == 415


def test_promote_extract_still_works(client):
    r = client.post("/api/promote/extract",
                    files={"file": ("s.txt", io.BytesIO(b"one two three"), "text/plain")})
    assert r.status_code == 200
    assert r.json() == {"text": "one two three", "word_count": 3}


# ------------------------------------------------- 3. fetch-cover-image proxy

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def _route(monkeypatch, handler):
    """Point the router's outbound client at a fake network; record every URL hit."""
    from app.services.format import router as fr
    seen: list[str] = []

    def _h(request: httpx.Request) -> httpx.Response:
        seen.append(str(request.url))
        return handler(request)

    monkeypatch.setattr(fr, "_image_client",
                        lambda: httpx.AsyncClient(transport=httpx.MockTransport(_h)))
    return seen


def _fetch(client, url):
    return client.post("/api/format/fetch-cover-image", data={"url": url})


def test_cover_fetch_happy_path_sets_nosniff(client, monkeypatch):
    _route(monkeypatch, lambda r: httpx.Response(200, content=PNG, headers={"content-type": "image/png"}))
    r = _fetch(client, "https://images.unsplash.com/photo-1")
    assert r.status_code == 200
    assert r.content == PNG
    assert r.headers["content-type"] == "image/png"
    assert r.headers["x-content-type-options"] == "nosniff"


def test_cover_fetch_does_not_follow_redirect_off_allowlist(client, monkeypatch):
    def h(req):
        if req.url.host == "images.unsplash.com":
            return httpx.Response(302, headers={"location": "http://169.254.169.254/latest/meta-data/"})
        return httpx.Response(200, content=b"SECRET", headers={"content-type": "image/png"})

    seen = _route(monkeypatch, h)
    r = _fetch(client, "https://images.unsplash.com/photo-1")
    assert r.status_code == 502
    assert all("169.254" not in u for u in seen), seen


def test_cover_fetch_follows_redirect_within_allowlist(client, monkeypatch):
    def h(req):
        if req.url.host == "pixabay.com":
            return httpx.Response(301, headers={"location": "https://cdn.pixabay.com/p/1.jpg"})
        return httpx.Response(200, content=PNG, headers={"content-type": "image/jpeg"})

    _route(monkeypatch, h)
    assert _fetch(client, "https://pixabay.com/get/1").status_code == 200


def test_cover_fetch_gives_up_on_redirect_loops(client, monkeypatch):
    _route(monkeypatch, lambda r: httpx.Response(302, headers={"location": str(r.url)}))
    assert _fetch(client, "https://images.pexels.com/loop").status_code == 502


@pytest.mark.parametrize("url", [
    "http://images.unsplash.com/photo-1",             # plaintext
    "https://images.unsplash.com@evil.example/x",     # userinfo trick
    "https://images.unsplash.com.evil.example/x",     # suffix trick
    "https://evil.example/x?u=images.unsplash.com",   # query trick
    "file:///etc/passwd",
])
def test_cover_fetch_rejects_untrusted_urls(client, monkeypatch, url):
    seen = _route(monkeypatch, lambda r: httpx.Response(200, content=PNG, headers={"content-type": "image/png"}))
    assert _fetch(client, url).status_code == 422
    assert seen == []


def test_cover_fetch_refuses_non_image_content(client, monkeypatch):
    _route(monkeypatch, lambda r: httpx.Response(
        200, content=b"<script>alert(1)</script>", headers={"content-type": "text/html"}))
    assert _fetch(client, "https://images.unsplash.com/photo-1").status_code == 502


def test_cover_fetch_refuses_oversize_image(client, monkeypatch):
    from app.services.format import router as fr
    monkeypatch.setattr(fr, "COVER_IMAGE_MAX_BYTES", 1000)
    _route(monkeypatch, lambda r: httpx.Response(
        200, content=b"\xff" * 5000, headers={"content-type": "image/jpeg"}))
    assert _fetch(client, "https://images.unsplash.com/photo-1").status_code == 502


def test_visitor_cannot_invent_an_address_to_dodge_the_rate_limit():
    from types import SimpleNamespace
    from app.deps import client_ip
    req = SimpleNamespace(headers={"x-forwarded-for": "1.2.3.4, 203.0.113.9"}, client=None)
    assert client_ip(req) == "203.0.113.9"


def test_outgoing_urls_are_not_logged():
    # Pixabay's key and writers' search terms travel in query strings.
    import logging
    import app.main  # noqa: F401
    assert not logging.getLogger("httpx").isEnabledFor(logging.INFO)
