"""Story Map corkboard geometry: web/src/corkboard.ts run under Node."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

MODULE = (Path(__file__).resolve().parents[1] / "web" / "src" / "corkboard.ts").as_uri()

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")


def _node(body: str):
    script = f"import * as m from {json.dumps(MODULE)};\nconst r = (() => {{{body}}})();\nconsole.log(JSON.stringify(r));"
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, timeout=30, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def _threads(cast: list) -> list:
    return _node(f"return m.buildThreads({json.dumps(cast)})")


def _ch(cid, name, importance=3, role="supporting", rels=()):
    return {"id": cid, "name": name, "importance": importance, "role": role,
            "relationships": list(rels)}


# --- threads and labels ------------------------------------------------------

def test_one_thread_per_pair_even_when_types_differ():
    cast = [
        _ch("c1", "Mara", 5, "protagonist", [{"with": "c2", "type": "sibling"}]),
        _ch("c2", "Tobias", 4, rels=[{"with": "c1", "type": "family"}]),
    ]
    t = _threads(cast)
    assert len(t) == 1
    assert t[0]["key"] == "c1|c2"
    assert len(t[0]["sides"]) == 2


def test_label_comes_from_more_central_character():
    cast = [
        _ch("c2", "Elias", 4, rels=[{"with": "c1", "type": "family", "label": "daughter"}]),
        _ch("c1", "Mara", 5, "protagonist", [{"with": "c2", "type": "family", "label": "father"}]),
    ]
    assert _threads(cast)[0]["label"] == "father"


def test_role_breaks_importance_ties():
    cast = [
        _ch("c1", "Wren", 4, rels=[{"with": "c2", "label": "old friend"}]),
        _ch("c2", "Mara", 4, "protagonist", [{"with": "c1", "label": "neighbour"}]),
    ]
    assert _threads(cast)[0]["label"] == "neighbour"


def test_falls_back_to_other_side_then_type_never_other():
    other_side = [
        _ch("c1", "Tobias", 5, rels=[{"with": "c2", "type": "family", "label": ""}]),
        _ch("c2", "Isla", 3, rels=[{"with": "c1", "type": "family", "label": "uncle"}]),
    ]
    assert _threads(other_side)[0]["label"] == "uncle"
    by_type = [
        _ch("c1", "Mara", 5, rels=[{"with": "c2", "type": "sibling"}]),
        _ch("c2", "Tobias", 3),
    ]
    assert _threads(by_type)[0]["label"] == "sibling"
    blank = [
        _ch("c1", "Mara", 5, rels=[{"with": "c2", "type": "other"}]),
        _ch("c2", "Wren", 3),
    ]
    t = _threads(blank)
    assert t[0]["label"] == ""
    assert t[0]["type"] == "other"


def test_relationship_to_name_not_on_board_is_skipped():
    cast = [
        _ch("c1", "Mara", 5, rels=[{"with": "Captain Ahab", "type": "rival"},
                                   {"with": "c1", "type": "other"}]),
        _ch("c2", "Tobias", 3),
    ]
    assert _threads(cast) == []


def test_legacy_map_without_label_and_long_label_trimmed():
    legacy = [
        _ch("c1", "Mara", 5, rels=[{"with": "c2", "type": "rival", "note": "they fight"}]),
        _ch("c2", "Wren", 3),
    ]
    t = _threads(legacy)[0]
    assert t["label"] == "rival"
    assert t["sides"] == [{"from": "c1", "label": "", "note": "they fight", "type": "rival"}]
    long = [
        _ch("c1", "Wren", 5, rels=[{"with": "c2", "label": "the man she was once going to marry"}]),
        _ch("c2", "Elias", 3),
    ]
    assert _threads(long)[0]["label"] == "the man she"


def test_characters_without_ids_use_their_position():
    cast = [
        {"name": "Mara", "importance": 5, "relationships": [{"with": "c1", "label": "brother"}]},
        {"name": "Tobias", "importance": 3},
    ]
    assert _node(f"return m.charId({json.dumps(cast[0])}, 0)") == "c0"
    t = _threads(cast)
    assert t[0]["key"] == "c0|c1" and t[0]["label"] == "brother"
