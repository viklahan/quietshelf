"""Scout research: honest windows, honest counts, one bad source never sinks it."""
from datetime import timedelta

import httpx
import pytest

from app.services.scout import feelings, research


@pytest.fixture(autouse=True)
def _fresh(monkeypatch):
    research._cache.clear()
    monkeypatch.setattr(research.suggest, "fetch_suggestions", lambda c, e, q: [f"{q} {e}"])
    monkeypatch.setattr(research, "fetch_trend", lambda c, f: None)
    monkeypatch.setattr(research, "fetch_posts", lambda c, p, s: [])


def _post(text, days_ago=1, **kw):
    when = (research._now() - timedelta(days=days_ago)).isoformat().replace("+00:00", "Z")
    return {"uri": "at://did:x/app.bsky.feed.post/abc", "author": {"did": "did:x"},
            "record": {"text": text, "createdAt": when}, "likeCount": 3, "replyCount": 1, **kw}


def _client(payload, status=200):
    return httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(status, json=payload)))


LONG = "I keep telling everyone it is fine and it is really not fine at all"


def test_posts_outside_the_week_short_or_labelled_are_dropped():
    posts = [_post(LONG), _post(LONG + " old", days_ago=9), _post("good grief"),
             _post(LONG + " adult", labels=[{"val": "porn"}]), {"record": {"text": LONG}}]
    got = _REAL_FETCH_POSTS(_client({"posts": posts}), "it is fine", research._now() - timedelta(days=7))
    assert [g["text"] for g in got] == [LONG]
    assert got[0]["url"] == "https://bsky.app/profile/did:x/post/abc"


def test_duplicates_merge_ids_are_unique_and_autocomplete_has_no_date(monkeypatch):
    item = {"source": "bluesky", "text": LONG, "url": "u", "date": "2026-12-22", "likes": 1, "replies": 0}
    monkeypatch.setattr(research, "fetch_posts", lambda c, p, s: [dict(item)])
    r = research.gather("trust", ["a phrase", "b phrase"])
    assert sum(e["source"] == "bluesky" for e in r["evidence"]) == 1
    assert len({e["id"] for e in r["evidence"]}) == len(r["evidence"])
    typed = [e for e in r["evidence"] if e["source"].startswith("autocomplete")]
    assert typed and all(e["date"] is None for e in typed)


def test_one_dead_source_is_named_and_not_cached(monkeypatch):
    calls = []

    def boom(c, p, s):
        calls.append(p)
        raise httpx.ConnectError("down")
    monkeypatch.setattr(research, "fetch_posts", boom)
    r = research.gather("trust", ["a phrase"])
    assert r["errors"] == ["bluesky"] and r["evidence"]
    research.gather("trust", ["a phrase"])
    assert len(calls) == 2


def test_everything_down_is_a_clean_error(monkeypatch):
    def boom(*a):
        raise httpx.ConnectError("down")
    monkeypatch.setattr(research, "fetch_posts", boom)
    monkeypatch.setattr(research, "fetch_trend", boom)
    monkeypatch.setattr(research.suggest, "fetch_suggestions", boom)
    with pytest.raises(research.ResearchError, match="bluesky"):
        research.gather("trust", ["a phrase"])


def test_good_run_is_cached(monkeypatch):
    calls = []
    monkeypatch.setattr(research, "fetch_posts", lambda c, p, s: calls.append(p) or [])
    research.gather("trust", ["a phrase"])
    research.gather("Trust", ["a phrase"])
    assert len(calls) == 1


def test_trend_compares_two_whole_weeks(monkeypatch):
    monkeypatch.setenv("SCOUT_CONTACT", "https://example.org")
    items = [{"views": 999}] * 2 + [{"views": 100}] * 7 + [{"views": 150}] * 7
    t = _REAL_FETCH_TREND(_client({"items": items}), "grief")
    assert (t["this_week"], t["last_week"], t["change_pct"]) == (1050, 700, 50)


def test_wikipedia_is_not_called_until_someone_signs_for_it(monkeypatch):
    monkeypatch.delenv("SCOUT_CONTACT", raising=False)
    assert _REAL_FETCH_TREND(None, "grief") is None


def test_no_article_or_too_little_history_is_no_trend(monkeypatch):
    monkeypatch.setenv("SCOUT_CONTACT", "https://example.org")
    assert _REAL_FETCH_TREND(_client({}, 404), "zxqv") is None
    assert _REAL_FETCH_TREND(_client({"items": [{"views": 5}] * 6}), "grief") is None


def test_key_terms_count_items_not_mentions():
    ev = [{"text": "Mental health, mental health, mental health"}] + [{"text": "my mental health is gone"}] * 3
    terms = {t["term"]: t["count"] for t in research.key_terms(ev, "sadness")}
    assert terms["mental health"] == 4
    assert "mental" not in terms


def test_key_terms_leave_out_our_own_search_words():
    ev = [{"text": "it is hard to trust my doctor"}] * 3
    assert [t["term"] for t in research.key_terms(ev, "trust", ["hard to trust"])] == ["doctor"]


def test_key_terms_handle_other_alphabets():
    ev = [{"text": "одиночество вечером"}] * 3
    assert research.key_terms(ev, "x")[0]["count"] == 3


def test_every_offered_feeling_has_phrases():
    assert set(feelings.LIVED_PHRASES) == {"trust", "loss", "faith", "hope", "sadness", "joy", "anger"}
    assert all(len(p) == 5 for p in feelings.LIVED_PHRASES.values())
    assert feelings.lived_phrases(" TRUST ") and feelings.lived_phrases("envy") is None


_REAL_FETCH_POSTS = research.fetch_posts
_REAL_FETCH_TREND = research.fetch_trend
