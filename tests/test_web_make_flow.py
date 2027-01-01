"""Promote video flow state: web/src/make/flowState.ts run under Node."""
import json
import re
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
      out.big = b({{script: W(1121)}});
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
    assert r["big"]["disabled"] and r["big"]["why"] == "Keep it close to 1,000 words. This one has 1,121; anything up to 1,100 is fine."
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
              "return [JSON.stringify(back) === JSON.stringify({...s, mapping:false, partial:true}), JSON.parse(m.saveFlow(s)).version]")
    assert r == [True, 1]


def test_durations_rewrite_scene_times():
    # Cumulative times from the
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


def test_cache_key_trims_after_the_100_char_cap():
    # The server does [:100].strip(): a space at char 100 must not make a different key.
    r = _cache("const t = 'x'.repeat(99) + ' tail';"
               "return c.cacheKey(t, '', 1) === c.cacheKey('x'.repeat(99), '', 1);")
    assert r is True


def test_when_ready_returns_the_in_flight_prefetch():
    r = _cache("let go; const gate = new Promise((res) => { go = res; });"
               "const f = async () => { await gate; return {clips:[], has_more:false}; };"
               "const k = c.cacheKey('fog', 'portrait', 1);"
               "const before = c.whenReady(k) === undefined;"
               "const p = c.prefetch('fog', 'portrait', f);"
               "const during = c.whenReady(k) instanceof Promise;"
               "go(); await c.whenReady(k);"
               "return [before, during, !!c.getClips(k), c.whenReady(k) === undefined];")
    assert r == [True, True, True, True]


def test_map_done_keeps_the_scene_the_writer_moved_to():
    # Scenes show while the stream is still running; finishing must not yank the selection back.
    r = _node(f"const C = {CARD}; let s = {{...m.initialFlow(), mapping:true, scenes:[C(1),C(2),C(3)], step:'scenes', selected:2}};"
              "s = m.flowReducer(s, {type:'mapDone', title:'T'}); const a = [s.step, s.selected, s.mapping];"
              "let t = {...m.initialFlow(), mapping:true, scenes:[C(1),C(2)], step:'script', selected:1};"
              "t = m.flowReducer(t, {type:'mapDone', title:'T'}); return [a, [t.step, t.selected]];")
    assert r == [["scenes", 2, False], ["scenes", 0]]


# --- #make page --------------------------------------------------------------

WEB_SRC = Path(__file__).resolve().parents[1] / "web" / "src"


def test_promote_is_the_video_maker_and_old_make_links_reach_it():
    app = (WEB_SRC / "App.tsx").read_text(encoding="utf-8")
    assert "tab === 'promote') view = <MakePage />" in app
    assert "raw === 'make' ? 'promote' : raw" in app
    assert "onNavigate('promote')" in (WEB_SRC / "pages" / "ScoutPage.tsx").read_text(encoding="utf-8")
    for gone in ("PromotePage", "NarrateStudio", "VideoStudio"):
        assert not (WEB_SRC / "pages" / f"{gone}.tsx").exists()


OLD_CARD = "(i, extra={}) => ({...C(i), excerpt:'Old scene ' + i + ' here.', ...extra})"


def test_work_left_on_the_old_promote_page_is_brought_over():
    r = _node(f"""const C = {CARD}; const O = {OLD_CARD}; const clip = {CLIP};
      const res = JSON.stringify({{segs:[O(1,{{clip}}), O(2)], groundedBy:{{n:3, fabricated:true}}, found:{{}}}});
      const a = (f, x, d) => {{ const o = m.adoptOldPromote(f, x, d); return [o.flow.script, o.flow.scenes.length, o.flow.step, o.used, !!o.flow.scenes[0]?.clip, o.flow.cast]; }};
      const e = m.initialFlow();
      return [a(e, res, 'Old scene 1 here.\\n\\nOld scene 2 here.'), a(e, res, 'I rewrote it since.'), a(e, null, 'Only a draft.'),
              a({{...e, script:'mine'}}, res, 'x'), a(e, 'not json', ''), a(e, '{{"segs":[null]}}', null)];""")
    cast = {"n": 3, "fabricated": True}
    both = ["qs.promote.lastresult", "qs.draft.promote"]
    text = "Old scene 1 here.\n\nOld scene 2 here."
    assert r[0] == [text, 2, "scenes", both, True, cast]
    # a draft changed since is not lost: it stays where it was
    assert r[1] == [text, 2, "scenes", both[:1], True, cast]
    assert r[2] == ["Only a draft.", 0, "script", both[1:], False, None]
    assert r[3] == ["mine", 0, "script", [], False, None]
    assert r[4] == r[5] == ["", 0, "script", [], False, None]


