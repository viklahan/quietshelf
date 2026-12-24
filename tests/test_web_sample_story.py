"""Story Map's sample: the map must say only what the sample story says."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

SRC = Path(__file__).resolve().parents[1] / "web" / "src"
pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")


@pytest.fixture(scope="module")
def sample():
    script = (f"import * as m from {json.dumps((SRC / 'sampleStory.ts').as_uri())};"
              f"import {{buildThreads}} from {json.dumps((SRC / 'corkboard.ts').as_uri())};"
              "console.log(JSON.stringify({text: m.SAMPLE_STORY, map: m.SAMPLE_MAP,"
              "threads: buildThreads(m.SAMPLE_MAP.characters)}))")
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, timeout=30, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_ten_people_all_named_in_the_story_and_all_connected(sample):
    cast = sample["map"]["characters"]
    assert len(cast) == len({c["id"] for c in cast}) == 10
    for c in cast:
        assert c["name"].split()[-1 if c["name"].startswith("Father") else 0] in sample["text"]
        assert any(c["id"] in (t["a"], t["b"]) for t in sample["threads"]), c["name"]
    assert len(sample["threads"]) >= 14


def test_every_texture_is_quoted_from_the_story(sample):
    for c in sample["map"]["characters"]:
        assert c["texture"]
        for value in c["texture"].values():
            assert value in sample["text"], f"{c['name']}: {value}"


def test_every_relationship_is_drawn_whole(sample):
    ids = {c["id"] for c in sample["map"]["characters"]}
    for c in sample["map"]["characters"]:
        for r in c["relationships"]:
            assert r["with"] in ids and r["note"] and 1 <= len(r["label"].split()) <= 3
    said = sum(len(c["relationships"]) for c in sample["map"]["characters"])
    assert said == len(sample["threads"])  # one string each, none told twice


def test_cards_fit_the_board_and_never_overlap(sample):
    spots = list(sample["map"]["positions"].values())
    assert len(spots) == 10
    for i, p in enumerate(spots):
        assert 0 <= p["x"] <= 1200 - 190 and 0 <= p["y"] <= 680 - 130
        for q in spots[i + 1:]:
            assert abs(p["x"] - q["x"]) >= 190 or abs(p["y"] - q["y"]) >= 130


def test_the_sample_never_replaces_the_writers_own_map_or_draft():
    page = (SRC / "pages" / "StoryMapPage.tsx").read_text(encoding="utf-8")
    assert page.count("saveLastMap(") == 1  # only inside keepMap, which skips the sample
    keep = page[page.index("function keepMap"):]
    assert "if (!sample)" in keep[:keep.index("\n  }\n")]
    start = page[page.index("function showSample"):]
    assert "setText(" not in start[:start.index("\n  }\n")]
