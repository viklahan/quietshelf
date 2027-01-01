"""The nightly practice opening. No network and no AI: both writers are stand-ins."""
import json

import pytest

from app.providers import ProviderError
from app.services.scout import library
from app.services.storymap import engine, grounding, practice

SCENE = "Marta counted the coins again. " * 70 + "She said the boat was sold."
MARKS = json.dumps({"marks": [
    {"kind": "told", "quote": "the boat was sold", "why": "She would not say it."},
    {"kind": "told", "quote": "words nobody wrote", "why": "Made up."},
    {"kind": "nonsense", "quote": "the boat was sold", "why": "No such kind."}]})


@pytest.fixture
def night(monkeypatch, tmp_path):
    """Two writers; change `google` to see what happens when Google fails."""
    at = {"google": [MARKS, "Hers\n\n" + SCENE], "asked": [], "paid": 0}
    monkeypatch.setattr(practice, "FILE", tmp_path / "practice.json")

    class Google:
        def __init__(self, model):
            pass

        def generate(self, system, user, json_mode=True):
            at["asked"].append(user)
            got = at["google"].pop(0)
            if isinstance(got, Exception):
                raise got
            return got

    class Ours:
        def generate(self, system, user, json_mode=False):
            at["paid"] += 1
            return "Ours\n\n" + SCENE

    monkeypatch.setattr(practice, "GeminiProvider", Google)
    monkeypatch.setattr(engine, "get_provider", Ours)
    return at


def test_a_night_keeps_both_scenes_and_only_marks_that_quote_the_scene(night):
    practice.tonight("2026-12-31")
    seen = practice.seen()
    assert seen["faults"] == [{"name": practice.FAULTS["told"], "count": 1}]
    (kept,) = seen["nights"]
    assert [m["quote"] for m in kept["marks"]] == ["the boat was sold"]
    assert kept["ours"]["title"] == "Ours" and kept["google"]["title"] == "Hers"
    assert night["paid"] == 1


def test_a_second_scene_that_fails_still_leaves_the_marks(night):
    night["google"] = [MARKS, ProviderError("503")]
    practice.tonight("2026-12-31")
    assert practice.seen()["nights"][0]["google"] is None


@pytest.mark.parametrize("answer", [ProviderError("503"), "not json"])
def test_no_marks_keeps_nothing_and_is_not_tried_again_that_night(night, answer):
    night["google"] = [answer]
    practice.tonight("2026-12-31")
    assert practice.seen() == {"faults": [], "nights": []} and practice.tried("2026-12-31")


def test_its_calls_come_out_of_the_librarys_and_it_runs_once(night, monkeypatch, tmp_path):
    monkeypatch.setattr(library, "FILE", tmp_path / "library.json")
    monkeypatch.setattr(library.allowance, "calls_made", lambda m: len(night["asked"]))
    library.practise("2026-12-31")
    library.practise("2026-12-31")
    assert library._spend("2026-12-31")["calls"] == len(night["asked"]) == 2


def test_practice_never_stops_the_library(monkeypatch, tmp_path):
    monkeypatch.setattr(library, "FILE", tmp_path / "library.json")
    monkeypatch.setattr(practice, "tried", lambda day: False)
    monkeypatch.setattr(practice, "tonight", lambda day: 1 / 0)
    library.practise("2026-12-31")


def test_every_cast_is_whole():
    for _, cast in practice.CASTS:
        sheet = grounding.cast_sheet(cast)
        assert cast.fabricated and f"with {cast.characters[0].name} (" in sheet


def test_only_the_owner_sees_it(client):
    assert client.get("/api/practice").status_code in (403, 404)
