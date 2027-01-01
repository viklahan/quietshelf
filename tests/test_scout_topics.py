"""Scout's five topics of the week. No network and no AI: every source is replaced."""
import datetime
import json
import time

import httpx
import pytest

from app.providers.json_engine import JSONParseError
from app.services.scout import library, research, topics


@pytest.fixture(autouse=True)
def _own_file(monkeypatch, tmp_path):
    monkeypatch.setattr(topics, "FILE", tmp_path / "scout" / "topics.json")
    monkeypatch.setattr(library, "FILE", tmp_path / "scout" / "library.json")
    monkeypatch.setattr(topics, "PAUSE", 0)
    monkeypatch.setattr(topics, "TURNED_AWAY", (0, 0))
    topics._stop.clear()


def T(name, now, before, group=None, days_up=7):
    return {"name": name, "readers": now, "before": before, "days_up": days_up, "group": group or name,
            "article": name, "url": "u", "phrases": ["p"]}


def names(counted):
    return [(t["name"], t["rising"]) for t in topics.rank(counted)]


def test_the_list_is_sound():
    listed = topics.load_list()
    assert len(listed) >= 130
    assert all(2 <= len(t["phrases"]) <= 3 and t["group"] and t["article"] for t in listed)
    for key in ("name", "article"):
        assert len({t[key] for t in listed}) == len(listed)
    text = topics.LIST.read_text(encoding="utf-8").split("\n", 4)[-1]
    assert not topics._SENSITIVE.search(text)


def test_biggest_rise_first():
    assert names([T("a", 1100, 900), T("b", 2000, 1000), T("c", 1500, 1000)]) == [("b", True), ("c", True), ("a", True)]


def test_few_readers_never_count():
    assert names([T("tiny", 499, 10), T("a", 1100, 900)]) == [("a", True)]


def test_a_rise_within_chance_or_from_one_odd_day_is_not_called_a_rise():
    assert names([T("guilt", 707, 637), T("odd", 1700, 1100, days_up=2), T("falling", 900, 1500)]) == [
        ("odd", False), ("falling", False), ("guilt", False)]


def test_most_read_fill_the_gaps_after_the_risers():
    got = names([T("up", 600, 400), T("big", 9000, 9000), T("mid", 5000, 5000), T("low", 700, 700)])
    assert got == [("up", True), ("big", False), ("mid", False), ("low", False)]


def test_one_topic_a_group_and_five_in_all():
    got = names([T("x", 2000, 1000, "g"), T("y", 1900, 1000, "g")] + [T(str(i), 1500, 1000 + i) for i in range(9)])
    assert len(got) == 5 and ("y", True) not in got


def _trend(now=700, before=500):
    return {"article": "A", "url": "u", "this_week": now, "last_week": before, "change_pct": 40, "days_up": 7}


def test_wikipedia_saying_slow_down_is_waited_out(monkeypatch):
    calls = []

    def trend(_, article):
        calls.append(article)
        if len(calls) == 1:
            raise httpx.HTTPStatusError("x", request=httpx.Request("GET", "http://x"), response=httpx.Response(429))
        return _trend()

    monkeypatch.setattr(research, "article_trend", trend)
    assert topics.count_readers(None, [T("a", 0, 0)])[0]["readers"] == 700 and len(calls) == 2


def test_too_few_answers_is_a_failed_run(monkeypatch):
    def trend(_, article):
        if article in "ab":
            raise httpx.ConnectError("x")
        return _trend()

    monkeypatch.setattr(research, "article_trend", trend)
    with pytest.raises(research.ResearchError):
        topics.count_readers(None, [T(n, 0, 0) for n in "abcde"])


def test_days_up_counts_against_last_weeks_middle_day(monkeypatch):
    monkeypatch.setenv("SCOUT_CONTACT", "https://example.org")
    views = [10] * 6 + [100] + [11] * 5 + [9, 9]
    client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, json={"items": [{"views": v} for v in views]})))
    assert research.article_trend(client, "A")["days_up"] == 5


def test_questions_are_questions_and_not_repeats(monkeypatch):
    monkeypatch.setattr(topics.suggest, "fetch_suggestions", lambda c, e, q: [
        "why can't i stand silence", "why can't i stand the silence", "silence lyrics", "why silence", "why suicide is not talked about"])
    assert topics.questions(None, T("Silence", 0, 0)) == ["Why can't I stand silence"]