def test_imagined_cast_and_missed_words_stay_with_the_scenes():
    r = _node(f"""const C = {CARD}; let s = {{...m.initialFlow(), mapping:true, scenes:[C(1)]}};
      s = m.flowReducer(s, {{type:'cast', cast:{{n:2, fabricated:true}}}});
      s = m.flowReducer(s, {{type:'mapDone', title:'T', missed:12}});
      const back = m.loadFlow(m.saveFlow(s)); const next = m.flowReducer(back, {{type:'script', text:'new'}});
      return [back.cast, back.missed, next.cast, next.missed];""")
    assert r == [{"n": 2, "fabricated": True}, 12, None, 0]
    src = (WEB_SRC / "pages" / "make" / "ScenesStep.tsx").read_text(encoding="utf-8")
    assert "imagined cast, on your request" in src and "make it into a scene" in src


def test_make_pages_use_no_browser_dialogs():
    files = list((WEB_SRC / "pages" / "make").glob("*.tsx"))
    assert files, "web/src/pages/make missing"
    for f in files:
        t = f.read_text(encoding="utf-8")
        for needle in ("window.confirm", "window.alert", "confirm(", "alert(", "prompt("):
            assert needle not in t, f"{f.name}: {needle}"


SCENES = (WEB_SRC / "make" / "scenes.ts").as_uri()
CARDS = (WEB_SRC / "make" / "cards.ts").as_uri()


def _mod(uri: str, body: str):
    script = f"import * as s from {json.dumps(uri)};\nconst C = {CARD};\nconst r = (() => {{{body}}})();\nconsole.log(JSON.stringify(r));"
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, timeout=30, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_pexels_orientation_moved_to_cards():
    assert _mod(CARDS, "return ['horizontal','vertical','square','both',''].map(s.pexelsOrientation)") == \
        ["landscape", "portrait", "square", "", ""]


def test_order_chunks_renumbers_counts_pending_and_keeps_picks():
    r = _mod(SCENES, f"""
      const clip = {CLIP};
      const buf = {{0:[C(1,{{excerpt:'a'}}),C(2,{{excerpt:'b'}})], 2:[C(1,{{excerpt:'e'}})]}};
      const prev = [C(1,{{excerpt:'b', clip}})];
      const o = s.orderChunks(buf, 3, prev);
      return [o.pending, o.cards.map(c => [c.index, c.excerpt, !!c.clip])];
    """)
    assert r == [1, [[1, "a", False], [2, "b", True], [3, "e", False]]]


def test_remap_spans_grow_short_runs_to_the_minimum():
    r = _mod(SCENES, """
      const W = (n) => Array.from({length:n},(_, i)=>'w'+i).join(' ');
      const sc = [C(1,{excerpt:W(60)}), C(2,{excerpt:W(10), needsRemap:true}), C(3,{excerpt:W(60)}), C(4,{excerpt:W(60)})];
      return [s.remapSpans(sc, 100), s.remapSpans(sc.map(c => ({...c, needsRemap:false})), 100),
              s.remapSpans([C(1,{excerpt:W(5), needsRemap:true})], 100)];
    """)
    assert r[0] == {"needed": True, "spans": [{"a": 0, "b": 3}]}  # same growth as the old page
    assert r[1] == {"needed": False, "spans": []}
    assert r[2] == {"needed": True, "spans": []}


