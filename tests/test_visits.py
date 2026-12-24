"""Visits: off by default, no addresses kept, readable by the owner only."""
import datetime
import sqlite3

import pytest

from app import deps, visits
from app.ratelimit import RateLimiter

CODE = "a-long-owner-code"
CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0"
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Mobile/15E148"


@pytest.fixture
def site(client, monkeypatch, tmp_path):
    monkeypatch.setenv("OWNER_CODE", CODE)
    monkeypatch.setattr(visits, "DB_FILE", tmp_path / "visits.db")
    monkeypatch.setattr(visits, "GEO_FILE", tmp_path / "none.mmdb")
    monkeypatch.setattr(deps, "_owner_limiter", RateLimiter(limit=3))
    monkeypatch.setattr(deps, "_visit_limiter", RateLimiter(limit=50))
    return client


def go(client, tab="home", ip="203.0.113.7", agent=CHROME, owner=None, **body):
    headers = {"x-forwarded-for": ip, "user-agent": agent, **({"x-owner-code": owner} if owner else {})}
    r = client.post("/api/visit", json={"tab": tab, **body}, headers=headers)
    assert r.status_code == 204, r.text


def seen(client):
    r = client.get("/api/visits", headers={"x-owner-code": CODE})
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    return r.json()


def test_one_person_on_three_tabs_is_one_visitor(site):
    go(site, "home", source="www.Reddit.com")
    go(site, "scout")
    go(site, "scout", still_here=True)
    go(site, "home", ip="203.0.113.8", agent=IPHONE)
    s = seen(site)
    assert s["now"] == 2 and s["days"][-1]["count"] == 2 and len(s["days"]) == 30
    assert {t["name"]: t["count"] for t in s["tabs"]} == {"home": 2, "scout": 1}
    assert s["sources"] == [{"name": "reddit.com", "count": 1}]
    assert [(v["device"], v["tabs"]) for v in s["recent"]] == [
        ("Phone, iPhone", ["home"]), ("Computer, Windows", ["home", "scout"])]


def test_no_address_is_ever_written_down(site, caplog):
    go(site, ip="203.0.113.77")
    assert b"203.0.113.77" not in visits.DB_FILE.read_bytes() and "203.0.113.77" not in caplog.text


def test_the_owner_and_bots_are_not_counted(site):
    go(site, owner=CODE)
    go(site, agent="Mozilla/5.0 (compatible; Googlebot/2.1)")
    go(site, agent="curl/8.0")
    assert seen(site)["recent"] == []


def test_nothing_is_counted_or_shown_without_a_code(site, monkeypatch):
    for code in ("", "short"):
        monkeypatch.setenv("OWNER_CODE", code)
        go(site)
        assert site.get("/api/visits", headers={"x-owner-code": code}).status_code == 404
        assert site.get("/api/health").json()["counts_visits"] is False
    assert not visits.DB_FILE.exists()


def test_guessing_the_code_is_cut_off_but_the_owner_may_refresh_all_day(site):
    assert all(seen(site) for _ in range(8))
    codes = [site.get("/api/visits", headers={"x-owner-code": "wrong"}).status_code for _ in range(4)]
    assert codes == [403, 403, 403, 429]


@pytest.mark.parametrize("body", [{"tab": "elsewhere"}, {}, {"tab": "home", "source": "x" * 301}])
def test_made_up_visits_are_refused(site, body):
    assert site.post("/api/visit", json=body).status_code == 422


def test_a_source_that_is_not_a_plain_host_is_dropped(site):
    go(site, source="<script>alert(1)</script>")
    assert seen(site)["sources"] == []


def test_yesterdays_key_goes_and_old_visits_expire(site, monkeypatch):
    real = visits._now
    monkeypatch.setattr(visits, "_now", lambda: real() - datetime.timedelta(days=visits.KEEP_DAYS))
    go(site)
    monkeypatch.setattr(visits, "_now", lambda: real() - datetime.timedelta(days=1))
    go(site)
    monkeypatch.setattr(visits, "_now", real)
    go(site)
    with sqlite3.connect(visits.DB_FILE) as db:
        assert db.execute("SELECT COUNT(*) FROM salt").fetchone() == (1,)
        assert db.execute("SELECT COUNT(DISTINCT id), COUNT(*) FROM visitor").fetchone() == (2, 2)


def test_a_broken_place_lookup_or_database_never_reaches_the_visitor(site, monkeypatch, tmp_path):
    visits.GEO_FILE.write_bytes(b"not a database")
    go(site)
    assert seen(site)["recent"][0]["country"] == ""
    monkeypatch.setattr(visits, "DB_FILE", tmp_path)  # a folder can't be opened
    go(site)


@pytest.mark.skipif(not (visits.DATA / "geo" / "city.mmdb").is_file(), reason="location file is local only")
def test_places_come_from_the_local_file(site, monkeypatch):
    monkeypatch.setattr(visits, "GEO_FILE", visits.DATA / "geo" / "city.mmdb")
    go(site, ip="8.8.8.8")
    go(site, ip="192.168.1.4")
    s = seen(site)
    assert s["knows_places"] and sorted(c["name"] for c in s["countries"]) == ["", "United States"]
    assert "California" in [v["region"] for v in s["recent"]]


def test_feedback_is_read_by_the_owner_only_newest_first(site, monkeypatch, tmp_path):
    from app import main
    monkeypatch.setattr(main, "FEEDBACK_FILE", tmp_path / "feedback.jsonl")
    ask = {"x-owner-code": CODE}
    assert site.get("/api/feedback", headers=ask).json() == {"feedback": []}
    site.post("/api/feedback", json={"message": "first"})
    with main.FEEDBACK_FILE.open("a", encoding="utf-8") as f:
        f.write("half a li\n")
    site.post("/api/feedback", json={"message": "second"})
    assert [f["message"] for f in site.get("/api/feedback", headers=ask).json()["feedback"]] == ["second", "first"]
    assert site.get("/api/feedback").status_code == 403


def test_the_page_asks_no_one_else_for_fonts():
    from pathlib import Path
    web = Path(__file__).resolve().parents[1] / "web"
    for f in (web / "index.html", web / "src" / "styles" / "index.css"):
        assert "fonts.googleapis" not in f.read_text(encoding="utf-8") and "gstatic" not in f.read_text(encoding="utf-8")


def test_messages_sent_at_the_same_moment_are_all_kept(client, monkeypatch, tmp_path):
    from concurrent.futures import ThreadPoolExecutor

    from app import main
    monkeypatch.setattr(main, "FEEDBACK_FILE", tmp_path / "feedback.jsonl")
    with ThreadPoolExecutor(16) as pool:
        list(pool.map(lambda i: main.submit_feedback(main.FeedbackIn(message=f"m{i}"), None), range(300)))
    assert len(main.FEEDBACK_FILE.read_text(encoding="utf-8").splitlines()) == 300
