"""A way in for every topic on the list, a few more each night, kept for good.

Google's free calls are gone at midnight Pacific whether or not they were used. So from ten at
night, when the morning's ideas and their retries have had theirs, what is left writes ways in
for topics that have none yet, then second and third ones. The morning's ideas are kept here too.

Same rules as the morning: the best writer only, and code refuses what it can, because nobody
reads them first. Off unless SCOUT_CONTACT and GEMINI_API_KEY are set.
"""
from __future__ import annotations

import datetime
import json
import logging
import os
import threading
import time
from pathlib import Path

import httpx

from app import allowance, config
from app.providers.base import ProviderError
from app.services.scout import topics, voices
from app.services.storymap import practice
from app.visits import _now as pacific_now

logger = logging.getLogger("quietshelf.library")

FILE = Path(__file__).resolve().parents[3] / "data" / "scout" / "library.json"
PICKED = Path(__file__).resolve().parents[3] / "data" / "scout" / "picked.json"
EVENING = 22  # Pacific, until midnight
NIGHTLY = 12  # real requests to Google a night, practice and retries included, out of about 20 a day
LOOKS = 20  # topics gathered a night: each costs one small paid call to sort
MAX_WAYS = 3  # a topic; the newest are kept
RETRY = 1200  # seconds, when Google is busy
POST_DAYS = 60  # an older post is no longer shown

_lock = threading.Lock()  # the nightly writer, the morning's ideas and clicks all save here
_stop = threading.Event()


def _read(file: Path) -> dict:
    """A missing or spoiled file is an empty one."""
    try:
        got = json.loads(file.read_text(encoding="utf-8"))
        return got if isinstance(got, dict) else {}
    except (OSError, ValueError):
        return {}


def _write(file: Path, what: dict) -> None:
    file.parent.mkdir(parents=True, exist_ok=True)
    part = file.with_suffix(".part")
    part.write_text(json.dumps(what, ensure_ascii=False), encoding="utf-8")
    os.replace(part, file)


def _topics(saved: dict) -> dict:
    got = saved.get("topics")
    return got if isinstance(got, dict) else {}


def keep(topic: dict, start: dict) -> None:
    """Add a way in, with the questions and posts it was written from."""
    with _lock:
        saved = _read(FILE)
        kept = saved["topics"] = _topics(saved)
        ways = [w for w in kept.get(topic["name"], {}).get("ways", []) if w["title"] != start["title"]]
        kept[topic["name"]] = {"ways": [start, *ways][:MAX_WAYS], "questions": topic["questions"], "posts": topic["posts"]}
        _write(FILE, saved)


def index() -> list[dict]:
    """Every topic that has something to show, the newest first."""
    kept = _topics(_read(FILE))
    have = [t for t in topics.load_list() if kept.get(t["name"], {}).get("ways")]
    have.sort(key=lambda t: -kept[t["name"]]["ways"][0].get("made_at", 0))
    return [{"name": t["name"], "phrases": t["phrases"]} for t in have]


def one(name: str) -> dict | None:
    got = _topics(_read(FILE)).get(name)
    if not got or not got.get("ways"):
        return None
    oldest = (datetime.date.today() - datetime.timedelta(days=POST_DAYS)).isoformat()
    return {"name": name, **got, "posts": [p for p in got["posts"] if (p.get("date") or "")[:10] >= oldest]}


def picked(name: str, where: str) -> None:
    """Somebody pressed Write about this. A total, and nothing about who."""
    if name not in {t["name"] for t in topics.load_list()}:
        return
    with _lock:
        saved = _read(PICKED)
        saved.setdefault("since", time.time())
        counts = saved.setdefault(where, {})
        counts[name] = counts.get(name, 0) + 1
        _write(PICKED, saved)


def picks() -> dict:
    saved = _read(PICKED)
    rows = lambda where: [{"name": n, "count": c} for n, c in sorted(saved.get(where, {}).items(), key=lambda r: -r[1])]  # noqa: E731
    return {"since": saved.get("since"), "week": rows("week"), "library": rows("library"), "ready": len(index())}


