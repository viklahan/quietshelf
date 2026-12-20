"""FastAPI serves the React build at /. The classic UI retired in 1.3.1."""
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


def test_classic_bookmark_lands_on_the_app(client):
    # Temporary (307), not permanent: a 301 cached in a browser would break
    # /classic if prod is ever rolled back to a build that still has it.
    r = client.get("/classic", follow_redirects=False)
    assert r.status_code == 307
    assert r.headers["location"] == "/"


def test_classic_ui_files_are_gone(client):
    assert not (ROOT / "static").exists()
    assert client.get("/static/app.jsx").status_code == 404


def test_root_without_a_build_says_so(client, monkeypatch, caplog):
    import app.main as main

    monkeypatch.setattr(main, "WEB_DIST", ROOT / "web" / "no-such-dist")
    with caplog.at_level(logging.ERROR, logger="quietshelf.api"):
        r = client.get("/")
    assert r.status_code == 503
    assert "python tools/web_build.py" in r.json()["message"]
    assert any("web/dist missing" in rec.getMessage() for rec in caplog.records)


def test_docker_image_ships_the_react_build():
    docker = (ROOT / "Dockerfile").read_text(encoding="utf-8")
    assert "COPY web/dist/ web/dist/" in docker
    assert "static/" not in docker


def test_version_header_on_react_routes(client):
    for path in ("/", _first_js_asset(), "/classic"):
        assert client.get(path).headers.get("x-qs-version"), path


def test_api_routes_not_shadowed(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
