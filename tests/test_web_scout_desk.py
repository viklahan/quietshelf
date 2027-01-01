"""The Scout desk: web/src/scoutDesk.ts run under Node."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

MODULE = (Path(__file__).resolve().parents[1] / "web" / "src" / "scoutDesk.ts").as_uri()
pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")

SETUP = """
const store = (o = {}) => ({ o, getItem: k => o[k] ?? null, setItem: (k, v) => { o[k] = v; }, removeItem: k => { delete o[k]; } });
const words = n => Array(n).fill('word').join(' ');
let d = m.addVersion(m.EMPTY_DESK, { title: 'T', script: 'one', label: 'first' });
"""


def _node(body: str, imports: str = ""):
    script = f"import * as m from {json.dumps(MODULE)};{imports}\n{SETUP}\nconst r = (() => {{{body}}})();\nconsole.log(JSON.stringify(r));"
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, timeout=30, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_hand_edits_become_a_version_before_anything_replaces_them():
    assert _node("d = m.keepEdits({...d, script: 'mine'}); d = m.addVersion(d, {title:'T', script:'ai', label:'colder'});"
                 "return d.versions.map(v => [v.label, v.script])") == [["first", "one"], ["Your edit", "mine"], ["colder", "ai"]]


def test_no_edit_no_extra_version():
    assert _node("return m.keepEdits(d).versions.length") == 1


def test_going_back_deletes_nothing_and_keeps_edits():
    r = _node("d = m.addVersion(d, {title:'T', script:'two', label:'b'}); d = m.restore({...d, script:'two!', final:true}, d.versions[0].id);"
              "return [d.script, d.final, d.versions.map(v => v.script)]")
    assert r == ["one", False, ["one", "two", "two!"]]


SWITCH = """
const read = t => ({ evidence: [{ id: 1, text: t }], terms: [], errors: [] });
d = m.addVersion({ ...m.EMPTY_DESK, feeling: 'Faith' }, { title: 'Lamp', script: 'faith', label: 'Faith: starter script' });
d = m.addVersion({ ...d, feeling: 'Trust', research: read('about trust') }, { title: 'Key', script: 'trust', label: 'Trust: first draft' });
const [faith, trust] = d.versions.map(v => v.id);
"""


def test_going_back_to_another_feelings_script_brings_its_feeling():
    r = _node(SWITCH + "const a = m.restore(d, faith), b = m.restore(a, trust);"
              "return [a.feeling, a.title, a.research, b.feeling, b.research.evidence[0].text]")
    assert r == ["Faith", "Lamp", None, "Trust", "about trust"]


def test_edits_kept_on_the_way_back_stay_with_their_own_feeling():
    assert _node(SWITCH + "return m.restore({ ...d, script: 'trust!' }, faith).versions.map(v => [v.label, v.feeling])")[-1] == ["Your edit", "Trust"]


def test_old_versions_say_their_feeling_in_the_label_or_leave_it_alone():
    r = _node(SWITCH + "d.versions.forEach(v => delete v.feeling); const odd = m.addVersion(d, { title: 'x', script: 'y', label: 'Shorter: please' });"
              "delete odd.versions.at(-1).feeling; const back = m.restore(odd, odd.versions.at(-1).id);"
              "return [m.restore(d, faith).feeling, back.feeling, !!back.research]")
    assert r == ["Faith", "Trust", True]


OPEN = """
const ref = (t, s) => ({ title: t, script: s, angle: null, problems: [], writer: '' });
let e = m.openReference(m.EMPTY_DESK, 'Trust', ref('Key', 'trust'));
e = m.openReference(e, 'Loss', ref('Coat', 'loss'));
"""


def test_picking_a_feeling_opens_its_script_without_filling_the_list():
    r = _node(OPEN + "e = m.openReference(m.openReference(e, 'Trust', ref('Key', 'trust')), 'Trust', ref('Key', 'trust'));"
              "return [e.feeling, e.title, e.script, e.versions.map(v => v.label)]")
    assert r == ["Trust", "Key", "trust", ["Trust: reference script", "Loss: reference script"]]


def test_picking_a_feeling_again_gives_the_original_and_keeps_your_changes():
    r = _node(OPEN + "e = m.openReference({ ...e, script: 'loss, mine' }, 'Loss', ref('Coat', 'loss'));"
              "return [e.script, e.versions.map(v => [v.label, v.feeling, v.script]).at(-1)]")
    assert r == ["loss", ["Your edit", "Loss", "loss, mine"]]


@pytest.mark.parametrize("n,ok", [(799, True), (1000, True), (1001, False), (0, False)])
def test_only_too_long_or_empty_blocks_the_video(n, ok):
    assert (_node(f"return m.sendBlock(words({n}))") == "") is ok


def test_the_limit_says_how_much_to_cut():
    assert "Cut 42 " in _node("return m.sendBlock(words(1042))")


def test_what_goes_to_the_video_maker_is_saved_once_as_final():
    r = _node(OPEN + "e = m.markFinal(m.markFinal({ ...e, script: 'loss, mine' }));"
              "return [e.final, e.versions.map(v => [v.label, v.feeling, v.script])]")
    assert r == [True, [["Trust: reference script", "Trust", "trust"], ["Loss: reference script", "Loss", "loss"], ["Final", "Loss", "loss, mine"]]]


def _sent(old: str):
    """Send over `old`, then open the result with the video maker's own loader."""
    flow = MODULE.replace("scoutDesk.ts", "make/flowState.ts")
    return _node(f"const s = store(); s.o[f.FLOW_KEY] = {old}; const had = m.makeHasWork(s);"
                 "const ok = m.sendToMake('Why We Wait?', 'You wait\\nand wait.', s);"
                 "return [had, ok, f.loadFlow(s.o[f.FLOW_KEY])]", f"import * as f from {json.dumps(flow)};")


