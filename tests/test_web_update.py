"""The Update button: spots a newer build, and only ever clears downloads."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
MODULE = (ROOT / "web" / "src" / "update.ts").as_uri()


def _node(expr: str):
    if shutil.which("node") is None:
        pytest.skip("node not installed")
    script = f"import * as m from {json.dumps(MODULE)};\nconsole.log(JSON.stringify({expr}));"
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def _newer(running, served):
    pair = [dict(zip(("script", "label"), b)) for b in (running, served)]
    return _node(f"m.isNewer({json.dumps(pair[0])}, {json.dumps(pair[1])})")


def test_finds_the_script_in_the_page_we_really_serve():
    page = (ROOT / "web" / "dist" / "index.html").read_text(encoding="utf-8")
    found = _node(f"m.scriptIn({json.dumps(page)})")
    assert found.startswith("/assets/index-") and (ROOT / "web" / "dist" / found[1:]).is_file()


def test_a_new_script_or_a_new_version_is_an_update():
    assert _newer(("/a.js", "1+a"), ("/b.js", "1+a")) is True
    assert _newer(("/a.js", "1+a"), ("/a.js", "2+b")) is True
    assert _newer(("/a.js", "1+a"), ("/a.js", "1+a")) is False


def test_what_could_not_be_read_is_not_an_update():
    assert _newer(("/a.js", ""), ("/a.js", "2+b")) is False
    assert _newer(("/a.js", "1+a"), ("", "")) is False


def test_clearing_the_cache_never_touches_saved_work(client):
    r = client.get("/api/clear-cache")
    assert r.status_code == 200
    assert r.headers["clear-site-data"] == '"cache"'  # "storage" would wipe drafts
    assert r.headers["cache-control"] == "no-store"
