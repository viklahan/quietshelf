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


# --- layout, anchors, label placement -----------------------------------------

BOARD = {"w": 1200, "h": 680}
CARD = {"w": 190, "h": 110}


def _cast(n: int) -> list:
    cast = [_ch(f"c{i}", f"P{i}", 5 if i == 0 else 3, "protagonist" if i == 0 else "supporting",
                [{"with": "c0", "label": "friend"}] if i else []) for i in range(n)]
    if n > 3:
        cast[1]["relationships"].append({"with": "c2", "label": "rival"})
    return cast


def _layout(cast: list, saved=None):
    saved_js = json.dumps(saved) if saved is not None else "undefined"
    return _node(f"const c = {json.dumps(cast)}; return m.layoutCork(c, m.buildThreads(c), "
                 f"{json.dumps(BOARD)}, {json.dumps(CARD)}, {saved_js})")


def _overlap(p, q) -> bool:
    return not (p["x"] + CARD["w"] <= q["x"] or q["x"] + CARD["w"] <= p["x"]
                or p["y"] + CARD["h"] <= q["y"] or q["y"] + CARD["h"] <= p["y"])


def test_layout_is_deterministic():
    assert _layout(_cast(6)) == _layout(_cast(6))


@pytest.mark.parametrize("n", [1, 2, 6, 12, 20, 30])
def test_no_cards_overlap_and_all_inside_board(n):
    pos = _layout(_cast(n))
    assert sorted(pos) == sorted(f"c{i}" for i in range(n))
    ps = list(pos.values())
    for p in ps:
        assert 0 <= p["x"] <= BOARD["w"] - CARD["w"]
        assert 0 <= p["y"] <= BOARD["h"] - CARD["h"]
    for i in range(len(ps)):
        for j in range(i + 1, len(ps)):
            assert not _overlap(ps[i], ps[j]), (i, j, ps[i], ps[j])


@pytest.mark.parametrize("n", [2, 3, 4, 5])
def test_a_small_cast_fills_the_board_without_touching_its_edges(n):
    ps = list(_layout(_cast(n)).values())
    assert max(p["x"] for p in ps) - min(p["x"] for p in ps) >= BOARD["w"] * 0.4
    for p in ps:  # the pin sticks out above the card
        assert p["x"] >= 40 and p["x"] + CARD["w"] <= BOARD["w"] - 40
        assert p["y"] >= 30 and p["y"] + CARD["h"] <= BOARD["h"] - 30
    # Level overall, not hanging in one half of the board.
    assert abs((min(p["x"] for p in ps) + max(p["x"] for p in ps) + CARD["w"]) / 2 - BOARD["w"] / 2) < 5


def test_most_central_character_is_at_board_centre():
    cast = _cast(6)
    cast[0], cast[3] = cast[3], cast[0]  # protagonist not first in the list
    p = _layout(cast)["c0"]
    assert p == {"x": (BOARD["w"] - CARD["w"]) / 2, "y": (BOARD["h"] - CARD["h"]) / 2}


def test_saved_positions_win_and_missing_are_filled():
    saved = {"c1": {"x": 10, "y": 10}, "c2": {"x": 900, "y": 500}}
    pos = _layout(_cast(4), saved)
    assert pos["c1"] == saved["c1"] and pos["c2"] == saved["c2"]
    assert set(pos) == {"c0", "c1", "c2", "c3"}
    for cid in ("c0", "c3"):
        for s in saved.values():
            assert not _overlap(pos[cid], s)


def test_anchor_sits_on_card_border():
    a = _node(f"return m.anchor({{x:0,y:0}}, {{x:800,y:0}}, {json.dumps(CARD)})")
    assert a == {"x": 190, "y": 55}
    b = _node(f"return m.anchor({{x:0,y:0}}, {{x:0,y:600}}, {json.dumps(CARD)})")
    assert b == {"x": 95, "y": 110}
    c = _node(f"return m.anchor({{x:0,y:0}}, {{x:600,y:300}}, {json.dumps(CARD)})")
    assert c["x"] == 190 and 55 <= c["y"] <= 110


