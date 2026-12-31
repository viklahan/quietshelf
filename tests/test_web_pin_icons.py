"""Corkboard notes: the icon must fit the thing the note is about."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

SRC = Path(__file__).resolve().parents[1] / "web" / "src"
pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")

EXPECTED = {
    ("object", "her mother's brass compass"): "compass",
    ("object", "a ring of keys at his belt"): "key",
    ("object", "his book of sea stories"): "book",
    ("object", "his eye drops in a tobacco tin"): "pill",
    ("object", "a notebook held shut with a rubber band"): "notebook",
    ("object", "a silver ring on nearly every finger"): "gem",
    ("object", "a satchel of borrowed charts"): "backpack",
    ("place", "the surgery behind the chapel"): "stethoscope",
    ("place", "harbour office"): "building-2",
    ("place", "the end of the old pier"): "anchor",
    ("place", "the caf\u00e9 on the slip"): "coffee",
    ("place", "Zanzibar"): "map-pin",
    ("object", "a small grey thing"): "package",
    ("place", "Barnaby\u2019s"): "map-pin",
    ("object", ""): "package",
}


def _node(body: str):
    script = f"import * as m from {json.dumps((SRC / 'pinIcons.ts').as_uri())};console.log(JSON.stringify({body}));"
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, timeout=30, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_icons_fit_the_thing_not_the_first_word():
    got = _node(f"{json.dumps(list(EXPECTED))}.map(([k, t]) => m.pinIcon(k, t))")
    assert dict(zip(EXPECTED, got)) == EXPECTED


def test_every_icon_named_has_a_drawing():
    source = (SRC / "pinIcons.ts").read_text(encoding="utf-8")
    table = source[source.index("const WORDS"):source.index("];")]
    named = {line.split("'")[1] for line in table.splitlines() if line.startswith("  ['")}
    assert named and named | {"map-pin", "package"} == set(_node("Object.keys(m.PIN_ICONS)"))
