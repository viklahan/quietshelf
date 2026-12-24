"""Scout harvest: stripper correctness + endpoint contract (mocked network)."""
import json

import pytest
from fastapi.testclient import TestClient

from app.services.scout import reddit


def _child(**kw):
    d = {
        "title": "Why does achieving my goal feel so empty?",
        "selftext": "I finally got the promotion I worked 3 years for and I feel... nothing?",
        "score": 847, "num_comments": 312, "created_utc": 1753700000,
        "permalink": "/r/selfimprovement/comments/abc/", "subreddit": "selfimprovement",
        "stickied": False,
    }
    d.update(kw)
    return {"kind": "t3", "data": d}


def test_strip_post_keeps_human_fields():
    p = reddit.strip_post(_child())
    assert p["title"].startswith("Why does")
    assert p["score"] == 847 and p["comments"] == 312
    assert p["permalink"].startswith("https://reddit.com/r/")
    assert "promotion" in p["body"]


def test_strip_post_drops_stickied_and_empty():
    assert reddit.strip_post(_child(stickied=True)) is None
    assert reddit.strip_post(_child(title="")) is None


def test_strip_post_caps_walls_of_text():
    p = reddit.strip_post(_child(selftext="word " * 1000))
    assert len(p["body"]) <= reddit.SELFTEXT_CAP + 2
    assert p["body"].endswith("\u2026")


def test_clean_source_forms():
    for form in ("selfimprovement", "r/selfimprovement", "/r/selfimprovement/",
                 "https://www.reddit.com/r/selfimprovement"):
        assert reddit._clean_source(form) == "selfimprovement"


def test_build_material_contains_signal_numbers():
    posts = [reddit.strip_post(_child())]
    mat = reddit.build_material(posts)
    assert "\u25b2847" in mat and "312 comments" in mat
    assert "https://reddit.com" in mat


def test_suggest_gather_fans_and_dedupes(monkeypatch):
    from app.services.scout import suggest

    calls = []
    def fake_fetch(client, engine, query):
        calls.append((engine, query))
        # engine-specific completions, plus one overlap to prove global dedupe
        return [f"{engine} {query} suggestion", "feeling stuck at work"]
    monkeypatch.setattr(suggest, "fetch_suggestions", fake_fetch)

    out = suggest.gather(["feeling stuck"])
    assert out["count"] > 0
    assert "SEARCH SUGGESTIONS" in out["section"]
    assert "[google autocomplete]" in out["section"]
    assert "[youtube autocomplete]" in out["section"]
    # duplicate "feeling stuck at work" collapsed to one line
    assert out["section"].count("feeling stuck at work") == 1
    # fanout hit ALL engines x prefixes
    engines = {c[0] for c in calls}
    assert engines == {"google", "youtube", "bing", "yahoo", "yandex"}


def test_fetch_listing_never_masks_identity(monkeypatch):
    """Responsible Builder Policy: no masking how we access. Every request,
    anonymous or OAuth, must carry the honest QuietShelf UA."""
    import httpx as _httpx
    reddit._cache.clear()
    reddit._token["value"] = None
    monkeypatch.delenv("REDDIT_CLIENT_ID", raising=False)
    monkeypatch.delenv("REDDIT_CLIENT_SECRET", raising=False)
    monkeypatch.setattr(reddit.time, "sleep", lambda s: None)
    seen = []

    class FakeResp:
        status_code = 403
        def raise_for_status(self):
            raise _httpx.HTTPStatusError("x", request=None, response=self)
        def json(self):
            return {}

    class FakeClient:
        def get(self, url, params=None, headers=None, timeout=None):
            seen.append(headers["User-Agent"])
            return FakeResp()

    with pytest.raises(_httpx.HTTPStatusError):
        reddit.fetch_listing(FakeClient(), "selfimprovement", "rising")
    assert seen, "no request made"
    assert all("QuietShelf" in ua for ua in seen)
    assert all("Mozilla" not in ua for ua in seen)


