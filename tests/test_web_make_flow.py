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
              "voice:'v', voiceKey:'k', step:'voice', selected:1, title:'T', grounded:true};"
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