def test_sending_opens_the_video_maker_on_the_new_script():
    had, ok, flow = _sent("undefined")
    assert (had, ok) == (False, True)
    assert flow["script"] == "Why We Wait\n\nYou wait\nand wait." and flow["step"] == "script"


def test_sending_replaces_the_old_piece_but_keeps_the_writers_settings():
    card = "{index:1,excerpt:'old scene',terms:[],cast:[]}"
    had, ok, flow = _sent("f.saveFlow({...f.initialFlow(), script:'old', title:'Old', scenes:[" + card + "], partial:true,"
                          "grounded:true, step:'video', voiceKey:'k', voice:'v', shape:'vertical', fade:1, captions:false, maxClip:10})")
    assert (had, ok) == (True, True)
    assert [flow[k] for k in ("title", "scenes", "partial", "grounded", "step", "voiceKey")] == ["", [], False, False, "script", ""]
    assert [flow[k] for k in ("voice", "shape", "fade", "captions", "maxClip")] == ["v", "vertical", 1, False, 10]


@pytest.mark.parametrize("old", ["'{bad'", "'null'", "'[]'", "'{\"version\":1,\"state\":null}'"])
def test_a_damaged_saved_piece_does_not_stop_the_handoff(old):
    had, ok, flow = _sent(old)
    assert (had, ok) == (False, True) and flow["script"].startswith("Why We Wait")


def test_a_full_browser_never_costs_the_old_piece():
    r = _node("const s = store({'qs.make.flow': 'x'}); s.setItem = () => { throw new Error('full'); };"
              "return [m.sendToMake('T', 'x', s), s.o, m.saveDesk(s, d)]")
    assert r == [False, {"qs.make.flow": "x"}, False]


@pytest.mark.parametrize("saved", ["{bad", "null", "[]", '{"script": 4}', '{"script":"x"}'])
def test_damaged_storage_opens_an_empty_desk(saved):
    assert _node(f"return m.loadDesk(store({{[m.DESK_KEY]: {json.dumps(saved)}}})).versions") == []


def test_promote_lifts_exactly_the_title_scout_sent():
    from app.services.promote.mapper import _clean_transcript
    sent = _node("return m.forPromote('Why We Wait?', 'You wait at the door\\nand wait.')")
    body, title = _clean_transcript(sent)
    assert title == "Why We Wait" and body.split() == "You wait at the door and wait.".split()


def test_two_tabs_keep_each_others_versions():
    r = _node("const a = m.addVersion(d, {title:'T', script:'from a', label:'a'});"
              "const later = Date.now() + 5; const now = Date.now; Date.now = () => later;"
              "const b = m.addVersion(d, {title:'T', script:'from b', label:'b'}); Date.now = now;"
              "const x = m.mergeVersions(a, b); return [x.versions.map(v => v.script), x.script]")
    assert r == [["one", "from a", "from b"], "from a"]


def test_oldest_version_opens_even_when_history_is_full():
    r = _node("for (let i = 0; i < m.MAX_VERSIONS - 1; i++) d = m.addVersion(d, {title:'T', script:'v' + i, label:'x'});"
              "d = m.restore({...d, script:'edited'}, d.versions[0].id); return [d.script, d.versions.length, d.versions.at(-1).script]")
    assert r == ["one", 200, "edited"]


def test_editing_never_hides_known_problems():
    r = _node("d = m.addVersion(d, {title:'T', script:'x', label:'a', problems:['bad stat']});"
              "d = m.keepEdits({...d, script:'x!'}); return [d.versions.at(-1).problems, d.versions.at(-1).stale]")
    assert r == [["bad stat"], True]


@pytest.mark.parametrize("picked,lines", [
    ("12, 13", "line two"), ("0, 2", "line one"), ("9, 18", "line two\n"), ("12, 22", "line two\nline three"), ("3, 3", "")])
