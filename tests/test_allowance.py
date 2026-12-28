"""How much is left: only what a service told us, never a guess."""
import json
from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient

from app import allowance, deps
from app.main import app
from app.providers import groq as groq_mod
from app.services.promote import footage


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    for store in (allowance._told, allowance._calls, allowance._out):
        store.clear()
    monkeypatch.setenv("LLM_PROVIDER", "waterfall")
    monkeypatch.setenv("WATERFALL_ORDER", "groq,gemini")
    for name in ("GROQ_API_KEY", "GEMINI_API_KEY", "PEXELS_API_KEY"):
        monkeypatch.setenv(name, "secret-" + name)
    monkeypatch.delenv("ACCESS_CODE", raising=False)


def rows():
    return {r["id"]: r for r in allowance.snapshot()["services"]}


def test_unknown_is_said_to_be_unknown():
    r = rows()
    assert (r["groq"]["left"], r["groq"]["limit"], r["pexels"]["left"]) == (None, None, None)
    gem = [v for k, v in r.items() if k.startswith("gemini:")]
    assert gem and all(g["calls"] == 0 and g["left"] is None for g in gem)


def test_a_real_groq_call_records_what_its_headers_say(monkeypatch):
    model = groq_mod.config.model_name("groq")
    body = {"id": "x", "object": "chat.completion", "created": 1, "model": model,
            "choices": [{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": "hi"}}]}
    sent = httpx.MockTransport(lambda req: httpx.Response(200, json=body, headers={
        "x-ratelimit-limit-requests": "1000", "x-ratelimit-remaining-requests": "940"}))
    real = groq_mod.groq_sdk.DefaultHttpxClient
    monkeypatch.setattr(groq_mod.groq_sdk, "DefaultHttpxClient", lambda **kw: real(transport=sent, **kw))
    monkeypatch.setattr(groq_mod, "acquire_slot", lambda name: None)
    assert groq_mod.GroqProvider().generate("s", "u", json_mode=False) == "hi"
    assert (rows()["groq"]["left"], rows()["groq"]["limit"]) == (940, 1000)


def test_old_figures_stop_being_shown():
    allowance.pexels_answered({"x-ratelimit-limit": "25000", "x-ratelimit-remaining": "10", "x-ratelimit-reset": "5"})
    assert rows()["pexels"]["left"] is None  # that month is over


def test_a_pexels_search_records_the_month(monkeypatch):
    monkeypatch.setattr(footage, "_client", lambda: httpx.Client(transport=httpx.MockTransport(
        lambda r: httpx.Response(200, json={"videos": []}, headers={
            "X-Ratelimit-Limit": "25000", "X-Ratelimit-Remaining": "24497", "X-Ratelimit-Reset": "4102444800"}))))
    footage.search_clips("allowance test term")
    assert (rows()["pexels"]["left"], rows()["pexels"]["limit"]) == (24497, 25000)


def test_gemini_is_out_only_when_the_daily_quota_is_named():
    model = "gemini-3.5-flash"
    refused = lambda q: {"error": {"details": [{"violations": [{"quotaId": q, "quotaValue": "20"}]}]}}
    allowance.gemini_called(model)
    allowance.gemini_refused(model, refused("GenerateRequestsPerMinutePerProjectPerModel-FreeTier"))
    for odd in (None, [], {"error": "x"}, {"error": {"details": [None, {"violations": [1]}]}}):
        allowance.gemini_refused(model, odd)
    row = rows()[f"gemini:{model}"]
    assert (row["left"], row["calls"]) == (None, 1)
    allowance.gemini_refused(model, refused("GenerateRequestsPerDayPerProjectPerModel-FreeTier"))
    row = rows()[f"gemini:{model}"]
    assert (row["left"], row["limit"]) == (0, 20) and row["resets_at"] > allowance.time.time()
    allowance.gemini_answered(model)
    assert rows()[f"gemini:{model}"]["left"] is None


def test_a_broken_reply_never_breaks_the_call():
    allowance.groq_answered(SimpleNamespace(request=SimpleNamespace(content=b"not json"), headers={}))
    allowance.pexels_answered({"x-ratelimit-limit": "lots", "x-ratelimit-remaining": None})
    assert rows()["pexels"]["left"] is None


def test_looking_uses_nothing_and_shows_no_keys(monkeypatch):
    client = TestClient(app)
    first = client.get("/api/allowance")
    assert first.status_code == 200 and client.get("/api/allowance").json()["yours"] == first.json()["yours"]
    assert "secret-" not in json.dumps(first.json())
    deps._footage_limiter.allow("testclient")
    clips = lambda: next(y for y in client.get("/api/allowance").json()["yours"] if y["id"] == "clips")
    before = clips()["left"]
    deps._footage_limiter.allow("testclient")
    assert clips()["left"] == before - 1
    monkeypatch.setenv("ACCESS_CODE", "letmein")
    assert client.get("/api/allowance").status_code == 401


def restart(monkeypatch):
    """What a deploy does: memory is gone, the file stays, the app starts again."""
    for store in (allowance._told, allowance._calls, allowance._out):
        store.clear()
    monkeypatch.setattr(allowance, "_started", allowance.time.time())
    with TestClient(app) as client:
        return client.get("/api/allowance").json()


def test_the_numbers_survive_a_restart(monkeypatch):
    model, now = "gemini-3.5-flash", allowance.time.time()
    monkeypatch.setattr(allowance, "_started", now - 5000)
    allowance._keep("groq", allowance.config.model_name("groq"), "1000", "940")
    allowance.pexels_answered({"x-ratelimit-limit": "25000", "x-ratelimit-remaining": "24194", "x-ratelimit-reset": "4102444800"})
    allowance.gemini_called(model)
    allowance.gemini_refused(model, {"error": {"details": [{"violations": [{"quotaId": "PerDayPerModel", "quotaValue": "20"}]}]}})
    before = allowance.snapshot()
    after = restart(monkeypatch)
    assert after["services"] == before["services"]
    assert after["since"] == before["since"] == now - 5000  # the count's start date comes back with the count
    r = {x["id"]: x for x in after["services"]}
    assert (r["groq"]["left"], r["pexels"]["left"], r[f"gemini:{model}"]["calls"]) == (940, 24194, 1)
    allowance.gemini_answered(model)
    assert {x["id"]: x for x in restart(monkeypatch)["services"]}[f"gemini:{model}"]["left"] is None


def test_saved_numbers_still_expire(monkeypatch):
    allowance._keep("groq", allowance.config.model_name("groq"), "1000", "940")
    allowance.pexels_answered({"x-ratelimit-limit": "25000", "x-ratelimit-remaining": "10", "x-ratelimit-reset": "5"})
    saved = json.loads(allowance.FILE.read_text(encoding="utf-8"))
    for row in saved["told"]:
        row["at"] -= 90000  # the server was down for more than a day
    allowance.FILE.write_text(json.dumps(saved), encoding="utf-8")
    r = {x["id"]: x for x in restart(monkeypatch)["services"]}
    assert (r["groq"]["left"], r["pexels"]["left"]) == (None, None)


@pytest.mark.parametrize("junk", ["", "{", "[]", "null", '{"told": 5, "calls": [], "out": "x", "since": "y"}',
                                  '{"since": 1, "told": [null, {"service": "groq"}], "calls": {"m": "x"}, "out": {"m": 3}}'])
def test_a_spoiled_file_means_unknown_not_broken(monkeypatch, junk):
    allowance.FILE.write_text(junk, encoding="utf-8")
    after = restart(monkeypatch)
    assert all(x["left"] is None and not x["calls"] for x in after["services"])
    assert after["since"] > allowance.time.time() - 60


def test_a_failed_save_never_breaks_the_call(monkeypatch, tmp_path):
    (tmp_path / "a-file").write_text("x", encoding="utf-8")
    monkeypatch.setattr(allowance, "FILE", tmp_path / "a-file" / "allowance.json")
    allowance._keep("groq", allowance.config.model_name("groq"), "1000", "940")
    assert rows()["groq"]["left"] == 940