def test_splice_remapped_replaces_the_span_and_renumbers():
    r = _mod(SCENES, f"""
      const clip = {CLIP};
      const sc = [C(1,{{excerpt:'a', clip}}), C(2,{{excerpt:'b', needsRemap:true}}), C(3,{{excerpt:'c'}})];
      const out = s.spliceRemapped(sc, 'b', 1, [C(1,{{excerpt:'b1'}}), C(2,{{excerpt:'b2'}})]);
      const miss = s.spliceRemapped(sc, 'zzz', 1, [C(1)]);
      return [out.map(c => [c.index, c.excerpt, !!c.clip, c.needsRemap]), miss === sc];
    """)
    assert r == [[[1, "a", True, False], [2, "b1", False, False], [3, "b2", False, False], [4, "c", False, False]], True]


def test_record_casting_only_adds_names_not_already_cast():
    r = _mod(SCENES, """
      const clip = {id:9, url:'https://www.pexels.com/video/9/', video_url:'v'};
      const a = s.recordCasting({Mara:{url:'https://old/'}}, ['Mara','Jon'], clip);
      const same = {Mara:{url:'https://old/'}};
      const b = s.recordCasting(same, ['Mara'], clip) === same;
      const c = s.recordCasting(same, ['Jon'], {id:1, url:'javascript:alert(1)', video_url:'v'}) === same;
      const d = s.recordCasting(same, [], clip) === same;
      return [a, b, c, d];
    """)
    assert r == [{"Mara": {"url": "https://old/"}, "Jon": {"url": "https://www.pexels.com/video/9/"}}, True, True, True]


def test_casting_offers_find_the_remembered_clip():
    r = _mod(SCENES, """
      const u = 'https://www.pexels.com/video/9/';
      const clip = {id:9, url:u, video_url:'v'};
      const sc = [C(1,{cast:['Mara'], clip}), C(2,{cast:['Mara','Jon','Eve']}), C(3,{cast:['Mara']})];
      const cast = {Mara:{url:u}, Jon:{url:'https://elsewhere/'}, Eve:{url:'javascript:x'}};
      const later = s.castingOffers(sc[1], sc, cast);
      const self = s.castingOffers(sc[0], sc, cast);
      return [later.map(o => [o.name, o.url, o.clip ? o.clip.id : null]), self];
    """)
    assert r == [[["Mara", "https://www.pexels.com/video/9/", 9], ["Jon", "https://elsewhere/", None]], []]


def test_read_time_matches_the_old_meter():
    assert _mod(SCENES, "return [s.readTime(0), s.readTime(150), s.readTime(1000)]") == ["0:00", "1:00", "6:40"]


def test_map_fail_stops_mapping_and_keeps_what_arrived():
    r = _node(f"const C = {CARD};"
              "let a = m.flowReducer({...m.initialFlow(), mapping:true, scenes:[C(1)], step:'scenes'}, {type:'mapFail'});"
              "let b = m.flowReducer({...m.initialFlow(), mapping:true, script:'x'}, {type:'mapFail'});"
              "return [[a.mapping, a.scenes.length, a.step], [b.mapping, b.step, b.script, m.mainButton(b).label]]")
    assert r == [[False, 1, "scenes"], [False, "script", "x", "Find my scenes"]]


# --- fix round 1 -------------------------------------------------------------

def test_partial_flag_set_by_map_fail_persisted_and_cleared():
    r = _node(f"""const C = {CARD};
      const R = m.flowReducer; const base = {{...m.initialFlow(), mapping:true, scenes:[C(1)], step:'scenes'}};
      const p = R(base, {{type:'mapFail'}});
      const back = m.loadFlow(m.saveFlow(p));
      const none = R({{...m.initialFlow(), mapping:true}}, {{type:'mapFail'}});
      const cleared = [R(p, {{type:'mapDone', title:''}}), R(p, {{type:'mapStart'}}),
                       R(p, {{type:'script', text:'x'}}), R(p, {{type:'reset'}})].map(x => x.partial);
      const garbage = m.loadFlow(JSON.stringify({{version:1, state:{{partial:true, scenes:[]}}}})).partial;
      return [p.partial, back.partial, none.partial, cleared, garbage];""")
    assert r == [True, True, False, [False, False, False, False], False]


