"""The nightly library of ways in. No network and no AI: every source is replaced."""
import datetime
import json

import pytest

from app.services.promote import footage
from app.services.scout import library, starts, topics, voices

GOT = {"title": "Quiet Rooms That Feel Like Blame", "contradiction": "You asked for peace, and now that it is here you listen for what is wrong.",
       "moment": "The house empties and you put the kettle on for company.", "question": "Who taught you that quiet means trouble?"}
TODAY = datetime.date.today().isoformat()
POST = {"text": "I keep checking my phone.", "url": "u", "date": TODAY, "source": "blog"}


@pytest.fixture
def night(monkeypatch, tmp_path):
    """Ten at night, a writer that answers, and a clock and a call count to change."""
    at = {"hour": 22, "calls": 0, "each": 1, "asked": []}
    monkeypatch.setattr(library, "FILE", tmp_path / "library.json")
    monkeypatch.setattr(library, "PICKED", tmp_path / "picked.json")
    monkeypatch.setattr(library, "pacific_now", lambda: datetime.datetime(2026, 12, 31, at["hour"]))
    monkeypatch.setattr(library.allowance, "calls_made", lambda m: at["calls"])
    monkeypatch.setattr(library.allowance, "used_up", lambda m: False)
    monkeypatch.setattr(topics, "questions", lambda c, t: ["Why am I like this"])
    monkeypatch.setattr(topics, "said_about", lambda c, t, talk: [])
    monkeypatch.setattr(topics, "sort", lambda t, q, s: (q, [dict(POST)]))

    def write(t, used):
        at["calls"] += at["each"]
        at["asked"].append((t["name"], used))
        return {**GOT, "searches": []}

    monkeypatch.setattr(starts, "write", write)
    library._stop.clear()
    topics._stop.clear()  # a test that closed the app leaves it set
    return at


def test_it_writes_for_new_topics_and_stops_at_the_nights_limit(night):
    assert library.write_some(None, [])
    done = [n for n, _ in night["asked"]]
    assert len(done) == len(set(done)) == library.NIGHTLY == len(library.index())
    assert library.write_some(None, []) and len(night["asked"]) == library.NIGHTLY  # a restart spends nothing more


def test_retries_count_toward_the_limit(night):
    night["each"] = 4
    library.write_some(None, [])
    assert night["calls"] == library.NIGHTLY


def test_nothing_before_ten_or_once_the_day_is_spent(night, monkeypatch):
    night["hour"] = 21
    assert library.write_some(None, []) and not night["asked"]
    night["hour"] = 23
    monkeypatch.setattr(library.allowance, "used_up", lambda m: True)
    assert library.write_some(None, []) and not night["asked"]


def test_a_busy_writer_ends_the_round_and_is_counted(night, monkeypatch):
    def busy(t, used):
        raise library.ProviderError("503")

    monkeypatch.setattr(starts, "write", busy)
    assert not library.write_some(None, []) and library._spend("2026-12-31")["calls"] == 1


def test_a_topic_with_nothing_found_costs_no_call_and_looking_stops_too(night, monkeypatch):
    monkeypatch.setattr(topics, "sort", lambda t, q, s: ([], []))
    library.write_some(None, [])
    assert not night["asked"] and library._spend("2026-12-31")["looks"] == library.LOOKS


def test_a_refused_idea_is_not_kept_and_goes_to_the_back(night, monkeypatch):
    first = library._next()["name"]
    monkeypatch.setattr(starts, "write", lambda t, u: {**GOT, "question": "Think about it.", "searches": []})
    monkeypatch.setattr(library, "LOOKS", 1)
    library.write_some(None, [])
    assert library.index() == [] and library._next()["name"] != first


def test_later_rounds_are_told_what_was_used_and_three_are_kept(night, monkeypatch):
    monkeypatch.setattr(topics, "load_list", lambda: [{"name": "Envy", "phrases": ["p"]}])
    n = iter(range(99))
    real = starts.write
    monkeypatch.setattr(starts, "write", lambda t, u: {**real(t, u), "title": f"One More Quiet Way {'abcdefghijklmnop'[next(n)]}"})
    library.write_some(None, [])
    assert len(library.one("Envy")["ways"]) == library.MAX_WAYS
    assert night["asked"][0][1] == [] and night["asked"][1][1] == [GOT["contradiction"]]


def test_the_mornings_idea_is_kept_too(night, monkeypatch, tmp_path):
    monkeypatch.setenv("GEMINI_API_KEY", "x")
    monkeypatch.setattr(topics, "FILE", tmp_path / "topics.json")
    monkeypatch.setattr(topics.allowance, "_out", {})
    topics._save({"made_at": 1.0, "topics": [{"name": "Envy", "questions": ["why"], "posts": []}]})
    assert topics.fill_starts() and library.one("Envy")["ways"][0]["title"] == GOT["title"]


def test_the_page_reads_it_and_old_posts_drop_off(night, client):
    library.keep({"name": "Envy", "questions": ["why"], "posts": [POST, {**POST, "date": "2020-01-01"}]}, {**GOT, "made_at": 1})
    assert [t["name"] for t in client.get("/api/scout/library").json()["topics"]] == ["Envy"]
    assert len(client.get("/api/scout/library/Envy").json()["posts"]) == 1
    assert client.get("/api/scout/library/Regret").status_code == 404


@pytest.mark.parametrize("text", ["{bad", "[]", '{"topics": 5}'])
def test_a_spoiled_file_is_an_empty_library(night, client, text):
    library.FILE.write_text(text, encoding="utf-8")
    assert client.get("/api/scout/library").json() == {"topics": []}


def test_presses_are_totals_and_the_owner_is_not_counted(night, client, monkeypatch):
    press = lambda name="Envy", **h: client.post("/api/scout/library/picked", json={"name": name, "where": "library"}, headers=h)  # noqa: E731
    monkeypatch.setenv("OWNER_CODE", "")
    assert press().status_code == 204 and not library.PICKED.exists()
    monkeypatch.setenv("OWNER_CODE", "a-long-owner-code")
    press(), press(), press("not a topic"), press(**{"X-Owner-Code": "a-long-owner-code"})
    assert library.picks()["library"] == [{"name": "Envy", "count": 2}] and library.picks()["week"] == []
    assert set(json.loads(library.PICKED.read_text(encoding="utf-8"))) == {"since", "library"}
    assert client.get("/api/visits", headers={"X-Owner-Code": "a-long-owner-code"}).json()["picks"]["library"]


def test_one_new_clip_a_search_and_a_silent_pexels_costs_only_the_clip(monkeypatch):
    def search(term, *a):
        if term == "down":
            raise footage.FootageUnavailable("x")
        return {"clips": [{"id": 1}, {"id": 2}]}

    monkeypatch.setattr(footage, "search_clips", search)
    assert [c["id"] for c in starts.clips(["rain", "down", "dusk", "hands"])] == [1, 2]


@pytest.mark.parametrize("text", ["I won Creator of the Year at the Disabled Creators' Award.", "Since my diagnosis I envy everyone.", "As a gay man I get so jealous."])
def test_posts_that_say_what_someone_is_are_left_out(text):
    assert voices.TELLS.search(text) and topics._private(text)


def test_no_contact_or_no_key_no_thread(monkeypatch):
    monkeypatch.setattr(library.threading, "Thread", lambda **k: pytest.fail("started"))
    for contact, key in (("", "x"), ("me", "")):
        monkeypatch.setenv("SCOUT_CONTACT", contact)
        monkeypatch.setenv("GEMINI_API_KEY", key)
        library.start()