def test_fetch_listing_404_does_not_burn_attempts(monkeypatch):
    import httpx as _httpx
    reddit._cache.clear()
    monkeypatch.setattr(reddit.time, "sleep", lambda s: None)
    calls = []

    class FakeResp:
        status_code = 404
        def raise_for_status(self):
            raise _httpx.HTTPStatusError("x", request=None, response=self)
        def json(self):
            return {}

    class FakeClient:
        def get(self, url, **kw):
            calls.append(url)
            return FakeResp()

    with pytest.raises(_httpx.HTTPStatusError):
        reddit.fetch_listing(FakeClient(), "nonexistent_sub_xyz", "rising")
    assert len(calls) == 1  # 404 means the sub is gone; UA switching is pointless


def test_oauth_path_used_when_creds_present(monkeypatch):
    reddit._cache.clear()
    reddit._token["value"] = None
    monkeypatch.setenv("REDDIT_CLIENT_ID", "cid123")
    monkeypatch.setenv("REDDIT_CLIENT_SECRET", "sec456")
    monkeypatch.setattr(reddit.time, "sleep", lambda s: None)
    seen = {"posts": [], "token": []}

    class FakeResp:
        def __init__(self, payload):
            self.status_code = 200
            self._p = payload
        def raise_for_status(self):
            pass
        def json(self):
            return self._p

    class FakeClient:
        def post(self, url, data=None, auth=None, headers=None, timeout=None):
            seen["token"].append((url, auth, data))
            return FakeResp({"access_token": "tok789", "expires_in": 3600})
        def get(self, url, params=None, headers=None, timeout=None):
            seen["posts"].append((url, headers))
            return FakeResp({"data": {"children": [_child()]}})

    posts = reddit.fetch_listing(FakeClient(), "selfimprovement", "rising")
    assert len(posts) == 1
    assert seen["token"][0][1] == ("cid123", "sec456")
    url, headers = seen["posts"][0]
    assert url.startswith("https://oauth.reddit.com/")
    assert headers["Authorization"] == "bearer tok789"


def test_token_cached_across_listings(monkeypatch):
    reddit._cache.clear()
    reddit._token["value"] = None
    monkeypatch.setenv("REDDIT_CLIENT_ID", "cid")
    monkeypatch.setenv("REDDIT_CLIENT_SECRET", "sec")
    monkeypatch.setattr(reddit.time, "sleep", lambda s: None)
    token_calls = []

    class FakeResp:
        status_code = 200
        def __init__(self, p): self._p = p
        def raise_for_status(self): pass
        def json(self): return self._p

    class FakeClient:
        def post(self, *a, **k):
            token_calls.append(1)
            return FakeResp({"access_token": "t", "expires_in": 3600})
        def get(self, url, **k):
            return FakeResp({"data": {"children": [_child(permalink="/r/x/" + url[-6:])]}})

    reddit.fetch_listing(FakeClient(), "sub1", "rising")
    reddit.fetch_listing(FakeClient(), "sub1", "top")
    reddit.fetch_listing(FakeClient(), "sub2", "rising")
    assert len(token_calls) == 1  # one token serves the whole harvest


def test_no_creds_falls_back_to_anonymous(monkeypatch):
    reddit._cache.clear()
    reddit._token["value"] = None
    monkeypatch.delenv("REDDIT_CLIENT_ID", raising=False)
    monkeypatch.delenv("REDDIT_CLIENT_SECRET", raising=False)
    monkeypatch.setattr(reddit.time, "sleep", lambda s: None)
    seen = []

    class FakeResp:
        status_code = 200
        def raise_for_status(self): pass
        def json(self): return {"data": {"children": [_child()]}}

    class FakeClient:
        def post(self, *a, **k):
            raise AssertionError("must not request a token without creds")
        def get(self, url, params=None, headers=None, timeout=None):
            seen.append(url)
            return FakeResp()

    posts = reddit.fetch_listing(FakeClient(), "selfimprovement", "rising")
    assert len(posts) == 1
    assert seen[0].startswith("https://www.reddit.com/")


