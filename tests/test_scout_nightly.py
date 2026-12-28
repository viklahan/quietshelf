"""Scripts written ahead: the best writer or nobody, and only good ones are kept."""
import datetime
import json
import time

import pytest

from app import allowance, config
from app.providers.base import ProviderError
from app.services.scout import checks, nightly, writer
from app.services.scout import router as scout_router

BEST = "gemini-3.5-flash"
GOOD = {"script": "word " * 900, "problems": [], "writer": BEST}

BASICS = nightly.BASICS


@pytest.fixture
def night(monkeypatch, tmp_path):
    monkeypatch.setattr(nightly, "READY", tmp_path / "ready")
    monkeypatch.setattr(nightly, "BASICS", tmp_path / "none")
    monkeypatch.setattr(nightly, "BUSY_REST", 0)
    monkeypatch.setattr(allowance, "_out", {})
    monkeypatch.setattr(scout_router, "find_evidence", lambda f, p: {"evidence": [
        {"id": 1, "source": "bluesky", "text": "x" * 600, "url": None, "date": None, "likes": 0, "replies": 0}], "since": "2026-12-17"})
    monkeypatch.setattr(writer, "pick_angle", lambda f, e, a: writer.Angle(
        title=f"On {f}", contradiction=f"You wait, and yet {f}", moment="a set table", question="For whom?"))
    monkeypatch.setattr(writer, "draft", lambda *a: dict(GOOD))
    nightly._stop.clear()
    return monkeypatch


def feelings():
    return [r["feeling"] for r in nightly.ready()]


def test_empty_places_are_filled_then_the_oldest_rewritten(night):
    assert nightly.run(3, only_missing=True) == 3 and feelings() == ["trust", "loss", "faith"]
    assert nightly.run(7, only_missing=True) == 4 and len(feelings()) == 7
    assert nightly.run(7, only_missing=True) == 0
    old = nightly.READY / "joy.json"
    old.write_text(json.dumps({**json.loads(old.read_text()), "written_at": time.time() - 86400}))
    wrote = []
    night.setattr(nightly, "write_one", lambda f: wrote.append(f) or True)
    nightly.run(1, only_missing=False)
    assert wrote == ["joy"]


@pytest.mark.parametrize("poor", [{"writer": "backup"}, {"script": "word " * 700}, {"problems": ["a", "b"]}])
def test_a_poor_one_never_replaces_a_good_one(night, poor):
    nightly.write_one("hope")
    before = nightly.one("hope")
    night.setattr(writer, "draft", lambda *a: {**GOOD, **poor})
    assert nightly.write_one("hope") is False and nightly.one("hope") == before


def test_it_stops_when_the_days_calls_are_gone(night):
    tries = []

    def refused(*a):
        tries.append(1)
        allowance.gemini_refused(BEST, {"error": {"details": [{"violations": [{"quotaId": "PerDayPerModel", "quotaValue": "20"}]}]}})
        raise ProviderError("429")
    night.setattr(writer, "draft", refused)
    assert nightly.run(7, only_missing=True) == 0 and len(tries) == 1


def test_a_busy_moment_is_tried_again(night):
    replies = iter([ProviderError("503"), GOOD])

    def draft(*a):
        got = next(replies)
        if isinstance(got, Exception):
            raise got
        return dict(got)
    night.setattr(writer, "draft", draft)
    assert nightly.run(1, only_missing=True) == 1


def test_best_only_never_asks_a_weaker_writer(monkeypatch):
    asked = []

    class Fake:
        def __init__(self, model, hurry=False):
            self.model = model

    def generate(provider, *a):
        asked.append(provider.model)
        raise ProviderError("429 quota")
    monkeypatch.setattr(writer, "GeminiProvider", Fake)
    monkeypatch.setattr(writer, "_generate_with_deadline", generate)
    monkeypatch.setattr(writer, "_benched", {})
    monkeypatch.setattr(writer.registry, "get_provider", lambda: pytest.fail("asked the stand-in"))
    with writer.best_only(), pytest.raises(ProviderError):
        writer._generate("s", "u")
    assert asked == [config.scout_writer_models()[0]] and not writer._mood.best_only


