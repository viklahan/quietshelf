"""Things a page told people that turned out not to be so. One test for each."""
import re
from pathlib import Path

import pytest

from app import config, deps
from app.ratelimit import RateLimiter
from app.services.promote.mapper import _clean_transcript
from app.services.storymap import engine

WEB = Path(__file__).resolve().parents[1] / "web" / "src"


def page(name):
    return (WEB / name).read_text(encoding="utf-8")


def test_only_ai_runs_use_up_ai_runs(client, monkeypatch):
    monkeypatch.setattr(deps, "_rate_limiter", RateLimiter(limit=0))
    story = ("a.txt", b"Chapter One\n\nShe waited by the door.", "text/plain")
    assert client.post("/api/format", data={"title": "T", "author": "A", "theme": "classic"}, files={"file": story}).status_code == 200
    assert client.post("/api/promote/extract", files={"file": story}).status_code == 200
    for path in ("/api/storymap/scan", "/api/feedback"):
        assert client.post(path, data={}).status_code == 422, path  # refused for being empty, not for the limit
    assert client.post("/api/storymap/map", data={"text": "x"}).status_code == 429


# ---- Promote: every word pasted is spoken, or the page says which aren't

def test_brackets_times_and_apostrophes_survive():
    text = "3:14 in the morning, I woke.\n[whispering] Stay, she said [to no one].\nDON'T LOOK BACK\nI did."
    body, title = _clean_transcript(text)
    assert title == "" and "3:14 in the morning" in body and "[whispering] Stay, she said [to no one]." in body
    assert "Don't Look Back" in body


def test_a_real_transcript_is_still_cleaned():
    body, _ = _clean_transcript("0:00\n[Music] hello there.\n0:04 and welcome.\n1:02:03\nback [Applause] again.\n[♪♪♪]")
    assert body.split() == "hello there. and welcome. back again.".split()


@pytest.mark.parametrize("poem", ["I waited\nall night\n\nYou never came.", "I waited\n\nYou never came", "I waited"])
def test_the_first_line_of_a_poem_is_not_a_title(poem):
    body, title = _clean_transcript(poem)
    assert title == "" and body.split() == poem.split()


def test_a_title_on_its_own_is_still_a_title():
    assert _clean_transcript("Why We Wait\n\nYou wait at the door\nand wait.")[1] == "Why We Wait"
    assert "was read as the title, so the voice won’t say it" in page("pages/make/MakePage.tsx")


# ---- Story Map

def test_a_name_that_is_not_in_the_story_is_pointed_out(monkeypatch):
    found = {"story_detected": True, "confidence": "high", "characters": [
        {"id": "a", "name": "Clara Voss", "role": "protagonist"}, {"id": "b", "name": "Zorblax", "role": "other"},
        {"id": "c", "name": "The Narrator", "role": "other"}]}
    monkeypatch.setattr(engine, "generate_json", lambda system, user, model: model.model_validate(found))
    note = engine.map_story("Clara waited by the door for her brother.").note
    assert "Zorblax" in note and "Clara" not in note and "Narrator" not in note


def test_questions_know_who_is_already_on_the_map(client, monkeypatch):
    seen = []

    def fake(system, user, model):
        seen.append(user)
        raise engine.__dict__.get("JSONParseError", ValueError)("stop")

    monkeypatch.setattr(engine, "generate_json", fake)
    try:
        client.post("/api/storymap/imagine", data={"text": "a quiet house", "mode": "prompts", "existing": "Voss, Clara\nMateo\n"})
    except ValueError:
        pass
    assert "Voss, Clara, Mateo" in seen[0]


def test_the_page_and_the_server_agree_on_the_story_limit():
    assert int(re.search(r"QS_SM_MAX_WORDS = (\d+)", page("pages/StoryMapPage.tsx")).group(1)) == config.STORYMAP_MAX_WORDS
    assert f"up to {config.STORYMAP_MAX_WORDS:,} words" in page("pages/StoryMapPage.tsx")


# ---- Help: the examples can be pasted and run

def test_help_examples_run(client, monkeypatch):
    help_page = page("pages/HelpPage.tsx")
    assert "localhost" not in help_page
    calls = re.findall(r"method: '(GET|POST)',\s*path: '([^']+)'", help_page)
    assert len(calls) == 8
    for method, path in calls:
        if method == "GET":
            assert client.get(path).status_code == 200, path
    sample = re.search(r'-F "text=([^"]+)"', help_page).group(1)
    from app.services.storymap.router import _validate_caps
    assert _validate_caps(sample) >= 10


def test_failed_saves_are_said():
    assert "won’t save your work" in page("pages/make/MakePage.tsx")
    assert "wouldn’t save it" in page("pages/BlurbPage.tsx")
    assert "slice(0, 12)" not in page("pages/BlurbPage.tsx")


@pytest.mark.parametrize("name", ["FormatPage", "BlurbPage", "StoryMapPage", "ScoutPage", "make/MakePage"])
def test_every_studio_opens_by_saying_what_it_does(name):
    assert '<p className="qs-lead">' in page(f"pages/{name}.tsx")


def test_the_imagine_tooltips_match_what_the_ai_is_asked_for():
    story = page("pages/StoryMapPage.tsx")
    for asked, said in ((engine.FAB_SEED_SYSTEM_PROMPT, "people, and how they know"), (engine.FAB_FULL_SYSTEM_PROMPT, "people, with a central figure"),
                        (engine.FAB_PROMPTS_SYSTEM_PROMPT, "questions, the kind")):
        low, high = re.search(r"(\d) to (\d) (?:characters|generative)", asked).groups()
        assert f"about {low} to {high} {said}" in story
