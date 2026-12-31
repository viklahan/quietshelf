"""Changing the people on a Story Map. Runs web/src/cast.ts under Node (>= 23.6)."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
MODULE = (ROOT / "web" / "src" / "cast.ts").as_uri()
BOARD = (ROOT / "web" / "src" / "corkboard.ts").as_uri()
pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")

MAP = {"story_detected": True, "fabricated": False, "confidence": "high", "positions": {"nora": {"x": 1, "y": 2}, "place:pier": {"x": 5, "y": 5}},
       "characters": [
           {"id": "nora", "name": "Nora", "role": "lead", "importance": 5, "image": "/assets/cast/nora.webp",
            "relationships": [{"with": "elias", "type": "family", "label": "father", "note": "misses him"}]},
           {"id": "elias", "name": "Elias", "role": "father", "importance": 4,
            "relationships": [{"with": "nora", "type": "family", "label": "daughter", "note": ""}]},
           {"id": "maud", "name": "Maud", "role": "doctor", "importance": 2,
            "relationships": [{"with": "elias", "type": "friend", "label": "school friend", "note": ""}]}]}


def _node(expr: str, **data):
    given = "".join(f"const {k} = {json.dumps(v)};\n" for k, v in data.items())
    script = f"import * as m from {json.dumps(MODULE)};\nimport * as b from {json.dumps(BOARD)};\n{given}console.log(JSON.stringify({expr}));"
    out = subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_the_form_lists_everyone_tied_whichever_side_told_it():
    got = _node("m.tiesOf(M.characters, 'elias')", M=MAP)
    assert [(t["with"], t["what"], t["theirs"]) for t in got] == [("nora", "daughter", "father"), ("maud", "", "school friend")]


def test_saving_without_touching_ties_changes_none_of_them():
    got = _node("m.savePerson(M, 'elias', {role: 'ferryman'}, m.tiesOf(M.characters, 'elias'))", M=MAP)
    assert [c["relationships"] for c in got["characters"]] == [c["relationships"] for c in MAP["characters"]]
    assert got["characters"][1]["role"] == "ferryman" and got["edited"] is True and got["positions"] == MAP["positions"]


def test_a_tie_taken_away_takes_the_string_with_it():
    assert _node("b.buildThreads(m.savePerson(M, 'nora', {}, []).characters).map((t) => t.key)", M=MAP) == ["elias|maud"]


def test_a_changed_word_is_what_the_board_shows():
    ties = [{"with": "elias", "what": "stranger", "note": "hardly knows him", "theirs": "daughter"}]
    got = _node("b.buildThreads(m.savePerson(M, 'nora', {}, T).characters).find((t) => t.key === 'elias|nora')", M=MAP, T=ties)
    assert got["label"] == "stranger" and got["sides"][0]["note"] == "hardly knows him"


def test_somebody_new_is_marked_and_given_an_id_nobody_has():
    got = _node("m.savePerson(M, m.freshId(M.characters), {name: 'Ines'}, [{with: 'nora', what: 'cook', note: ''}])", M=MAP)
    new = got["characters"][-1]
    assert (new["id"], new["name"], new["added"], new["image"] if "image" in new else None) == ("added-4", "Ines", True, None)
    assert new["relationships"] == [{"type": "cook", "label": "cook", "with": "nora", "note": ""}]
    assert got["positions"] == {"nora": {"x": 1, "y": 2}}  # dragged cards stay; places find room again
    assert _node("m.freshId([{id: 'added-2'}])") == "added-3"


def test_removing_somebody_leaves_no_string_to_them_and_moves_nobody_elses_id():
    unnamed = {**MAP, "positions": {"c1": {"x": 9, "y": 9}}, "characters": [{"name": "A"}, {"name": "B"}, {"name": "C", "relationships": [{"with": "c0", "type": "rival"}]}]}
    got = _node("m.removePerson(M, 'c0')", M=unnamed)
    assert [(c["id"], c["name"], c["relationships"]) for c in got["characters"]] == [("c1", "B", []), ("c2", "C", [])]
    assert got["positions"] == {"c1": {"x": 9, "y": 9}}


@pytest.mark.parametrize("raw", [None, 5, [], {}, {"characters": "x"}, {"characters": []}, {"characters": [None, {"name": 4}, {"id": "a"}]}])
def test_a_file_with_nobody_in_it_is_not_a_map(raw):
    assert _node("m.tidyMap(R)", R=raw) is None


def test_a_broken_file_is_tidied_so_a_kept_map_can_always_be_opened():
    raw = {"characters": [{"name": "A", "relationships": "no", "texture": 3, "importance": "9"}, {"id": "c0", "name": "twin"},
                          {"id": "b", "name": "B", "role": {}, "relationships": [None, {"with": 3}, {"with": "c0"}], "texture": {"habits": ["x"], "clothing": "coat"}}],
           "positions": {"c0": {"x": "1"}, "b": {"x": 1, "y": 2}}, "note": {}}
    got = _node("m.tidyMap(R)", R=raw)
    assert [c["name"] for c in got["characters"]] == ["A", "B"]
    assert got["characters"][0]["relationships"] == [] and got["characters"][0]["importance"] == 3
    assert got["characters"][1]["relationships"] == [{"with": "c0", "type": "other", "label": "", "note": ""}]
    assert got["characters"][1]["texture"] == {"clothing": "coat"} and got["positions"] == {"b": {"x": 1, "y": 2}} and got["note"] == ""


def test_a_good_map_comes_through_whole():
    got = _node("m.tidyMap(R)", R={**MAP, "edited": True})
    assert got["edited"] and got["positions"] == MAP["positions"]
    assert [(c["id"], c["image"] if "image" in c else None, c["relationships"]) for c in got["characters"]] == \
        [(c["id"], c.get("image"), c["relationships"]) for c in MAP["characters"]]