@pytest.mark.parametrize("at,which", [("22:59", ""), ("23:00", "leftovers"), ("23:45", ""), ("00:05", ""), ("00:10", "missing"), ("01:00", ""), ("12:00", "")])
def test_when_it_runs_and_only_once(at, which):
    now = datetime.datetime.fromisoformat(f"2026-12-25T{at}:00")
    assert nightly.due(now, set()) == which
    assert nightly.due(now, {(which, now.date())}) == ""


def test_visitors_read_them_free_and_old_or_broken_ones_are_put_away(night, client):
    nightly.run(2, only_missing=True)
    got = client.get("/api/scout/ready").json()["scripts"]
    assert [g["feeling"] for g in got] == ["trust", "loss"] and "script" not in got[0]
    full = client.get("/api/scout/ready/Trust").json()
    assert full["script"].startswith("word") and full["research"]["since"] and full["angle"]["title"] == "On trust"
    (nightly.READY / "loss.json").write_text("{half")
    f = nightly.READY / "trust.json"
    f.write_text(json.dumps({**json.loads(f.read_text()), "written_at": time.time() - 11 * 86400}))
    assert client.get("/api/scout/ready").json() == {"scripts": []}
    for odd in ("trust", "loss", "envy", "..%2F..%2Fpyproject"):
        assert client.get(f"/api/scout/ready/{odd}").status_code == 404


@pytest.mark.parametrize("raw,n", [("", 0), ("4", 4), ("99", 7), ("-1", 0), ("lots", 0)])
def test_it_is_off_unless_asked_for(monkeypatch, raw, n):
    monkeypatch.setenv("SCOUT_NIGHTLY", raw)
    assert config.scout_nightly() == n


def test_each_script_is_told_what_the_others_are_about(night):
    told = []

    def pick(feeling, evidence, avoid):
        told.append(list(avoid))
        return writer.Angle(title=f"On {feeling}", contradiction="You wait, and yet you go", moment=f"the {feeling} coat", question="For whom?")
    night.setattr(writer, "pick_angle", pick)
    nightly.run(3, only_missing=True)
    assert told == [[], ["On trust: the trust coat"], ["On trust: the trust coat", "On loss: the loss coat"]]


def test_the_reference_scripts_are_locked(night, client):
    nightly.run(7, only_missing=True)
    assert nightly.one("trust")["angle"]["title"] == "On trust"  # one from before the lock
    night.setattr(nightly, "BASICS", BASICS)
    night.setattr(nightly, "write_one", lambda f: pytest.fail("wrote over a locked script"))
    assert nightly.run(7, only_missing=False) == 0 and nightly.run(7, only_missing=True) == 0
    assert feelings() == list(nightly.FEELINGS)
    got = client.get("/api/scout/ready/trust").json()
    assert got["written_at"] == 0 and got["research"] is None and got["writer"] == ""
    assert got["angle"]["title"] == "Waiting For Proof Before Letting Someone In"


@pytest.mark.parametrize("feeling", nightly.FEELINGS)
def test_every_reference_script_passes_the_checks_it_sets_the_bar_for(feeling):
    got = nightly._basic(feeling)
    others = [nightly._basic(f)["script"] for f in nightly.FEELINGS if f != feeling]
    assert checks.check(got["script"], [], [], feeling, got["angle"]["title"]) == []
    assert checks._shared_run(checks._tokens(got["script"]), others, 6) is None


def test_a_feeling_without_a_reference_is_still_written_at_night(night, tmp_path):
    (tmp_path / "some").mkdir()
    (tmp_path / "some" / "joy.txt").write_text((BASICS / "joy.txt").read_text(encoding="utf-8"), encoding="utf-8")
    night.setattr(nightly, "BASICS", tmp_path / "some")
    wrote = []
    night.setattr(nightly, "write_one", lambda f: wrote.append(f) or True)
    assert nightly.run(7, only_missing=False) == 6 and "joy" not in wrote
