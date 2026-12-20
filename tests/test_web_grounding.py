"""A saved Story Map may only ground a run when the run's text names one of
its characters. Uploaded files are judged by their extracted text, same as
pasted text: an unrelated map must never steer an uploaded book's blurb.

Runs web/src/grounding.ts under Node's built-in type stripping.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
MODULE = (ROOT / "web" / "src" / "grounding.ts").as_uri()

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")

MAP = {"characters": [{"name": "Mara Quell"}, {"name": "Dr. Ives"}], "fabricated": False}
IMAGINED = {**MAP, "fabricated": True}
MARA_TEXT = "Mara walked the harbour wall until the lamps went out."
OTHER_TEXT = "Tobias counted the crates twice and still came up short."


def _fits(m, text, file, file_text):
    script = (f"import {{ mapFitsSource }} from {json.dumps(MODULE)};\n"
              f"console.log(JSON.stringify(mapFitsSource({json.dumps(m)}, {json.dumps(text)}, "
              f"{json.dumps(file)}, {json.dumps(file_text)})));")
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_pasted_text_naming_a_character_fits():
    assert _fits(MAP, MARA_TEXT, False, None) is True


def test_pasted_text_without_a_character_does_not_fit():
    assert _fits(MAP, OTHER_TEXT, False, None) is False


def test_uploaded_file_naming_a_character_fits():
    assert _fits(MAP, "", True, MARA_TEXT) is True


def test_uploaded_file_of_another_book_does_not_fit():
    # Review Focus 1: classic and the AI Studio port passed '' for files,
    # and an empty text "fits" every map.
    assert _fits(MAP, "", True, OTHER_TEXT) is False


def test_uploaded_file_not_yet_read_does_not_fit():
    assert _fits(MAP, "", True, None) is False
    assert _fits(MAP, "", True, "   ") is False


def test_empty_paste_box_still_offers_the_map():
    # Before anything is typed the toggle is shown (unchanged behaviour).
    assert _fits(MAP, "", False, None) is True


def test_imagined_map_is_judged_by_its_stamp_not_names():
    assert _fits(IMAGINED, OTHER_TEXT, False, None) is True


BESS = {"characters": [{"name": "Old Bess"}], "fabricated": False}


def test_common_word_in_a_name_does_not_match_lowercase_prose():
    # Observed 12-20: "Old Bess" grounded a self-help book that says "old" twice.
    assert _fits(BESS, "We grow old and worry about the old days.", False, None) is False


def test_name_word_capitalised_in_text_still_matches():
    assert _fits(BESS, "Bess poured the tea and said nothing.", False, None) is True
    assert _fits(BESS, "Down the lane, Old Bess was waiting.", False, None) is True
