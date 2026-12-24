"""Read-along timing for Narrate.

Kokoro gives real audio per sentence but no per-word timestamps, so sentence
boundaries are measured and word positions inside a sentence are estimated
(weighted by length and punctuation). These tests pin both halves.

Runs web/src/readAlong.ts under Node's type stripping.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
MODULE = (ROOT / "web" / "src" / "readAlong.ts").as_uri()

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")


def _js(expr: str):
    script = f"import * as m from {json.dumps(MODULE)};\nconsole.log(JSON.stringify({expr}));"
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


SEGS = [
    {"index": 1, "sentences": [{"text": "The harbor was quiet.", "seconds": 2.0},
                               {"text": "Mara came home.", "seconds": 1.5}]},
    {"index": 2, "sentences": [{"text": "Jack waited.", "seconds": 1.0}]},
]


def _timeline(segs=SEGS, gap=0.35):
    return _js(f"m.buildTimeline({json.dumps(segs)}, {gap})")


def test_every_word_appears_once_in_order():
    words = [w["word"] for w in _timeline()]
    assert words == ["The", "harbor", "was", "quiet.", "Mara", "came", "home.", "Jack", "waited."]


def test_sentence_boundaries_are_the_measured_audio():
    tl = _timeline()
    assert tl[0]["start"] == 0
    assert tl[3]["end"] == pytest.approx(2.0)      # "quiet." ends sentence 1
    assert tl[4]["start"] == pytest.approx(2.0)    # "Mara" starts sentence 2
    assert tl[6]["end"] == pytest.approx(3.5)


def test_segments_are_separated_by_the_track_gap():
    tl = _timeline()
    assert tl[7]["start"] == pytest.approx(3.5 + 0.35)   # "Jack"
    assert tl[8]["end"] == pytest.approx(3.5 + 0.35 + 1.0)
    assert [w["segment"] for w in tl] == [1, 1, 1, 1, 1, 1, 1, 2, 2]


def test_times_never_go_backwards():
    tl = _timeline()
    for w in tl:
        assert w["end"] > w["start"]
    for a, b in zip(tl, tl[1:]):
        assert b["start"] >= a["end"] - 1e-9


def test_longer_words_and_sentence_ends_get_more_time():
    tl = _js('m.buildTimeline([{index:1, sentences:[{text:"a extraordinarily b.", seconds:3}]}], 0)')
    a, long_word, b_end = (w["end"] - w["start"] for w in tl)
    assert long_word > a
    assert b_end > a  # same letters, but it carries the full-stop pause


def test_word_at_finds_the_word_being_spoken():
    tl = _timeline()
    at = lambda t: _js(f"m.wordAt({json.dumps(tl)}, {t})")  # noqa: E731
    assert at(-1) == -1
    assert at(0) == 0
    assert at(2.01) == 4               # just into sentence 2: "Mara"
    assert at(3.6) == 6                # inside the gap: keep the last word lit
    assert at(99) == len(tl) - 1


def test_empty_input_is_an_empty_timeline():
    assert _timeline([]) == []
    assert _js("m.wordAt([], 1)") == -1
