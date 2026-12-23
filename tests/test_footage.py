"""Pexels clips under each Promote scene. No test here touches the network."""
import httpx
import pytest

from app.services.promote import footage


def _video(i, **over):
    return {"id": i, "url": f"https://www.pexels.com/video/rainy-nights-{i}/", "duration": 10,
            "image": f"https://images.pexels.com/videos/{i}/a.jpeg?auto=compress&h=630&w=1200",
            "user": {"name": "Imeel"}, **over}


@pytest.fixture()
def pexels(monkeypatch):
    """Fake Pexels: set .status/.body; every request lands in .requests."""
    class Fake:
        status = 200
        body = {"videos": [_video(1)], "next_page": "https://api.pexels.com/v1/v1/broken"}
        requests: list = []
    fake = Fake()
    fake.requests = []

    def handle(request):
        fake.requests.append(request)
        return httpx.Response(fake.status, json=fake.body)

    monkeypatch.setenv("PEXELS_API_KEY", "secret-key")
    monkeypatch.setattr(footage, "_client", lambda: httpx.Client(transport=httpx.MockTransport(handle)))
    footage._cache.clear()
    yield fake
    footage._cache.clear()


def test_returns_clips(client, pexels):
    r = client.get("/api/promote/footage", params={"term": "rain window", "orientation": "portrait", "page": 2})
    assert r.status_code == 200
    assert r.json() == {"has_more": True, "clips": [{
        "id": 1, "url": "https://www.pexels.com/video/rainy-nights-1/", "title": "rainy nights",
        "thumb_url": f"https://images.pexels.com/videos/1/a.jpeg?{footage.THUMB_QUERY}",
        "duration": 10, "photographer": "Imeel"}]}
    sent = pexels.requests[0]
    assert dict(sent.url.params) == {"query": "rain window", "per_page": "15", "page": "2", "orientation": "portrait"}
    assert sent.headers["authorization"] == "secret-key"
    assert "secret-key" not in r.text


def test_repeat_search_is_served_from_cache(client, pexels):
    for term in ("rain window", " Rain  window "):
        assert client.get("/api/promote/footage", params={"term": term}).status_code == 200
    assert len(pexels.requests) == 1
    client.get("/api/promote/footage", params={"term": "rain window", "page": 2})
    assert len(pexels.requests) == 2


def test_drops_clips_with_untrusted_links(client, pexels):
    pexels.body = {"videos": [_video(1, url="javascript:alert(1)"), _video(2, image="https://evil.example/x.jpg"),
                              _video(3, url="https://pexels.com.evil.example/"), _video(4)]}
    data = client.get("/api/promote/footage", params={"term": "x"}).json()
    assert [c["id"] for c in data["clips"]] == [4]
    assert data["has_more"] is False


@pytest.mark.parametrize("status", [401, 429, 500])
def test_pexels_trouble_is_an_error_not_an_empty_result(client, pexels, status):
    pexels.status = status
    r = client.get("/api/promote/footage", params={"term": "x"})
    assert r.status_code == 503 and r.json()["detail"]
    pexels.status = 200  # and the failure was not cached
    assert client.get("/api/promote/footage", params={"term": "x"}).status_code == 200


def test_missing_key_is_reported(client, pexels, monkeypatch):
    monkeypatch.setenv("PEXELS_API_KEY", "")
    assert client.get("/api/promote/footage", params={"term": "x"}).status_code == 503
    assert pexels.requests == []


@pytest.mark.parametrize("params", [{}, {"term": "  "}, {"term": "x" * 101}, {"term": "x", "page": 0},
                                    {"term": "x", "orientation": "sideways"}])
def test_bad_input_never_reaches_pexels(client, pexels, params):
    assert client.get("/api/promote/footage", params=params).status_code == 422
    assert pexels.requests == []


def test_browsing_clips_does_not_spend_the_ai_allowance(client, pexels, monkeypatch):
    from app import deps
    from app.ratelimit import RateLimiter
    ai = RateLimiter(limit=1)
    monkeypatch.setattr(deps, "_rate_limiter", ai)
    monkeypatch.setattr(deps, "_footage_limiter", RateLimiter(limit=2))
    codes = [client.get("/api/promote/footage", params={"term": "x"}).status_code for _ in range(3)]
    assert codes == [200, 200, 429]
    assert ai.allow("testclient")


def test_access_code_still_applies(client, pexels, monkeypatch):
    monkeypatch.setenv("ACCESS_CODE", "sesame")
    assert client.get("/api/promote/footage", params={"term": "x"}).status_code == 401
