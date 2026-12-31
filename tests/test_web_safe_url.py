"""Casting links come from localStorage and from loaded story-map files,
so they are untrusted: only http(s) URLs may reach an href.

Runs web/src/safeUrl.ts under Node's built-in type stripping (Node >= 23.6).
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
MODULE = (ROOT / "web" / "src" / "safeUrl.ts").as_uri()

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")


def _node(expr: str):
    script = f"import * as m from {json.dumps(MODULE)};\nconsole.log(JSON.stringify({expr}));"
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_safe_http_url_accepts_http_and_https():
    assert _node('m.safeHttpUrl("https://www.pexels.com/video/1/")') == "https://www.pexels.com/video/1/"
    assert _node('m.safeHttpUrl("http://example.com/a")') == "http://example.com/a"


@pytest.mark.parametrize("bad", [
    "javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,<b>x</b>",
    "vbscript:x", "not a url", "", "//evil.example/x",
])
def test_safe_http_url_rejects_other_schemes(bad):
    assert _node(f"m.safeHttpUrl({json.dumps(bad)})") is None


def test_safe_http_url_rejects_non_strings():
    assert _node("[m.safeHttpUrl(null), m.safeHttpUrl(5), m.safeHttpUrl({})]") == [None, None, None]


def test_clean_castings_drops_unsafe_and_malformed_entries():
    raw = {
        "Mara": {"url": "https://www.pexels.com/video/1/"},
        "Evil": {"url": "javascript:alert(document.cookie)"},
        "NoUrl": {},
        "Str": "https://x.example/",
        "Num": {"url": 7},
    }
    assert _node(f"m.cleanCastings({json.dumps(raw)})") == {
        "Mara": {"url": "https://www.pexels.com/video/1/"}
    }


def test_clean_castings_handles_non_objects():
    assert _node('[m.cleanCastings(null), m.cleanCastings([1]), m.cleanCastings("x")]') == [{}, {}, {}]


# --- character pictures --------------------------------------------------------

@pytest.mark.parametrize("ok", [
    "data:image/jpeg;base64,/9j/4AAQ==", "data:image/webp;base64,UklGRg==", "/assets/cast/nora.webp",
])
def test_pictures_held_in_the_map_are_kept(ok):
    assert _node(f"m.safePicture({json.dumps(ok)})") == ok


@pytest.mark.parametrize("bad", [
    "https://tracker.example/p.png", "//tracker.example/p.png", "data:image/svg+xml;base64,PHN2Zz4=",
    "data:text/html;base64,PGI+", "/assets/cast/../../api/x.webp", "javascript:alert(1)", 7, None,
])
def test_pictures_from_anywhere_else_are_dropped(bad):
    got = _node(f"m.cleanPictures({{characters: [{{name: 'A', image: {json.dumps(bad)}}}]}})")
    assert got == {"characters": [{"name": "A"}]}


def test_an_enormous_picture_is_dropped():
    assert _node("m.safePicture('data:image/png;base64,' + 'A'.repeat(500000)) === undefined") is True


def test_pictures_never_reach_the_copy_blurb_and_promote_send():
    assert _node("m.withoutPictures({characters: [{name: 'A', image: '/assets/cast/nora.webp'}]})") == {
        "characters": [{"name": "A"}]}
    ui = (ROOT / "web" / "src" / "components" / "SharedUi.tsx").read_text(encoding="utf-8")
    assert "JSON.stringify(withoutPictures(m))" in ui
    page = (ROOT / "web" / "src" / "pages" / "StoryMapPage.tsx").read_text(encoding="utf-8")
    assert "cleanPictures(raw)" in page