def test_posts_lose_names_and_links(monkeypatch):
    monkeypatch.setattr(topics.research, "fetch_posts", lambda c, p, s: [
        {"text": f"@sam.bsky.social my dad and I have not talked in years https://x.co/a #family {'and so on ' * 40}",
         "url": "https://bsky.app/1", "date": "2026-12-27", "likes": 1, "replies": 0}])
    text = topics.posts(None, T("a", 0, 0))[0]["text"]
    assert text.startswith("my dad and I") and "http" not in text and "#" not in text and len(text) <= topics.POST_CHARS + 1


SAID = [{"text": f"post {i}", "url": f"u{i}", "date": "d", "likes": 9, "replies": 0} for i in range(1, 6)]


def test_sorting_can_only_pick_from_what_was_found(monkeypatch):
    monkeypatch.setattr(topics, "generate_json", lambda *a: topics.Picked(questions=[2, 2, 99, 0], posts=[5, 1, 2, 3]))
    asked, said = topics.sort(T("a", 0, 0), ["q1", "q2"], SAID)
    assert asked == ["q2"] and [p["text"] for p in said] == ["post 5", "post 1"]
    assert set(said[0]) == {"text", "url", "date", "source"}


def test_failed_sorting_shows_nothing(monkeypatch):
    def fail(*a):
        raise JSONParseError("x")

    monkeypatch.setattr(topics, "generate_json", fail)
    assert topics.sort(T("a", 0, 0), ["q1"], SAID) == ([], [])


def _made(ago=0.0, n=1):
    return {"made_at": time.time() - ago, "looked_at": 135, "topics": [{"name": "a"}] * n}


def test_a_failed_run_keeps_the_last_one(monkeypatch):
    monkeypatch.setattr(topics, "make", lambda: _made())
    assert topics.refresh()
    before = topics.current()

    def fail():
        raise research.ResearchError("x")

    monkeypatch.setattr(topics, "make", fail)
    assert not topics.refresh() and topics.current() == before


@pytest.mark.parametrize("text", ["{bad", "null", "[]", '{"made_at": "x", "topics": []}', '{"made_at": 5}'])
def test_a_spoiled_file_shows_no_topics(client, text):
    topics.FILE.parent.mkdir(parents=True)
    topics.FILE.write_text(text, encoding="utf-8")
    assert client.get("/api/scout/topics").json()["topics"] == []


def test_the_page_reads_the_saved_file_and_old_ones_are_hidden(client):
    topics.FILE.parent.mkdir(parents=True)
    topics.FILE.write_text(json.dumps(_made(ago=7 * 86400)), encoding="utf-8")
    assert len(client.get("/api/scout/topics").json()["topics"]) == 1
    topics.FILE.write_text(json.dumps(_made(ago=9 * 86400)), encoding="utf-8")
    assert client.get("/api/scout/topics").json()["topics"] == []


def test_once_a_day_after_five_in_the_morning():
    zone = datetime.timezone(datetime.timedelta(hours=-8))
    at = lambda d, h: datetime.datetime(2026, 12, d, h, tzinfo=zone)  # noqa: E731
    assert topics.due(at(28, 1))  # nothing saved yet
    topics.FILE.parent.mkdir(parents=True)
    topics.FILE.write_text(json.dumps({"made_at": at(27, 9).timestamp(), "shape": topics.SHAPE, "topics": []}), encoding="utf-8")
    assert [topics.due(at(d, h)) for d, h in ((27, 20), (28, 4), (28, 5), (28, 12))] == [False, False, True, True]
    topics.FILE.write_text(json.dumps({"made_at": at(27, 9).timestamp(), "topics": []}), encoding="utf-8")
    assert topics.due(at(27, 10))  # made by an older version


def test_no_contact_no_thread(monkeypatch):
    monkeypatch.setenv("SCOUT_CONTACT", " ")
    monkeypatch.setattr(topics.threading, "Thread", lambda **k: pytest.fail("started"))
    topics.start()


GOT = {"title": "Quiet Rooms That Feel Like Blame", "contradiction": "You asked for peace, and now that it is here you listen for what is wrong.",
       "moment": "The house empties and you put the kettle on for company.", "question": "Who taught you that quiet means trouble?"}


@pytest.fixture
def five(monkeypatch):
    """Two topics saved today, a Gemini key, and a writer that answers."""
    monkeypatch.setenv("GEMINI_API_KEY", "x")
    monkeypatch.setattr(topics.allowance, "_out", {})
    asked = []
    monkeypatch.setattr(topics.starts, "write", lambda t, avoid: asked.append((t["name"], avoid)) or dict(GOT))
    topics._save({"made_at": time.time(), "looked_at": 135, "topics": [
        {"name": n, "questions": ["why"], "posts": [{"text": "p"}]} for n in "ab"]})
    return asked