def test_main_button_offers_find_my_scenes_again_when_partial():
    r = _node(f"""const C = {CARD}; const W = {WORDS};
      const s = {{...m.initialFlow(), script: W(300), scenes:[C(1)], step:'script'}};
      const a = m.mainButton({{...s, partial:true}}); const b = m.mainButton(s);
      return [[a.label, a.to, a.disabled], [b.label, b.to]];""")
    assert r == [["Find my scenes", "map", False], ["Next: Scenes →", "scenes"]]


def test_scenes_action_keeps_the_open_scene_when_earlier_chunks_land():
    # Chunks land in completion order and the list is renumbered, so position and
    # index both shift; the writer's open scene must stay open.
    r = _node(f"""const C = {CARD};
      let s = {{...m.initialFlow(), scenes:[C(1,{{excerpt:'c'}}), C(2,{{excerpt:'d'}})], selected:1, step:'scenes'}};
      s = m.flowReducer(s, {{type:'scenes', cards:[C(1,{{excerpt:'a'}}), C(2,{{excerpt:'b'}}), C(3,{{excerpt:'c'}}), C(4,{{excerpt:'d'}})]}});
      const a = [s.selected, s.scenes[s.selected].excerpt];
      s = m.flowReducer(s, {{type:'scenes', cards:[C(1,{{excerpt:'x'}}), C(2,{{excerpt:'y'}})]}});
      return [a, s.selected];""")
    assert r == [[3, "d"], 1]


def test_map_fail_does_not_pull_the_writer_back():
    r = _node(f"const C = {CARD};"
              "const a = m.flowReducer({...m.initialFlow(), mapping:true, scenes:[C(1)], step:'voice'}, {type:'mapFail'});"
              "const b = m.flowReducer({...m.initialFlow(), mapping:true, scenes:[], step:'scenes'}, {type:'mapFail'});"
              "return [a.step, b.step]")
    assert r == ["voice", "script"]


# --- Step 3: Voice ---------------------------------------------------------

AUDIO = (WEB_SRC / "make" / "audioStore.ts").as_uri()
SEG = "(i, secs, fill=0.1) => ({index:i, seconds:secs, audio:new Float32Array(Math.round(secs*10)).fill(fill), sentences:[{text:'s'+i, seconds:secs}]})"


def test_replace_segment_swaps_one_scene_and_leaves_the_rest():
    r = _mod(AUDIO, f"""const S = {SEG};
      const n = {{key:'k', voice:'v', sampleRate:10, segments:[S(1,2), S(2,3), S(3,4)]}};
      const out = s.replaceSegment(n, S(2, 5, 0.9));
      return [out.segments.map(x => [x.index, x.seconds, x.audio[0] > 0.5]), n.segments[1].seconds, out === n,
              out.segments[0] === n.segments[0], out.key, out.voice]""")
    assert r == [[[1, 2, False], [2, 5, True], [3, 4, False]], 3, False, True, "k", "v"]


def test_replace_segment_for_a_scene_not_recorded_inserts_it_in_order():
    r = _mod(AUDIO, f"""const S = {SEG};
      const n = {{key:'k', voice:'v', sampleRate:10, segments:[S(1,2), S(3,4)]}};
      return s.replaceSegment(n, S(2, 1)).segments.map(x => x.index)""")
    assert r == [1, 2, 3]


def test_narration_durations_are_the_real_segment_seconds():
    r = _mod(AUDIO, f"""const S = {SEG};
      return s.narrationDurations({{key:'k', voice:'v', sampleRate:10, segments:[S(1,2.5), S(4,3)]}})""")
    assert r == [{"index": 1, "seconds": 2.5}, {"index": 4, "seconds": 3}]


def test_keys_to_evict_keeps_the_three_newest():
    r = _mod(AUDIO, """return [
        s.keysToEvict([{key:'a', savedAt:1}, {key:'b', savedAt:4}, {key:'c', savedAt:2}, {key:'d', savedAt:3}, {key:'e', savedAt:0}]),
        s.keysToEvict([{key:'a', savedAt:1}, {key:'b', savedAt:2}]),
        s.keysToEvict([{key:'a', savedAt:1}, {key:'b', savedAt:2}], 1)]""")
    assert r == [["a", "e"], [], ["a"]]