def test_engine_configs_use_right_query_params(monkeypatch):
    from app.services.scout import suggest
    suggest._cache.clear()
    seen = []

    class FakeResp:
        status_code = 200
        def raise_for_status(self): pass
        def json(self): return ["q", ["a suggestion"]]

    class FakeClient:
        def get(self, url, params=None, headers=None, timeout=None):
            seen.append((url, params))
            return FakeResp()

    for engine in suggest.ENGINES:
        suggest.fetch_suggestions(FakeClient(), engine, "feeling stuck")
    assert any("bing.com" in u and p.get("query") == "feeling stuck" for u, p in seen)
    assert any("yahoo.com" in u and p.get("command") == "feeling stuck" and p.get("output") == "fxjson" for u, p in seen)
    assert any("yandex.com" in u and p.get("part") == "feeling stuck" for u, p in seen)
    assert any("google.com" in u and p.get("ds") == "yt" for u, p in seen)


# ------------------------------------------------------------- the endpoints


def _events(resp):
    return [json.loads(ln[6:]) for ln in resp.text.splitlines() if ln.startswith("data: ")]


EV = [{"id": 1, "source": "bluesky", "text": "I set the table for two again", "url": "u",
       "date": "2026-12-22", "likes": 1, "replies": 0},
      {"id": 2, "source": "bluesky", "text": "the match was sad", "url": "u",
       "date": "2026-12-22", "likes": 1, "replies": 0}]


@pytest.fixture
def scout(client, monkeypatch):
    from app.services.scout import router as r
    monkeypatch.setattr(r.research, "gather", lambda f, p: {
        "evidence": EV, "trend": None, "terms": [], "errors": ["bing"], "since": "2026-12-16"})
    monkeypatch.setattr(r.writer, "sift", lambda f, e: e[:1])
    return client, r


def test_research_streams_progress_then_the_kept_evidence(scout):
    client, _ = scout
    ev = _events(client.post("/api/scout/research", json={"feeling": " LOSS "}))
    assert [e["type"] for e in ev][-1] == "done" and ev[0]["type"] == "progress"
    r = ev[-1]["result"]
    assert (len(r["evidence"]), r["gathered"], r["errors"]) == (1, 2, ["bing"])


@pytest.mark.parametrize("feeling", ["", "   ", "123 !!", "x" * 61])
def test_research_needs_a_feeling(scout, feeling):
    assert scout[0].post("/api/scout/research", json={"feeling": feeling}).status_code == 422


def test_script_and_revise_contract(scout, monkeypatch):
    client, r = scout
    angle = r.writer.Angle(contradiction="You wait, and yet", moment="a set table", question="For whom?")
    monkeypatch.setattr(r.writer, "pick_angle", lambda f, e, a: angle)
    monkeypatch.setattr(r.writer, "draft", lambda *a: {"script": "s", "problems": [], "writer": "w"})
    done = _events(client.post("/api/scout/script", json={"feeling": "loss", "evidence": EV}))[-1]
    assert done["result"]["script"] == "s" and done["result"]["angle"]["question"] == "For whom?"
    monkeypatch.setattr(r.writer, "revise", lambda b, p, a, *rest: {"script": b + "NEW" + a, "problems": [], "writer": "w"})
    done = _events(client.post("/api/scout/revise", json={
        "feeling": "loss", "before": "a ", "passage": "old", "after": " z", "instruction": "colder"}))[-1]
    assert done["result"]["script"] == "a NEW z"


def test_ai_failure_says_so_without_internals(scout, monkeypatch):
    from app.providers.base import ProviderError
    client, r = scout

    def dead(*a):
        raise ProviderError("groq key gsk_secret rejected")
    monkeypatch.setattr(r.writer, "pick_angle", dead)
    resp = client.post("/api/scout/script", json={"feeling": "loss", "evidence": EV})
    assert _events(resp)[-1]["type"] == "error" and "gsk_" not in resp.text


def test_oversized_requests_are_refused(scout):
    client, _ = scout
    assert client.post("/api/scout/script", json={"feeling": "loss", "evidence": EV * 100}).status_code == 422
    assert client.post("/api/scout/revise", json={
        "feeling": "loss", "passage": "x" * 12001, "instruction": "colder"}).status_code == 422