def _starts():
    return [bool(t.get("start")) for t in topics.current()["topics"]]


def test_each_topic_gets_one_way_in_and_no_more_calls_that_day(five):
    assert topics.fill_starts() and _starts() == [True, True]
    assert five == [("a", []), ("b", [GOT["contradiction"]])]
    assert topics.fill_starts() and len(five) == 2
    assert "start_tries" not in topics.current()


def test_a_busy_writer_is_left_alone_and_tries_run_out_even_across_restarts(five, monkeypatch):
    calls = []

    def busy(t, avoid):
        calls.append(t["name"])
        raise topics.ProviderError("503")

    monkeypatch.setattr(topics.starts, "write", busy)
    assert not topics.fill_starts() and calls == ["a"]  # one refusal ends the round
    while not topics.fill_starts():
        pass
    assert sorted(calls) == ["a"] * topics.START_TRIES + ["b"] * topics.START_TRIES and _starts() == [False, False]


def test_a_spent_day_or_no_key_makes_no_calls(five, monkeypatch):
    monkeypatch.setattr(topics.allowance, "used_up", lambda m: True)
    assert not topics.fill_starts()
    monkeypatch.setenv("GEMINI_API_KEY", "")
    assert topics.fill_starts() and not five


@pytest.mark.parametrize("change", [
    {"title": "Quiet"}, {"question": "Think about it."}, {"moment": "See https://x.co for more."},
    {"contradiction": "Studies say 40% of people feel this."}, {"moment": "They read about abuse and go quiet."},
    {"moment": "And my dad and I have not talked in years."}])
def test_a_way_in_that_fails_its_checks_is_not_shown(five, monkeypatch, change):
    made = topics._saved()
    made["topics"][0]["posts"] = [{"text": "my dad and I have not talked in ages"}]
    topics._save(made)
    monkeypatch.setattr(topics.starts, "write", lambda t, a: {**GOT, **change} if t["name"] == "a" else dict(GOT))
    topics.fill_starts()
    assert _starts() == [False, True]


def test_yesterdays_way_in_stands_until_todays_is_written(five, monkeypatch):
    topics.fill_starts()
    monkeypatch.setattr(topics, "make", lambda: {"made_at": time.time() + 1, "looked_at": 135, "topics": [
        {"name": n, "questions": ["why"], "posts": []} for n in "bc"]})
    assert topics.refresh() and _starts() == [True, False]
    five.clear()
    topics.fill_starts()
    assert {n for n, _ in five} == {"b", "c"}


def test_only_the_best_writer_is_asked(monkeypatch):
    seen = []

    def best(system, user, json_mode, usable):
        seen.append((topics.starts.writer._mood.best_only, "a" in user))
        return usable(json.dumps(GOT)), "m"

    monkeypatch.setattr(topics.starts.writer, "_best", best)
    assert topics.starts.write({"name": "a", "questions": ["why a"], "posts": []}, []) == {**GOT, "searches": []} and seen == [(True, True)]


def test_one_from_each_place_before_a_second_from_any(monkeypatch):
    said = [{"text": f"{s}{i}", "url": "u", "date": "d", "source": s} for s, n in (("bluesky", 5), ("blog", 2), ("lemmy", 1)) for i in range(n)]
    monkeypatch.setattr(topics, "generate_json", lambda *a: topics.Picked(posts=list(range(1, 9))))
    assert [p["text"] for p in topics.sort(T("a", 0, 0), [], said)[1]] == ["bluesky0", "blog0"]


def test_every_place_is_tidied_filtered_and_never_twice(monkeypatch):
    blog = {"source": "blog", "url": "https://a.blog/1", "date": "2026-12-20"}
    monkeypatch.setattr(topics, "posts", lambda c, t: [{"text": "I sat in the silence after everyone had gone home.", "url": "b", "date": "d", "source": "bluesky"}])
    monkeypatch.setattr(topics.voices, "gather", lambda c, t, talk: [
        {**blog, "text": "I sat in the silence after everyone had gone home."},
        {**blog, "text": "I kept silent about the abuse for my whole life until now."},
        {**blog, "text": "I told @ann my silence was never about her, see https://x.co/1"}])
    assert [(p["source"], p["text"]) for p in topics.said_about(None, T("a", 0, 0), [])] == [
        ("bluesky", "I sat in the silence after everyone had gone home."), ("blog", "I told my silence was never about her, see")]