def test_audio_store_never_throws_to_the_page():
    # loadVoice: null on any IndexedDB failure; the step then asks to record.
    src = (WEB_SRC / "make" / "audioStore.ts").read_text(encoding="utf-8")
    assert "'qs-make'" in src and "'voice'" in src
    load = src[src.index("export async function loadVoice("):]
    load = load[:load.index("\n}\n")]
    assert "catch" in load and "return null" in load


def test_voice_step_records_redoes_and_asks_before_changing_voice():
    src = (WEB_SRC / "pages" / "make" / "VoiceStep.tsx").read_text(encoding="utf-8")
    assert "Loading the voice (slowest the first time)" in (WEB_SRC / "narration.ts").read_text(encoding="utf-8")
    for needle in ("Redo this scene", "This re-records every scene",
                   "Recording scene", "loadVoice(", "saveVoice(", "narrateOne(", "type: 'durations'",
                   "type: 'voiced'", "Couldn't keep this recording for next time", "Stop"):
        assert needle in src, needle
    make = (WEB_SRC / "pages" / "make" / "MakePage.tsx").read_text(encoding="utf-8")
    assert "<VoiceStep" in make and "Recording the voice scene by scene lands" not in make


def test_clip_swaps_and_real_durations_keep_the_voice():
    # Going back to Scenes and swapping a clip keeps the voice; real durations don't re-key it either.
    r = _node(f"""const C = {CARD}; const sc = [C(1), C(2)];
      let s = {{...m.initialFlow(), scenes:sc, voice:'v', step:'voice'}};
      const k = m.sceneVoiceKey(s.scenes, 'v');
      s = m.flowReducer(s, {{type:'voiced', key:k}});
      s = m.flowReducer(s, {{type:'durations', durs:[{{index:1, seconds:7.2}}, {{index:2, seconds:3}}]}});
      s = m.flowReducer(s, {{type:'pick', index:2, clip:{CLIP}}});
      return [m.sceneVoiceKey(s.scenes, s.voice) === k, s.voiceKey === k, s.scenes[1].startTime, m.mainButton(s).disabled]""")
    assert r == [True, True, "0:07", False]


def test_open_scene_follows_the_whole_track_only_while_it_plays():
    # Paused or ended, the last-lit word must not pull the writer back to its scene.
    r = _mod(AUDIO, """const idx = [1, 2, 3, 4, 5];
      return [s.sceneToFollow(true, 3, idx, 0), s.sceneToFollow(false, 3, idx, 4),
              s.sceneToFollow(true, 3, idx, 2), s.sceneToFollow(true, undefined, idx, 0),
              s.sceneToFollow(true, 9, idx, 0)]""")
    assert r == [2, -1, -1, -1, -1]


def test_save_mid_stream_loads_as_partial():
    """Reload / leaving #make mid-stream must not turn a partial list into a complete one."""
    r = _node(f"""
      const C = {CARD}; const W = {WORDS};
      const s = {{...m.initialFlow(), script: W(300), scenes:[C(1),C(2),C(3)], mapping:true, partial:false, step:'scenes'}};
      const back = m.loadFlow(m.saveFlow(s));
      const empty = m.loadFlow(m.saveFlow({{...m.initialFlow(), script: W(300), mapping:true}}));
      return [back.partial, back.mapping, m.mainButton({{...back, step:'script'}}).label, empty.partial]""")
    assert r == [True, False, "Find my scenes", False]