def _spend(day: str, calls: int = 0, looks: int = 0) -> dict:
    """Tonight's count, in the file so a restart can't start it again."""
    with _lock:
        saved = _read(FILE)
        night = saved.get("night") or {}
        if night.get("day") != day:
            night = {"day": day, "calls": 0, "looks": 0}
        night = {"day": day, "calls": night["calls"] + calls, "looks": night["looks"] + looks}
        if calls or looks:
            _write(FILE, {**saved, "night": night})
        return night


def _tried(name: str) -> None:
    with _lock:
        saved = _read(FILE)
        saved.setdefault("tried", {})[name] = time.time()
        _write(FILE, saved)


def _next() -> dict:
    """The topic with the fewest ways in, then the one looked at longest ago."""
    saved = _read(FILE)
    kept, tried = _topics(saved), saved.get("tried") or {}
    return min(topics.load_list(), key=lambda t: (len(kept.get(t["name"], {}).get("ways", [])), tried.get(t["name"], 0)))


def _open(now: datetime.datetime) -> bool:
    return now.hour >= EVENING


def write_some(client: httpx.Client, talk: list[dict]) -> bool:
    """Spend what is left tonight. False: Google is busy, try again in a while."""
    model = config.scout_writer_models()[0]
    day = pacific_now().date().isoformat()
    while not _stop.is_set() and _open(pacific_now()) and not allowance.used_up(model):
        night = _spend(day)
        if night["calls"] >= NIGHTLY or night["looks"] >= LOOKS:
            return True
        t = _next()
        _spend(day, looks=1)
        _tried(t["name"])  # first, so one that always fails goes to the back
        asked, said = topics.sort(t, topics.questions(client, t), topics.said_about(client, t, talk))
        if not asked and not said:
            continue
        topic = {"name": t["name"], "questions": asked, "posts": said}
        before = allowance.calls_made(model)
        ways = _topics(_read(FILE)).get(t["name"], {}).get("ways", [])
        try:
            start = topics.way_in(topic, [w["contradiction"] for w in ways])
        except ProviderError:
            logger.warning("%s has no way in yet: the best writer is unavailable", t["name"])
            return False
        finally:
            _spend(day, calls=max(1, allowance.calls_made(model) - before))
        if start:
            keep(topic, start)
            logger.info("library: %s: %s", t["name"], start["title"])
    return True


def practise(day: str) -> None:
    """The night's one practice opening, first, out of the same calls. It never stops the library."""
    if practice.tried(day):
        return
    model = config.scout_writer_models()[0]
    before = allowance.calls_made(model)
    try:
        practice.tonight(day)
    except Exception:  # noqa: BLE001
        logger.exception("practice failed")
    finally:
        _spend(day, calls=allowance.calls_made(model) - before)


def _loop() -> None:
    wait, talk, done = 60.0, None, ""
    while not _stop.wait(wait):
        wait = 60.0
        now = pacific_now()
        day = now.date().isoformat()
        if not _open(now):
            talk = None
            continue
        if done == day:
            continue
        night = _spend(day)
        if night["calls"] >= NIGHTLY or night["looks"] >= LOOKS or allowance.used_up(config.scout_writer_models()[0]):
            done = day
            continue
        practise(day)
        try:
            with httpx.Client(follow_redirects=True) as client:
                if talk is None:
                    talk = voices.forum(client)
                if write_some(client, talk):
                    done = day
                else:
                    wait = RETRY
        except Exception:  # noqa: BLE001 - tomorrow night must still come
            logger.exception("the library stopped early")
            wait = RETRY


def start() -> None:
    if not os.getenv("SCOUT_CONTACT", "").strip() or not config.gemini_api_key():
        return
    _stop.clear()
    threading.Thread(target=_loop, name="scout-library", daemon=True).start()


def stop() -> None:
    _stop.set()