def test_labels_are_pushed_apart():
    out = _node("return m.placeLabels([{x:100,y:100},{x:100,y:100},{x:110,y:105},{x:500,y:500}], 24)")
    assert out[3] == {"x": 500, "y": 500}
    for i in range(3):
        for j in range(i + 1, 3):
            d = ((out[i]["x"] - out[j]["x"]) ** 2 + (out[i]["y"] - out[j]["y"]) ** 2) ** 0.5
            assert d >= 24, (i, j, out)


@pytest.mark.parametrize("n", [6, 8])
def test_cast_spreads_around_the_centre_not_into_one_corner(n):
    pos = _layout(_cast(n))
    others = [p for cid, p in pos.items() if cid != "c0"]
    cx = sum(p["x"] for p in others) / len(others) + CARD["w"] / 2
    cy = sum(p["y"] for p in others) / len(others) + CARD["h"] / 2
    assert abs(cx - BOARD["w"] / 2) < 150 and abs(cy - BOARD["h"] / 2) < 100, (cx, cy)
    # Room for a label between any two cards: no pair closer than 40px edge to edge.
    ps = list(pos.values())
    for i in range(len(ps)):
        for j in range(i + 1, len(ps)):
            gx = max(ps[j]["x"] - ps[i]["x"] - CARD["w"], ps[i]["x"] - ps[j]["x"] - CARD["w"])
            gy = max(ps[j]["y"] - ps[i]["y"] - CARD["h"], ps[i]["y"] - ps[j]["y"] - CARD["h"])
            assert max(gx, gy) >= 40, (i, j, ps[i], ps[j])


def test_trimmed_label_never_ends_on_a_joining_word():
    cast = [
        _ch("c1", "Wren", 5, rels=[{"with": "c2", "label": "former fiancée of Elias"}]),
        _ch("c2", "Mara", 3),
    ]
    assert _threads(cast)[0]["label"] == "former fiancée"


def test_wide_labels_side_by_side_are_pushed_apart():
    # Two 110px-wide pills 40px apart horizontally overlap; a 24px row gap is not enough
    # unless they also separate vertically.
    out = _node("return m.placeLabels([{x:100,y:100},{x:140,y:104}], 24, [110, 110])")
    assert abs(out[0]["y"] - out[1]["y"]) >= 24 or abs(out[0]["x"] - out[1]["x"]) >= 110
    # Far apart horizontally: untouched even on the same row.
    far = _node("return m.placeLabels([{x:100,y:100},{x:400,y:100}], 24, [110, 110])")
    assert far == [{"x": 100, "y": 100}, {"x": 400, "y": 100}]


def test_unconnected_character_stays_near_the_cast():
    cast = _cast(6)
    cast.append(_ch("c6", "Loner", 2))
    p = _layout(cast)["c6"]
    cx, cy = p["x"] + CARD["w"] / 2, p["y"] + CARD["h"] / 2
    assert ((cx - BOARD["w"] / 2) ** 2 + (cy - BOARD["h"] / 2) ** 2) ** 0.5 <= 420, p


# --- thread note placement ------------------------------------------------------

NOTE = {"w": 260, "h": 120}


def _note(x, y):
    return _node(f"return m.notePosition({{x:{x},y:{y}}}, {json.dumps(NOTE)}, {json.dumps(BOARD)})")


def test_note_opens_below_its_label_inside_the_board():
    assert _note(600, 200) == {"x": 470, "y": 214}


def test_note_flips_above_near_the_bottom_and_stays_inside_the_sides():
    low = _note(600, 640)
    assert low["y"] + NOTE["h"] <= BOARD["h"] and low["y"] < 640
    left = _note(20, 200)
    assert left["x"] == 0
    right = _note(1190, 200)
    assert right["x"] + NOTE["w"] == BOARD["w"]


