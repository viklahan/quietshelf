"""The mood right now. No network and no AI: every source is replaced."""
import datetime
import time

import pytest

from app.services.scout import mood, topics

GOOD = {"title": "Ready for It to Be Over", "line": "You keep saying next year will be better and cannot say what would change.",
        "name": "Starting over", "contradiction": "You want the year gone and you are not ready to lose what was in it.",
        "moment": "The dishes are done early and nobody goes up to bed.", "question": "What did you hope would be different by now?",
        "searches": ["dark kitchen night", "window rain"], "posts": [2, 1, 99], "questions": [1]}


def said(text, source="bluesky", i=0):
    return {"source": source, "text": text, "url": f"https://x/{text[:12]}{i}", "date": "2026-12-31"}


@pytest.fixture
def world(monkeypatch, tmp_path):
    monkeypatch.setenv("SCOUT_CONTACT", "x")
    monkeypatch.setattr(mood, "FILE", tmp_path / "mood.json")
    monkeypatch.setattr(mood, "_rest_until", 0.0)
    monkeypatch.setattr(mood, "_running", False)
    posts = [said(f"I am so tired of this whole year, day {i} of it", ("bluesky", "blog")[i % 2], i) for i in range(40)]
    at = {"posts": posts, "answers": [GOOD], "asked": 0}
    monkeypatch.setattr(mood, "_posts", lambda c, w, p: (at["posts"], 7))
    monkeypatch.setattr(mood, "_typed", lambda c, w, p: ["Why do I feel tired"])
    monkeypatch.setattr(mood.starts, "clips", lambda s: [])

    def answer(system, user, model):
        at["asked"] += 1
        return model.model_validate(at["answers"][min(at["asked"], len(at["answers"])) - 1])

    monkeypatch.setattr(mood, "generate_json", answer)
    return at


def test_a_reading_shows_its_counts_steps_and_the_writers_own_words(world):
    mood.update(wait=True)
    got = mood.current()
    assert got["mood"]["title"] == GOOD["title"] and got["mood"]["feelings"] == [{"name": "Tired", "count": 40}]
    assert len(got["mood"]["posts"]) == 2 and all(p["text"] in {x["text"] for x in world["posts"]} for p in got["mood"]["posts"])
    assert all(s["done"] for s in got["steps"]) and "47 posts" in got["steps"][0]["text"]
    assert not got["running"] and got["again_at"] > time.time()


def test_a_second_press_rests_and_a_restart_does_not_reset_it(world, monkeypatch):
    mood.update(wait=True)
    monkeypatch.setattr(mood, "_rest_until", 0.0)
    mood.update(wait=True)
    assert world["asked"] == 1


def test_the_one_before_is_remembered(world, monkeypatch):
    mood.update(wait=True)
    monkeypatch.setattr(mood, "_next", lambda: 0.0)
    world["answers"] = [{**GOOD, "title": "Glad It Is Nearly Done"}]
    mood.update(wait=True)
    assert mood.current()["mood"]["before"]["title"] == GOOD["title"]


@pytest.mark.parametrize("change", [{"line": "Forty percent, 40% of you, feel this way tonight."}, {"title": "Hopeful Yet Tense Tonight"}, {"title": "Hope and Sadness Together"},
                                    {"question": "Think about it."}, {"line": "You sit with the abuse and say nothing of it."}])
def test_words_that_fail_the_checks_are_never_shown(world, change):
    world["answers"] = [{**GOOD, **change}]
    mood.update(wait=True)
    got = mood.current()
    assert got["mood"] is None and "words" in got["note"] and world["asked"] == 4


def test_too_few_people_is_not_a_mood_and_the_last_reading_stays(world, monkeypatch):
    mood.update(wait=True)
    monkeypatch.setattr(mood, "_next", lambda: 0.0)
    world["posts"] = world["posts"][:5]
    mood.update(wait=True)
    assert mood.current()["mood"]["title"] == GOOD["title"] and "Too few" in mood.current()["note"]


def test_a_greeting_is_not_a_feeling():
    posts = [said("Happy New Year to all of you from me")] * 3 + [said("I am happy it is done")] * 2
    assert mood.count(posts) == [{"name": "Happy", "count": 2}]


def test_no_feeling_is_ever_searched_for():
    for day in (datetime.date(2026, 1, 1) + datetime.timedelta(days=i) for i in range(365)):
        when = mood.occasion(day)
        for words in (*mood.OPENERS, *mood.TAGS, *when["phrases"], *when["tags"], *mood.TYPED, *when["typed"]):
            assert not any(rx.search(words) for rx in mood._FEELINGS.values()), words


@pytest.mark.parametrize("day,name", [((2026, 12, 31), "New Year’s Eve"), ((2027, 1, 1), "New Year’s Day"), ((2026, 11, 26), "Thanksgiving"),
                                      ((2027, 5, 9), "Mother’s Day"), ((2026, 3, 10), "")])
def test_it_knows_the_time_of_year(day, name):
    assert mood.occasion(datetime.date(*day))["name"] == name


def test_the_year_that_is_ending():
    assert mood.occasion(datetime.date(2026, 12, 31))["phrases"][:2] == ["2026 was", "in 2027 I"]
    assert mood.occasion(datetime.date(2027, 1, 2))["phrases"][:2] == ["2026 was", "in 2027 I"]


def test_private_and_young_writers_are_put_aside(monkeypatch):
    from concurrent.futures import ThreadPoolExecutor

    keep = "I sat on the back step tonight and did not want to go in."
    texts = [keep, keep, "I am 15 and today I sat on the back step for an hour.", "I told nobody about the abuse for years and years."]
    monkeypatch.setattr(mood.research, "fetch_posts", lambda c, p, s: [said(t) for t in texts] if p == "today I" else [])
    for name in ("_mastodon", "_blogs"):
        monkeypatch.setattr(mood.voices, name, lambda c, t: [])
    monkeypatch.setattr(mood.voices, "latest", lambda c: [])
    with ThreadPoolExecutor(2) as pool:
        posts, aside = mood._posts(None, mood.occasion(datetime.date(2026, 3, 10)), pool)
    assert [p["text"] for p in posts] == [keep] and aside == 3


def test_the_page_can_look_and_ask(client, monkeypatch):
    monkeypatch.delenv("SCOUT_CONTACT", raising=False)
    assert client.get("/api/scout/topics/mood").json()["on"] is False
    r = client.post("/api/scout/topics/mood")
    assert r.status_code == 202 and r.json()["running"] is False


def test_one_every_morning(world, monkeypatch):
    now = topics.pacific_now()
    assert mood.due()
    mood.update(wait=True)
    assert not mood.due()
    monkeypatch.setattr(mood, "pacific_now", lambda: (now + datetime.timedelta(days=1)).replace(hour=topics.MORNING))
    assert mood.due()


def test_a_refused_answer_is_told_why(world, monkeypatch):
    users = []
    bad = {**GOOD, "line": "You carry the year around like a stone you meant to put down."}

    def answer(system, user, model):
        users.append(user)
        return model.model_validate(bad if len(users) == 1 else GOOD)

    monkeypatch.setattr(mood, "generate_json", answer)
    mood.update(wait=True)
    assert mood.current()["mood"] and "like a" in users[1].split("YOUR LAST ANSWER")[1]