def _amod(uri: str, body: str):
    script = (f"import * as s from {json.dumps(uri)};\nconst C = {CARD};\n"
              f"const r = await (async () => {{{body}}})();\nconsole.log(JSON.stringify(r));")
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, timeout=30, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_scenes_needing_voice_and_completeness():
    # Empty scenes are never spoken (narrate skips them), so they never count as missing.
    r = _mod(AUDIO, f"""const S = {SEG};
      const sc = [C(1), C(2), C(3), C(4, {{excerpt:'  '}})];
      const part = {{key:'k', voice:'v', sampleRate:10, segments:[S(1,2), S(3,1)]}};
      const all = {{...part, segments:[S(1,2), S(2,1), S(3,1)]}};
      return [s.scenesNeedingVoice(sc, part).map(c => c.index), s.scenesNeedingVoice(sc, null).map(c => c.index),
              s.voiceComplete(sc, part), s.voiceComplete(sc, all), s.voiceComplete(sc, null),
              s.voiceComplete(sc, {{...part, segments:[]}})]""")
    assert r == [[2], [1, 2, 3], False, True, False, False]


def test_record_scenes_keeps_what_finished_when_stopped():
    # Stop during scene 2: scenes 1 and 2 are kept, scene 3 is never spoken.
    r = _amod(AUDIO, f"""const S = {SEG};
      let stop = false; const spoken = []; const said = [];
      const speak = async (card) => {{ spoken.push(card.index); if (card.index === 2) stop = true; return S(card.index, 1); }};
      const empty = {{key:'e', voice:'v', sampleRate:10, segments:[]}};
      const out = await s.recordScenes(empty, [C(1), C(2), C(3)], speak, () => stop, (m) => said.push(m), 3);
      const none = await s.recordScenes(empty, [C(1)], speak, () => true, () => {{}}, 1);
      const base = {{key:'k', voice:'v', sampleRate:10, segments:[S(1,5)]}};
      const rest = await s.recordScenes(base, [C(2)], async (c) => S(c.index, 2), () => false, () => {{}}, 2);
      return [spoken, out.segments.map(x => x.index), out.voice, said.length, none,
              rest.segments.map(x => [x.index, x.seconds]), rest.key, base.segments.length]""")
    assert r == [[1, 2], [1, 2], "v", 2, None, [[1, 5], [2, 2]], "k", 1]


def test_an_error_part_way_keeps_the_scenes_already_recorded():
    r = _amod(AUDIO, f"""const S = {SEG}; const told = [];
      const empty = {{key:'e', voice:'v', sampleRate:10, segments:[]}};
      const speak = async (c) => {{ if (c.index === 3) throw new Error('boom'); return S(c.index, 1); }};
      const out = await s.recordScenes(empty, [C(1), C(2), C(3), C(4)], speak, () => false, () => {{}}, 4, (m) => told.push(m));
      let threw = false;
      try {{ await s.recordScenes(empty, [C(3)], speak, () => false, () => {{}}, 1); }} catch {{ threw = true; }}
      return [out.segments.map(x => x.index), told.length, told[0].includes('scene 3'), threw]""")
    assert r == [[1, 2], 1, True, True]


def test_scene_times_count_the_pauses_and_never_read_sixty_seconds():
    r = _node(f"const C = {CARD}; let s = {{...m.initialFlow(), scenes:[C(1),C(2),C(3)]}};"
              "s = m.flowReducer(s, {type:'durations', gap: 0.5, durs:[{index:1,seconds:59.7},{index:2,seconds:30},{index:3,seconds:10}]});"
              "return s.scenes.map(c => c.startTime + '-' + c.endTime)")
    assert r == ["0:00-1:00", "1:00-1:30", "1:31-1:41"]


def test_voice_and_video_say_when_scenes_cover_part_of_the_script():
    note = (WEB_SRC / "pages" / "make" / "PartialNote.tsx").read_text(encoding="utf-8")
    assert "These scenes cover only part of your script, and so will your video." in note
    assert "step: 'scenes'" in note
    for name in ("VoiceStep.tsx", "VideoStep.tsx"):
        src = (WEB_SRC / "pages" / "make" / name).read_text(encoding="utf-8")
        assert "<PartialNote partial={partial}" in src, name
    make = (WEB_SRC / "pages" / "make" / "MakePage.tsx").read_text(encoding="utf-8")
    assert make.count("partial={s.partial}") == 2