def test_a_selection_grows_to_whole_lines(picked, lines):
    text = "line one\nline two\nline three"
    assert _node(f"const s = {json.dumps(text)}; const [a, b] = m.wholeLines(s, {picked}); return s.slice(a, b)") == lines


def test_runners_up_are_offered_until_written_and_old_saves_still_open():
    r = _node("const a = (t) => ({title: t, contradiction: t, moment: '', question: '', why: '', evidence_ids: []});"
              "const x = m.addVersion(d, {title: 'A', script: 's', label: 'l', angle: {...a('A'), others: [a('B'), a('C')]}});"
              "return [m.otherAngles(x), m.otherAngles({...x, used: ['B']}), m.otherAngles(d)].map((l) => l.map((o) => o.title))")
    assert r == [["B", "C"], ["C"], []]


TOPIC = "const topic = { name: 'Trust', questions: ['Why lie?'], posts: [{}], readers: 9 };"


def test_writing_about_a_topic_opens_an_empty_page_and_keeps_your_changes():
    r = _node(OPEN + TOPIC + "e = m.startOwn({ ...e, script: 'loss, mine' }, topic);"
              "return [e.script, e.title, e.feeling, e.topic, e.versions.at(-1).script]")
    assert r == ["", "", "Trust", {"name": "Trust", "questions": ["Why lie?"]}, "loss, mine"]


def test_a_topics_script_comes_back_with_its_topic_and_a_feeling_drops_it():
    r = _node(OPEN + TOPIC + "e = m.keepEdits({ ...m.startOwn(e, topic), script: 'about trust' }); const id = e.current;"
              "const f = m.openReference(e, 'Trust', ref('Key', 'trust')); return [f.script, f.topic, m.restore(f, id).topic.name]")
    assert r == ["trust", None, "Trust"]


def test_your_own_script_is_not_filed_under_the_last_feeling():
    r = _node(OPEN + "e = m.keepEdits({ ...m.startOwn(e), script: 'my own' }); const id = e.current;"
              "const f = m.openReference(e, 'Loss', ref('Coat', 'loss')); return [e.feeling, f.feeling, m.restore(f, id).feeling]")
    assert r == ["", "Loss", ""]


def test_a_file_opens_as_a_version_and_costs_nothing():
    r = _node(OPEN + "e = m.importScript({ ...e, script: 'loss, mine' }, words(1200), 'talk.docx');"
              "return [e.title, m.countWords(e.script), e.versions.slice(-2).map(v => v.label), m.sendBlock(e.script)]")
    assert r[:3] == ["", 1200, ["Your edit", "From talk.docx"]] and "Cut 200 " in r[3]


def test_a_file_dropped_while_writing_about_a_topic_stays_about_it():
    assert _node(TOPIC + "return m.importScript(m.startOwn(d, topic), 'x', 'a.txt').versions.at(-1).topic.name") == "Trust"


def test_a_desk_saved_before_topics_opens_unchanged():
    r = _node("const old = { feeling: 'Joy', title: 'T', script: 's', versions: [{ id: 1, label: 'Joy: reference script', at: '', title: 'T', script: 's', angle: null, problems: [], writer: '' }], current: 1 };"
              "const s = store({ [m.DESK_KEY]: JSON.stringify(old) }); const l = m.loadDesk(s); return [l.feeling, l.script, m.hasEdits(l), m.restore(l, 1).feeling]")
    assert r == ["Joy", "s", False, "Joy"]


def test_a_script_too_short_for_the_video_maker_waits():
    flow = MODULE.replace("scoutDesk.ts", "make/flowState.ts")
    assert _node("return [m.sendBlock(words(99)), m.sendBlock(words(100)), f.MAKE_MIN_WORDS]",
                 f"import * as f from {json.dumps(flow)};") == ["A video needs at least 100 words.", "", 100]


def test_a_topics_way_in_comes_along_and_only_fills_the_title():
    r = _node(TOPIC + "topic.start = { title: 'Half Open', contradiction: 'c', moment: 'm', question: 'q?' };"
              "const e = m.startOwn(m.EMPTY_DESK, topic); const s = store(); s.setItem(m.DESK_KEY, JSON.stringify(e));"
              "return [e.title, e.script, m.loadDesk(s).topic.start.question, m.startOwn(e).versions.length, m.startOwn(e).title, m.importScript(e, 'x', 'a').title]")
    assert r == ["Half Open", "", "q?", 0, "", ""]


def test_topics_are_found_by_name_first_then_by_how_people_say_them():
    got = _node("""const all = [{name: 'Grief', phrases: ['I miss her']}, {name: 'Missing home', phrases: ['far away']}, {name: 'Loneliness', phrases: ["I can't call anyone"]}];
        const f = (t, n) => m.findTopics(all, t, n).map(x => x.name);
        return [f('miss'), f('can\u2019t CALL'), f('zebra'), f('', 2)];""")
    assert got == [["Missing home", "Grief"], ["Loneliness"], [], ["Grief", "Missing home"]]
