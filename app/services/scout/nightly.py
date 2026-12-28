"""Scripts written while nobody is here, by the best writer only.

The best writer's free calls run out each day and don't carry over, so at 11pm Pacific
the day's leftovers rewrite the oldest scripts. Just after midnight, with a fresh day's
calls, any feeling that has no script gets one. A visitor who picks that feeling can
open it at once. Off unless SCOUT_NIGHTLY says how many to write at a time.

The page's seven feelings have a reference script each (basics/), locked by the owner on
2026-12-28: always the one offered, and the night never writes over it. A visitor opens a
copy. Take a feeling's file out of basics/ and the night fills its place again.

Fill the empty places now:  python -m app.services.scout.nightly
"""
from __future__ import annotations

import json
import logging
import os
import threading
import time
from pathlib import Path

from app import allowance, config
from app.providers.base import ProviderError
from app.providers.json_engine import JSONParseError
from app.services.scout import research, writer
from app.visits import _now as pacific_now

logger = logging.getLogger("quietshelf.nightly")

READY = Path(__file__).resolve().parents[3] / "data" / "scout" / "ready"
BASICS = Path(__file__).parent / "basics"  # title, the line it turns on, a gap, the script
FEELINGS = ("trust", "loss", "faith", "hope", "sadness", "joy", "anger")  # the page's own seven
KEEP_SECONDS = 10 * 86400  # it leans on "this week", so an old one is not offered
BUSY_REST = writer.BUSY_REST_SECONDS + 20
_stop = threading.Event()


def _load(feeling: str) -> dict | None:
    try:
        got = json.loads((READY / f"{feeling}.json").read_text(encoding="utf-8"))
        return got if time.time() - got["written_at"] < KEEP_SECONDS and got["script"] else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def _basic(feeling: str) -> dict | None:
    """A locked reference script. No reading behind it and no date, and it doesn't pretend to either."""
    try:
        head, script = (BASICS / f"{feeling}.txt").read_text(encoding="utf-8").split("\n\n", 1)
        title, line = head.split("\n")
    except (OSError, ValueError):
        return None
    angle = {"title": title, "contradiction": line, "moment": "", "question": "", "why": "", "evidence_ids": [], "others": []}
    return {"script": script.strip(), "problems": [], "writer": "", "angle": angle, "research": None,
            "feeling": feeling, "written_at": 0}


def _offered(feeling: str) -> dict | None:
    return _basic(feeling) or _load(feeling)


def ready() -> list[dict]:
    return [{"feeling": f, "title": got["angle"]["title"], "contradiction": got["angle"]["contradiction"],
             "written_at": got["written_at"]} for f in FEELINGS if (got := _offered(f))]


def one(feeling: str) -> dict | None:
    return _offered(feeling) if feeling in FEELINGS else None


def _used(old: dict | None) -> list[str]:
    """What the scripts on the shelf are about, so the seven don't turn into one."""
    shelf = [got["angle"] for f in FEELINGS if (got := _load(f))]
    return ([old["angle"]["contradiction"]] if old else []) + [f"{a['title']}: {a['moment']}"[:300] for a in shelf]


def _good(made: dict) -> bool:
    return (made["writer"] == config.scout_writer_models()[0] and not writer._off_length(made["script"])
            and len(made["problems"]) <= 1)


def write_one(feeling: str) -> bool:
    """Research, write and keep one script. False when it wasn't good enough to keep."""
    from app.services.scout.router import find_evidence  # the router offers what we write

    def quiet(_: str) -> None: ...
    old = _load(feeling)
    found = find_evidence(feeling, quiet)
    evidence = [{"id": e["id"], "source": e["source"], "text": e["text"][:500]} for e in found["evidence"]]
    with writer.best_only():
        angle = writer.pick_angle(feeling, evidence, _used(old)).model_dump()
        made = writer.draft(feeling, angle, evidence, quiet)
    if not _good(made):
        logger.warning("%s: not kept, %s", feeling, made["problems"])
        return False
    READY.mkdir(parents=True, exist_ok=True)
    fresh = READY / f"{feeling}.new"
    fresh.write_text(json.dumps({**made, "angle": angle, "research": found, "feeling": feeling,
                                 "written_at": time.time()}), encoding="utf-8")
    os.replace(fresh, READY / f"{feeling}.json")
    logger.info("%s: kept \u201c%s\u201d", feeling, angle["title"])
    return True


def run(how_many: int, only_missing: bool) -> int:
    """Write up to `how_many`, oldest first. Stops when the best writer's day is used up."""
    have = {f: got["written_at"] for f in FEELINGS if (got := _load(f))}
    queue = [f for f in sorted(FEELINGS, key=lambda f: have.get(f, 0))
             if not _basic(f) and not (only_missing and f in have)]
    best, kept = config.scout_writer_models()[0], 0
    for feeling in queue[:how_many]:
        for attempt in (1, 2):
            if _stop.is_set() or allowance.used_up(best):
                logger.info("stopped with %d kept: %s", kept, "shutting down" if _stop.is_set() else "no calls left today")
                return kept
            try:
                kept += write_one(feeling)
                break
            except (ProviderError, JSONParseError, research.ResearchError) as exc:
                logger.warning("%s, attempt %d: %.200s", feeling, attempt, exc)
                if attempt == 1 and not allowance.used_up(best):
                    _stop.wait(BUSY_REST)  # Google was busy: past the writer's own rest
    logger.info("done, %d kept", kept)
    return kept


def due(now, done: set) -> str:
    """Which run belongs to this minute and hasn't happened yet, else ''."""
    which = "leftovers" if now.hour == 23 and now.minute < 40 else "missing" if now.hour == 0 and now.minute >= 10 else ""
    return which if which and (which, now.date()) not in done else ""


def _loop() -> None:
    done: set = set()
    while not _stop.wait(60):
        now = pacific_now()
        if which := due(now, done):
            done = {(which, now.date())} | {d for d in done if (now.date() - d[1]).days < 2}
            try:
                run(config.scout_nightly(), only_missing=which == "missing")
            except Exception:  # noqa: BLE001 - tomorrow night must still happen
                logger.exception("the night's writing failed")


def start() -> None:
    if config.scout_nightly() and config.gemini_api_key():
        _stop.clear()
        threading.Thread(target=_loop, name="scout-nightly", daemon=True).start()
        logger.info("up to %d scripts a night", config.scout_nightly())


def stop() -> None:
    _stop.set()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    run(len(FEELINGS), only_missing=True)
    print("Ready:", ", ".join(f"{r['feeling']} ({r['title']})" for r in ready()) or "nothing yet")
