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


def _node(body: str):
    script = f"import * as m from {json.dumps(MODULE)};\n{SETUP}\nconst r = (() => {{{body}}})();\nconsole.log(JSON.stringify(r));"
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
    r = _node("d = m.addVersion(d, {title:'T', script:'two', label:'b'}); d = m.restore({...d, script:'two!', final:true}, 1);"
              "return [d.script, d.final, d.versions.map(v => v.script)]")
    assert r == ["one", False, ["one", "two", "two!"]]


@pytest.mark.parametrize("n,ok", [(799, True), (1000, True), (1001, False), (0, False)])
def test_only_too_long_or_empty_blocks_finalize(n, ok):
    assert (_node(f"return m.finalizeBlock('', words({n}))") == "") is ok


def test_the_title_counts_toward_promotes_limit():
    assert "cut 2" in _node("return m.finalizeBlock('Two words', words(1000))")


def test_sending_sets_the_draft_and_clears_the_old_shot_list():
    r = _node("const s = store({'qs.promote.lastresult': 'x'}); const had = m.promoteHasWork(s);"
              "m.sendToPromote('Why We Wait?', 'You wait\\nand wait.', s); return [had, s.o]")
    assert r == [True, {"qs.draft.promote": "Why We Wait\n\nYou wait\nand wait."}]


def test_a_full_browser_never_costs_the_old_shot_list():
    r = _node("const s = store({'qs.promote.lastresult': 'x'}); s.setItem = () => { throw new Error('full'); };"
              "return [m.sendToPromote('T', 'x', s), s.o, m.saveDesk(s, d)]")
    assert r == [False, {"qs.promote.lastresult": "x"}, False]


@pytest.mark.parametrize("saved", ["{bad", "null", "[]", '{"script": 4}', '{"script":"x"}'])
def test_damaged_storage_opens_an_empty_desk(saved):
    assert _node(f"return m.loadDesk(store({{[m.DESK_KEY]: {json.dumps(saved)}}})).versions") == []


def test_promote_lifts_exactly_the_title_scout_sent():
    from app.services.promote.mapper import _clean_transcript
    sent = _node("return m.forPromote('Why We Wait?', 'You wait at the door\\nand wait.')")
    body, title = _clean_transcript(sent)
    assert title == "Why We Wait" and body.split() == "You wait at the door and wait.".split()