def test_only_the_make_flow_asks_the_server_for_clips():
    src = WEB_SRC / "pages"
    assert "prefetchClips: true" in (src / "make" / "MakePage.tsx").read_text(encoding="utf-8")
    assert "prefetchClips" not in (src / "make" / "ScenesStep.tsx").read_text(encoding="utf-8")
    assert "prefetch_clips: !!opts.prefetchClips" in (WEB_SRC / "api.ts").read_text(encoding="utf-8")


def test_voice_step_record_all_keeps_finished_scenes_on_stop():
    src = (WEB_SRC / "pages" / "make" / "VoiceStep.tsx").read_text(encoding="utf-8")
    assert "recordScenes(" in src and "narrate(" not in src
    assert "Record the rest" in src and "voiceComplete(" in src
    video = (WEB_SRC / "pages" / "make" / "VideoStep.tsx").read_text(encoding="utf-8")
    assert "voiceComplete(scenes, n)" in video


def test_clip_length_starts_at_thirty_seconds_and_survives_a_reload():
    r = _node("const s = m.flowReducer(m.initialFlow(), {type:'maxClip', seconds:10});"
              "return [m.initialFlow().maxClip, m.loadFlow(m.saveFlow(s)).maxClip,"
              "m.loadFlow(JSON.stringify({version:1, state:{script:'saved before this setting'}})).maxClip,"
              "m.loadFlow(JSON.stringify({version:1, state:{script:'saved on Any length', maxClip:0}})).maxClip,"
              "m.flowReducer(s, {type:'maxClip', seconds:7}).maxClip]")
    assert r == [30, 10, 30, 30, 10]


def test_every_clip_length_offered_is_kept_and_accepted_by_the_server():
    from app.services.promote.router import FootageRequest
    offered = [int(n) for n in re.findall(r"\{ s: (\d+), label: '0–", (WEB_SRC / "videoOptions.ts").read_text(encoding="utf-8"))]
    assert offered == [5, 10, 20, 30]
    for n in offered:
        assert _node(f"return m.flowReducer(m.initialFlow(), {{type:'maxClip', seconds:{n}}}).maxClip") == n
        assert FootageRequest(term="x", max_seconds=n).max_seconds == n


def test_every_voice_has_a_sample_to_hear():
    ids = re.findall(r"\{ id: '([a-z_]+)', label:", (WEB_SRC / "narration.ts").read_text(encoding="utf-8"))
    assert len(ids) == 3
    for i in ids:
        assert (WEB_SRC.parent / "public" / "assets" / "voices" / f"{i}.mp3").stat().st_size > 10_000


def test_clip_cache_keeps_lengths_apart():
    r = _cache("const seen = []; const f = async a => { seen.push(a.max_seconds); return {clips:[], has_more:false}; };"
               "await c.prefetch('sea', '', f, 30); await c.prefetch('sea', '', f, 0);"
               "return [seen, !!c.getClips(c.cacheKey('sea','',1,30)), c.cacheKey('sea','',1,30) === c.cacheKey('sea','',1)];")
    assert r == [[30, 0], True, False]


def test_choices_survive_scenes_that_arrive_later():
    # The writer picks, ticks and edits while earlier parts are still on their way.
    r = _mod(SCENES, f"""
      const late = {{1:[C(1,{{excerpt:'c',terms:['old']}}),C(2,{{excerpt:'d',terms:['old']}})]}};
      let on = s.orderChunks(late, 2, []).cards;
      on = [{{...on[0], clip:{CLIP}}}, {{...on[1], terms:['mine'], edited:true}}];
      const after = s.orderChunks({{...late, 0:[C(1,{{excerpt:'a'}})]}}, 2, on).cards;
      return [after.map(c => [c.index, c.excerpt, !!c.clip, c.terms])];""")
    assert r == [[[1, "a", False, []], [2, "c", True, ["old"]], [3, "d", False, ["mine"]]]]


def test_search_boxes_and_clips_stay_usable_while_scenes_arrive():
    make = (WEB_SRC / "pages" / "make" / "ScenesStep.tsx").read_text(encoding="utf-8")
    assert "disabled={mapping}" not in make
