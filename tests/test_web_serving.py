"""FastAPI serves the React build at /, keeps the classic UI at /classic."""
import logging
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST_INDEX = ROOT / "web" / "dist" / "index.html"


def _first_js_asset() -> str:
    m = re.search(r'src="(/assets/[^"]+\.js)"', DIST_INDEX.read_text(encoding="utf-8"))
    assert m, "no /assets/*.js in web/dist/index.html"
    return m.group(1)


def test_root_serves_react_build(client):
    r = client.get("/")
    assert r.status_code == 200
    assert 'id="root"' in r.text and "/assets/" in r.text
    assert r.content == DIST_INDEX.read_bytes()
    assert r.headers["cache-control"] == "no-cache"


def test_assets_served(client):
    r = client.get(_first_js_asset())
    assert r.status_code == 200
    assert "javascript" in r.headers["content-type"]


def test_public_assets_served(client):
    # web/public/assets/* is copied into dist/assets by vite (logo, fonts).
    r = client.get("/assets/logo-mark.svg")
    assert r.status_code == 200
    assert "svg" in r.headers["content-type"]


def test_classic_still_reachable(client):
    r = client.get("/classic")
    assert r.status_code == 200
    assert "/static/app.jsx" in r.text


def test_root_falls_back_to_classic_when_dist_missing(client, monkeypatch, caplog):
    import app.main as main

    monkeypatch.setattr(main, "WEB_DIST", ROOT / "web" / "no-such-dist")
    with caplog.at_level(logging.WARNING, logger="quietshelf.api"):
        r = client.get("/")
    assert r.status_code == 200
    assert "/static/app.jsx" in r.text
    assert any("web/dist missing" in rec.getMessage() for rec in caplog.records)


def test_version_header_on_react_routes(client):
    for path in ("/", _first_js_asset(), "/classic"):
        assert client.get(path).headers.get("x-qs-version"), path


def test_api_routes_not_shadowed(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
