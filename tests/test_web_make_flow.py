"""Promote video flow state: web/src/make/flowState.ts run under Node."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

MODULE = (Path(__file__).resolve().parents[1] / "web" / "src" / "make" / "flowState.ts").as_uri()

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")


def _node(body: str):
    script = f"import * as m from {json.dumps(MODULE)};\nconst r = (() => {{{body}}})();\nconsole.log(JSON.stringify(r));"
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, timeout=30, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


CARD = ("(i, extra={}) => ({index:i,startTime:'0:00',endTime:'0:05',excerpt:'scene '+i,mood:'calm',"
        "moodTone:'ember',clipDurationSeconds:5,terms:[],cast:[],needsRemap:false,...extra})")
CLIP = "{id:1,url:'u',thumb_url:'t',video_url:'v',preview_url:'p',title:'x',duration:6,photographer:'p'}"
WORDS = "(n) => Array.from({length:n},(_, i)=>'w'+i).join(' ')"


def test_script_edit_after_scenes_clears_scenes_picks_and_voice():
    r = _node(f"const C = {CARD}; let s = {{...m.initialFlow(), scenes:[C(1,{{clip:{CLIP}}})], voiceKey:'k', step:'voice'}};"
              "s = m.flowReducer(s, {type:'script', text:'new'});"
              "return [s.scenes, s.voiceKey, s.step, s.script]")
    assert r == [[], "", "script", "new"]


def test_pick_keeps_voice():
    r = _node(f"const C = {CARD}; let s = {{...m.initialFlow(), scenes:[C(1),C(2)], voiceKey:'k', voice:'v'}};"
              f"s = m.flowReducer(s, {{type:'pick', index:2, clip:{CLIP}}});"
              "return [s.voiceKey, s.scenes.map(c => !!c.clip)]")
    assert r == ["k", [False, True]]


def test_voice_change_clears_voice_key():
    assert _node("let s = {...m.initialFlow(), voiceKey:'k', voice:'a'};"
                 "s = m.flowReducer(s, {type:'voice', id:'b'}); return [s.voice, s.voiceKey]") == ["b", ""]


def test_main_button_labels():
    r = _node(f"""
      const C = {CARD}; const W = {WORDS};
      const b = (o) => m.mainButton({{...m.initialFlow(), ...o}});
      const out = {{}};
      out.empty = b({{}});
      out.big = b({{script: W(1001)}});
      out.find = b({{script: W(300)}});
      const two = [C(1,{{clip:{CLIP}}}), C(2), C(3)];
      out.unpicked = b({{step:'scenes', scenes:two}});
      out.picked = b({{step:'scenes', scenes:[C(1,{{clip:{CLIP}}})]}});
      const sc = [C(1)];
      out.unvoiced = b({{step:'voice', scenes:sc, voice:'v', voiceKey:''}});
      out.voiced = b({{step:'voice', scenes:sc, voice:'v', voiceKey:m.sceneVoiceKey(sc,'v')}});
      out.video = b({{step:'video', scenes:sc}});
      return out;
    """)
    assert r["empty"]["disabled"] and "100" in r["empty"]["why"]
    assert r["big"]["disabled"] and r["big"]["why"] == "Scripts are limited to 1,000 words for now - this one has 1001."
    assert (r["find"]["label"], r["find"]["to"], r["find"]["disabled"]) == ("Find my scenes", "map", False)
    assert r["unpicked"]["label"] == "Next: Voice — 2 scenes without a clip" and not r["unpicked"]["disabled"]
    assert r["picked"]["label"] == "Next: Voice →"
    assert r["unvoiced"]["disabled"] and r["unvoiced"]["why"] == "Record the voice first"
    assert (r["voiced"]["label"], r["voiced"]["disabled"], r["voiced"]["to"]) == ("Next: Video →", False, "video")
    assert (r["video"]["label"], r["video"]["to"]) == ("Download MP4", None)


def test_count_words_matches_server_split():
    assert _node("return [m.countWords('a\\r\\nb  [music]\\tc'), m.countWords('  \\n '), m.countWords(' x ')]") == [4, 0, 1]


def test_load_flow_survives_garbage():
    r = _node("const i = JSON.stringify(m.initialFlow());"
              "return [null, '{', '{\"version\":0}', '', '[]'].map(x => JSON.stringify(m.loadFlow(x)) === i)")
    assert r == [True] * 5
    r = _node(f"const C = {CARD}; const s = {{...m.initialFlow(), script:'hi', shape:'vertical', scenes:[C(1,{{clip:{CLIP}}})],"
              "voice:'v', voiceKey:'k', step:'voice', selected:0, title:'T', grounded:true};"
              "const back = m.loadFlow(m.saveFlow({...s, mapping:true}));"
              "return [JSON.stringify(back) === JSON.stringify({...s, mapping:false}), JSON.parse(m.saveFlow(s)).version]")
    assert r == [True, 1]


def test_durations_rewrite_scene_times():
    # Same outcome as PromotePage.applyRealDurations: cumulative times from the
    # real recorded lengths; cards without a duration are left alone.
    r = _node(f"const C = {CARD}; let s = {{...m.initialFlow(), scenes:[C(1),C(2),C(3)]}};"
              "s = m.flowReducer(s, {type:'durations', durs:[{index:1,seconds:4.2},{index:3,seconds:61.4}]});"
              "return s.scenes.map(c => [c.startTime, c.endTime, c.clipDurationSeconds])")
    assert r == [["0:00", "0:04", 4], ["0:00", "0:05", 5], ["0:04", "1:06", 61]]


def _load(state_json: str):
    return _node("const s = m.loadFlow(JSON.stringify({version:1, state:" + state_json + "}));"
                 "const b = m.mainButton(s); return {s, b};")


@pytest.mark.parametrize("bad", ["[null]", "[1]", "[{}]", "[{index:1,excerpt:2}]", "[{index:'1',excerpt:'a'}]"])
def test_load_flow_drops_whole_scene_list_when_any_scene_is_invalid(bad):
    good = "{index:1,excerpt:'ok'}"
    r = _load("{script:'hi', scenes:[" + good + "," + bad[1:-1] + "], step:'voice', selected:1, voiceKey:'k', voice:'v'}")
    s = r["s"]
    assert (s["scenes"], s["step"], s["selected"], s["voiceKey"]) == ([], "script", 0, "")
    assert s["script"] == "hi" and s["voice"] == "v"


def test_load_flow_fills_safe_defaults_for_a_minimal_scene():
    r = _load("{scenes:[{index:3,excerpt:'x'}], step:'scenes'}")
    c = r["s"]["scenes"][0]
    assert c["index"] == 3 and c["excerpt"] == "x" and c["terms"] == [] and c["cast"] == []
    assert c["needsRemap"] is False and isinstance(c["startTime"], str) and c["moodTone"] == "neutral"
    assert r["s"]["step"] == "scenes"
    # a malformed clip is dropped, the scene survives
    r = _load("{scenes:[{index:3,excerpt:'x',clip:5}], step:'scenes'}")
    assert "clip" not in r["s"]["scenes"][0]


def test_selected_is_clamped_everywhere():
    r = _load("{scenes:[{index:1,excerpt:'a'},{index:2,excerpt:'b'}], step:'scenes', selected:99}")
    assert r["s"]["selected"] == 1
    r = _node("let s = {...m.initialFlow(), selected:5};"
              "s = m.flowReducer(s, {type:'scenes', cards:[{index:1,excerpt:'a'}]}); const a = s.selected;"
              "s = m.flowReducer(s, {type:'select', index:9}); const b = s.selected;"
              "s = m.flowReducer(s, {type:'select', index:-3}); const c = s.selected;"
              "s = m.flowReducer({...m.initialFlow()}, {type:'select', index:4});"
              "return [a, b, c, s.selected]")
    assert r == [0, 0, 0, 0]


def test_step_without_scenes_is_downgraded_and_never_enabled():
    for st in ("scenes", "voice", "video"):
        assert _load("{step:'" + st + "', scenes:[]}")["s"]["step"] == "script"
        b = _node(f"return m.mainButton({{...m.initialFlow(), step:'{st}'}})")
        assert b["disabled"] is True and b["why"]


# --- footage cache -----------------------------------------------------------

CACHE = (Path(__file__).resolve().parents[1] / "web" / "src" / "make" / "footageCache.ts").as_uri()


def _cache(body: str):
    script = f"import * as c from {json.dumps(CACHE)};\nconst r = await (async () => {{{body}}})();\nconsole.log(JSON.stringify(r));"
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, timeout=30, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_prefetch_dedupes_in_flight():
    r = _cache("let n = 0; let go; const gate = new Promise((res) => { go = res; });"
               "const f = async () => { n += 1; await gate; return {clips:[], has_more:false}; };"
               "const a = c.prefetch('Sea  Waves', 'landscape', f); const b = c.prefetch('sea waves', 'landscape', f);"
               "go(); await a; await b;"
               "await c.prefetch('sea waves', 'landscape', f);"  # cached now: still no new call
               "return {n, hit: !!c.getClips(c.cacheKey('sea waves','landscape',1))};")
    assert r == {"n": 1, "hit": True}


def test_prefetch_failure_is_swallowed_and_retryable():
    r = _cache("let n = 0; const f = async () => { n += 1; throw new Error('x'); };"
               "await c.prefetch('t', '', f); await c.prefetch('t', '', f);"
               "return {n, hit: !!c.getClips(c.cacheKey('t','',1))};")
    assert r == {"n": 2, "hit": False}


def test_cache_evicts_oldest_past_200():
    r = _cache("for (let i = 0; i < 201; i++) c.putClips('k'+i, {clips:[], has_more:false});"
               "return [c.getClips('k0') === undefined, c.getClips('k1') !== undefined, c.getClips('k200') !== undefined];")
    assert r == [True, True, True]


def test_cache_key_normalises_term_spacing_and_case():
    r = _cache("return [c.cacheKey('  Sea \\t WAVES ', 'landscape', 1) === c.cacheKey('sea waves', 'landscape', 1),"
               "c.cacheKey('a', 'landscape', 1) !== c.cacheKey('a', 'portrait', 1),"
               "c.cacheKey('a', '', 1) !== c.cacheKey('a', '', 2),"
               "c.cacheKey('x'.repeat(150), '', 1) === c.cacheKey('x'.repeat(100), '', 1)];")
    assert r == [True, True, True, True]