def test_label_slides_along_its_string_off_a_card():
    # String from (0,300) to (1000,300), straight (control point on the line);
    # a card sits right on its middle.
    card_at = [{"x": 405, "y": 250}]
    p = _node("return m.labelOnString({x:0,y:300},{x:500,y:300},{x:1000,y:300}, "
              f"{json.dumps(card_at)}, {json.dumps(CARD)}, {{w:80,h:22}})")
    assert p["y"] == 300
    assert p["x"] + 40 <= 405 or p["x"] - 40 >= 405 + CARD["w"], p
    clear = _node("return m.labelOnString({x:0,y:300},{x:500,y:300},{x:1000,y:300}, [], "
                  f"{json.dumps(CARD)}, {{w:80,h:22}})")
    assert clear == {"x": 500, "y": 300}


# ── places and objects ─────────────────────────────────────────────────────

PIN = {"w": 142, "h": 60}


def _pins(cast: list) -> list:
    return _node(f"return m.buildPins({json.dumps(cast)})")


def _belongings(cid, name, importance, places="", objects="", rels=None):
    return {**_ch(cid, name, importance, "supporting", rels or []),
            "texture": {"associated_places": places, "notable_objects": objects}}


def test_pins_say_only_what_the_map_read_and_a_shared_place_is_one_pin():
    pins = _pins([_belongings("a", "Ann", 5, "the harbour, and a cafe.", "a brass key"),
                  _belongings("b", "Bob", 3, "The Harbour", "none"), _ch("c", "Cy", 3, "supporting", [])])
    assert [(p["kind"], p["text"], p["owners"]) for p in pins] == [
        ("place", "the harbour", ["a", "b"]), ("object", "a brass key", ["a"]), ("place", "a cafe", ["a"])]


def _pin_layout(cast, saved=None):
    return _node(
        f"const c = {json.dumps(cast)}, B = {json.dumps(BOARD)}, C = {json.dumps(CARD)}, w = (l) => l.length * 7 + 18;"
        f"const saved = {json.dumps(saved) if saved else 'undefined'};"
        "const cards = m.layoutCork(c, m.buildThreads(c), B, C, saved);"
        "const s = m.drawStrings(m.buildThreads(c), cards, C, w);"
        f"return {{cards, labels: s.map((x) => ({{x: x.mid.x - w(x.t.label) / 2, y: x.mid.y - 11, w: w(x.t.label), h: 22}})),"
        f" pins: m.layoutPins(m.buildPins(c), cards, s, w, B, C, {json.dumps(PIN)}, saved)}}")


@pytest.mark.parametrize("n", [1, 2, 5, 10, 20])
def test_pins_never_cover_a_card_a_label_or_each_other(n):
    cast = [{**c, "texture": {"associated_places": f"place {i}, yard {i}", "notable_objects": f"key {i}"}}
            for i, c in enumerate(_cast(n))]
    got = _pin_layout(cast)
    pins = [{**p, **PIN} for p in got["pins"].values()]
    assert len(pins) <= 16 and (n > 5 or len(pins) >= min(3 * n, 5))
    solid = [{**c, **CARD} for c in got["cards"].values()] + got["labels"]
    for i, p in enumerate(pins):
        assert 0 <= p["x"] <= BOARD["w"] - PIN["w"] and 0 <= p["y"] <= BOARD["h"] - PIN["h"]
        for q in solid + pins[i + 1:]:
            assert (p["x"] + p["w"] <= q["x"] or q["x"] + q["w"] <= p["x"]
                    or p["y"] + p["h"] <= q["y"] or q["y"] + q["h"] <= p["y"]), (p, q)


def test_a_dragged_pin_stays_where_it_was_put():
    cast = [_belongings("a", "Ann", 5, "the harbour", "a key")]
    assert _pin_layout(cast, {"pin:place:harbour": {"x": 33, "y": 44}})["pins"]["pin:place:harbour"] == {"x": 33, "y": 44}


def test_a_map_without_texture_has_no_pins():
    assert _pins(_cast(4)) == []
