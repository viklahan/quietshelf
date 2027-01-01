"""#make Step 4 (Video) and the extras drawer: the pure pieces, run under Node."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

WEB_SRC = Path(__file__).resolve().parents[1] / "web" / "src"
FLOW = (WEB_SRC / "make" / "flowState.ts").as_uri()
EXTRAS = (WEB_SRC / "make" / "extras.ts").as_uri()
OPTIONS = (WEB_SRC / "videoOptions.ts").as_uri()

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")

CARD = ("(i, extra={}) => ({index:i,startTime:'0:00',endTime:'0:05',excerpt:'scene '+i,mood:'calm',"
        "moodTone:'ember',clipDurationSeconds:5,terms:['sea'],cast:[],needsRemap:false,...extra})")
CLIP = ("(id, extra={}) => ({id, url:'https://www.pexels.com/video/'+id+'/', thumb_url:'https://t/'+id,"
        "video_url:'https://v/'+id+'.mp4', preview_url:'https://p/'+id, title:'x', duration:6, photographer:'p', ...extra})")


def _run(uri: str, body: str):
    script = (f"import * as m from {json.dumps(uri)};\nconst C = {CARD};\nconst K = {CLIP};\n"
              f"const r = (() => {{{body}}})();\nconsole.log(JSON.stringify(r));")
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, timeout=30, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


# --- flow state: fade and captions --------------------------------------------

def test_new_flow_defaults_to_short_fade_with_captions():
    assert _run(FLOW, "const s = m.initialFlow(); return [s.fade, s.captions]") == [0.5, True]


def test_fade_and_captions_actions_keep_the_voice():
    r = _run(FLOW, "let s = {...m.initialFlow(), scenes:[C(1)], voice:'v', voiceKey:'k', step:'video'};"
                   "s = m.flowReducer(s, {type:'fade', seconds:1}); const a = s.fade;"
                   "s = m.flowReducer(s, {type:'fade', seconds:0}); const b = s.fade;"
                   "s = m.flowReducer(s, {type:'captions', on:false});"
                   "return [a, b, s.captions, s.voiceKey, s.step]")
    assert r == [1, 0, False, "k", "video"]


def test_fade_ignores_values_that_are_not_a_choice():
    r = _run(FLOW, "let s = m.initialFlow();"
                   "return [0.7, -1, NaN, '1', null].map(x => m.flowReducer(s, {type:'fade', seconds:x}).fade)")
    assert r == [0.5] * 5


def test_older_saved_flows_load_with_the_defaults():
    # A 1.6-era save has no fade or captions fields: it must still load, with defaults.
    r = _run(FLOW, "const old = JSON.stringify({version:1, state:{script:'hi', scenes:[{index:1, excerpt:'a'}], step:'video'}});"
                   "const s = m.loadFlow(old); return [s.fade, s.captions, s.step, s.script]")
    assert r == [0.5, True, "video", "hi"]


def test_fade_and_captions_survive_a_reload_and_garbage_falls_back():
    r = _run(FLOW, "const s = {...m.initialFlow(), fade:0, captions:false};"
                   "const back = m.loadFlow(m.saveFlow(s));"
                   "const bad = m.loadFlow(JSON.stringify({version:1, state:{fade:0.7, captions:'no'}}));"
                   "return [back.fade, back.captions, bad.fade, bad.captions, JSON.parse(m.saveFlow(s)).version]")
    assert r == [0, False, 0.5, True, 1]


# --- shared video options -------------------------------------------------------

def test_fade_choices_and_shapes():
    r = _run(OPTIONS, "return [m.FADES.map(f => [f.label, f.s]), m.VIDEO_SHAPES.map(s => [s.id, s.w, s.h]),"
                      "['vertical','square','horizontal','both','',null].map(x => m.videoSize(x).id)]")
    assert r[0] == [["Cut", 0], ["Short fade", 0.5], ["Long fade", 1]]
    assert r[1] == [["horizontal", 1280, 720], ["vertical", 720, 1280], ["square", 720, 720]]
    assert r[2] == ["vertical", "square", "horizontal", "horizontal", "horizontal", "horizontal"]


# --- extras ---------------------------------------------------------------------

def test_shot_list_text_reads_as_plain_text():
    r = _run(EXTRAS, "return m.shotListText([C(1, {clip:K(7)}), C(2, {terms:['fog','pier'], mood:''})], 'The Light')")
    assert r == ("The Light\n\n"
                 "01 · 0:00–0:05 · calm\nscene 1\nSearch: sea\nClip: https://www.pexels.com/video/7/\n\n"
                 "02 · 0:00–0:05\nscene 2\nSearch: fog / pier\n")


def test_shot_list_text_without_a_title_starts_at_scene_one():
    assert _run(EXTRAS, "return m.shotListText([C(1)], '')").startswith("01 · ")


def test_clip_links_list_only_safe_picked_clips_in_order():
    r = _run(EXTRAS, "return m.clipLinks([C(1, {clip:K(7)}), C(2), C(3, {clip:K(9, {url:'javascript:alert(1)'})}), C(4, {clip:K(4)})])")
    assert r == [{"index": 1, "url": "https://www.pexels.com/video/7/"}, {"index": 4, "url": "https://www.pexels.com/video/4/"}]


def test_clip_urls_map_scene_numbers_to_safe_video_files():
    r = _run(EXTRAS, "return Array.from(m.clipUrlsFor([C(1, {clip:K(7)}), C(2), C(3, {clip:K(9, {video_url:'data:x'})})]).entries())")
    assert r == [[1, "https://v/7.mp4"]]


def test_other_sites_get_the_same_search():
    r = _run(EXTRAS, "return m.otherSites('rain & window').map(x => [x.label, x.url])")
    assert r == [["Pixabay", "https://pixabay.com/videos/search/rain%20%26%20window/"],
                 ["Coverr", "https://coverr.co/s?q=rain"],
                 ["Mixkit", "https://mixkit.co/free-stock-video/?q=rain%20%26%20window"]]


def test_file_base_is_a_safe_slug_with_a_fallback():
    r = _run(EXTRAS, "return [m.fileBase('The Light — at Night!', 'x'), m.fileBase('', 'quiet-shelf-video'), m.fileBase('!!!', 'f'),"
                     "m.fileBase('a'.repeat(60), 'f').length]")
    assert r == ["the-light-at-night", "quiet-shelf-video", "f", 40]


# --- the page ---------------------------------------------------------------------

def test_video_step_replaces_the_placeholder_and_the_drawer_is_its_own_file():
    page = (WEB_SRC / "pages" / "make" / "MakePage.tsx").read_text(encoding="utf-8")
    assert "Coming next" not in page
    assert "<VideoStep" in page and "<ExtrasDrawer" in page
    assert "<details" not in page  # the drawer lives in ExtrasDrawer.tsx
    assert len(page.splitlines()) <= 440
    step = (WEB_SRC / "pages" / "make" / "VideoStep.tsx").read_text(encoding="utf-8")
    assert "Upload to YouTube is coming." in step
    assert "Record the voice first" in step
    assert "exportVideo" in step and "loadVoice" in step