def test_scout_has_its_own_allowance(scout, monkeypatch):
    from app import deps
    from app.ratelimit import RateLimiter
    monkeypatch.setattr(deps, "_rate_limiter", RateLimiter(limit=0))
    assert scout[0].post("/api/scout/research", json={"feeling": "loss"}).status_code == 200
    monkeypatch.setattr(deps, "_scout_limiter", RateLimiter(limit=1))
    codes = [scout[0].post("/api/scout/research", json={"feeling": "loss"}).status_code for _ in range(2)]
    assert codes == [200, 429]


def test_one_visitor_cannot_hold_every_slot(scout, monkeypatch):
    client, r = scout
    monkeypatch.setattr(r, "_running", r.Counter({"testclient": r.MAX_JOBS_PER_IP}))
    ev = _events(client.post("/api/scout/research", json={"feeling": "loss"}))
    assert ev[-1]["type"] == "error" and "busy" in ev[-1]["message"]
    monkeypatch.setattr(r, "_running", r.Counter())
    assert _events(client.post("/api/scout/research", json={"feeling": "loss"}))[-1]["type"] == "done"
    assert r._running.total() == 0  # and the slot is given back


def test_the_slot_is_free_by_the_time_the_page_hears_done(scout, monkeypatch):
    import time
    client, r = scout
    monkeypatch.setattr(r, "_running", r.Counter())
    free = r._free_slot
    monkeypatch.setattr(r, "_free_slot", lambda ip: (time.sleep(0.3), free(ip)))
    assert _events(client.post("/api/scout/research", json={"feeling": "loss"}))[-1]["type"] == "done"
    assert r._running.total() == 0


def test_open_streams_do_not_use_up_server_threads(scout):
    import inspect
    _, r = scout
    from starlette.requests import Request
    req = Request({"type": "http", "headers": [], "client": ("1.2.3.4", 1)})
    assert inspect.isasyncgen(r._stream(req, lambda p: {}).body_iterator)


def test_new_drafts_have_a_daily_limit(scout, monkeypatch):
    from app import deps
    from app.ratelimit import RateLimiter
    client, r = scout
    monkeypatch.setattr(deps, "_scout_script_limiter", RateLimiter(limit=0, window_seconds=86400))
    assert client.post("/api/scout/script", json={"feeling": "loss", "evidence": EV}).status_code == 429
    assert client.post("/api/scout/research", json={"feeling": "loss"}).status_code == 200


def test_finished_research_is_reused_but_partial_is_not(scout, monkeypatch):
    client, r = scout
    r._found.clear()
    calls, errors = [], ["bing"]
    monkeypatch.setattr(r.research, "gather", lambda f, p: calls.append(f) or {
        "evidence": EV, "trend": None, "terms": [], "errors": list(errors), "since": "2026-12-16"})
    ask = lambda: _events(client.post("/api/scout/research", json={"feeling": "Loss"}))[-1]["type"]
    assert [ask(), ask(), len(calls)] == ["done", "done", 2]
    errors.clear()
    assert [ask(), ask(), len(calls)] == ["done", "done", 3]
    r._found.clear()


def test_revisions_have_a_daily_limit_of_their_own(scout, monkeypatch):
    from app import deps
    from app.ratelimit import RateLimiter
    client, r = scout
    monkeypatch.setattr(r.writer, "revise", lambda *a: {"script": "s", "problems": [], "writer": "w"})
    monkeypatch.setattr(deps, "_scout_revise_limiter", RateLimiter(limit=1, window_seconds=86400))
    body = {"feeling": "loss", "passage": "old", "instruction": "colder"}
    assert [client.post("/api/scout/revise", json=body).status_code for _ in range(2)] == [200, 429]


def test_a_chosen_angle_is_written_without_picking_again(scout, monkeypatch):
    client, r = scout
    monkeypatch.setattr(r.writer, "pick_angle", lambda *a: pytest.fail("picked again"))
    monkeypatch.setattr(r.writer, "draft", lambda f, angle, *a: {"script": angle["title"], "problems": [], "writer": "w"})
    done = _events(client.post("/api/scout/script", json={"feeling": "loss", "evidence": EV, "angle": {
        "title": "Mine", "contradiction": "You wait, and yet", "moment": "m", "question": "q"}}))[-1]
    assert done["result"]["script"] == "Mine"
