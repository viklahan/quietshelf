"""How many calls the site has left, as each service last told us.

Nothing here makes a call. Groq and Pexels state what is left in the headers of
every answer, so those are kept as they pass (checked against both 2026-12-24).
Gemini states nothing: for it we know our own count, and that a day's quota is
gone once it says so. Anything unknown is None, never a guess.

Every change is saved to data/allowance.json and read back at startup, so a deploy
doesn't forget it. The file holds counts and model names only.
"""
from __future__ import annotations

import datetime
import json
import logging
import os
import threading
import time
from pathlib import Path

from app import config

logger = logging.getLogger("quietshelf.allowance")

FILE = Path(__file__).resolve().parent.parent / "data" / "allowance.json"
_DAY = 86400.0
_lock = threading.Lock()
_started = time.time()
_told: dict[tuple[str, str], dict] = {}  # (service, model) -> {limit, left, at, resets_at}
_calls: dict[str, int] = {}  # Gemini model -> calls since _started
_out: dict[str, dict] = {}  # Gemini model -> {until, limit}


def _int(value: object) -> int | None:
    try:
        return max(0, int(str(value)))
    except ValueError:
        return None


def _save() -> None:
    """Call with _lock held. A failed save must never break the call being counted."""
    try:
        FILE.parent.mkdir(parents=True, exist_ok=True)
        part = FILE.with_suffix(".part")
        part.write_text(json.dumps({
            "since": _started,
            "told": [{"service": s, "model": m, **row} for (s, m), row in _told.items()],
            "calls": _calls,
            "out": _out,
        }), encoding="utf-8")
        os.replace(part, FILE)  # whole or not at all
    except Exception as exc:  # noqa: BLE001
        logger.warning("saving the quota numbers failed: %s", type(exc).__name__)


def load() -> None:
    """At startup: bring back what was known. A missing or spoiled file means unknown."""
    global _started
    try:
        saved = json.loads(FILE.read_text(encoding="utf-8"))
        told = {(str(r["service"]), str(r["model"])): {
            "limit": int(r["limit"]), "left": int(r["left"]), "at": float(r["at"]),
            "resets_at": _int(r["resets_at"])} for r in saved["told"]}
        calls = {str(m): int(n) for m, n in saved["calls"].items()}
        out = {str(m): {"until": float(o["until"]), "limit": _int(o["limit"])} for m, o in saved["out"].items()}
        since = float(saved["since"])
    except FileNotFoundError:
        return
    except Exception as exc:  # noqa: BLE001
        logger.warning("the saved quota numbers could not be read: %s", type(exc).__name__)
        return
    with _lock:
        _told.update(told)
        _calls.update(calls)
        _out.update(out)
        _started = since


def _keep(service: str, model: str, limit: object, left: object, resets_at: object = None) -> None:
    limit_n, left_n = _int(limit), _int(left)
    if not limit_n or left_n is None:
        return
    with _lock:
        _told[(service, model)] = {"limit": limit_n, "left": min(left_n, limit_n),
                                   "at": time.time(), "resets_at": _int(resets_at)}
        _save()


def groq_answered(response) -> None:
    """httpx response hook. Groq's x-ratelimit-*-requests are per model, per day."""
    try:
        model = str(json.loads(response.request.content).get("model", ""))
    except Exception:  # noqa: BLE001 - a meter must never break the call it watches
        return
    h = response.headers
    _keep("groq", model, h.get("x-ratelimit-limit-requests"), h.get("x-ratelimit-remaining-requests"))


def pexels_answered(headers) -> None:
    """Pexels' X-Ratelimit-* cover the month and are sent with successful answers."""
    _keep("pexels", "", headers.get("x-ratelimit-limit"), headers.get("x-ratelimit-remaining"),
          headers.get("x-ratelimit-reset"))


def _next_pacific_midnight(now: float) -> float:
    """When Google's daily quotas start again."""
    try:
        from zoneinfo import ZoneInfo
        zone: datetime.tzinfo = ZoneInfo("America/Los_Angeles")
    except Exception:  # noqa: BLE001 - no time zone data on this machine
        zone = datetime.timezone(datetime.timedelta(hours=-8))
    local = datetime.datetime.fromtimestamp(now, zone)
    day = local.date() + datetime.timedelta(days=1)
    return datetime.datetime.combine(day, datetime.time(), zone).timestamp()


def gemini_called(model: str) -> None:
    with _lock:
        _calls[model] = _calls.get(model, 0) + 1
        _save()


def gemini_answered(model: str) -> None:
    with _lock:
        if _out.pop(model, None):
            _save()


def gemini_refused(model: str, details: object) -> None:
    """A 429. Only one that names a per-day quota means the day is used up."""
    error = details.get("error") if isinstance(details, dict) else None
    parts = error.get("details") if isinstance(error, dict) else None
    for part in parts if isinstance(parts, list) else []:
        violations = part.get("violations") if isinstance(part, dict) else None
        for v in violations if isinstance(violations, list) else []:
            if isinstance(v, dict) and "PerDay" in str(v.get("quotaId", "")):
                with _lock:
                    _out[model] = {"until": _next_pacific_midnight(time.time()),
                                   "limit": _int(v.get("quotaValue"))}
                    _save()
                return


def calls_made(model: str) -> int:
    with _lock:
        return _calls.get(model, 0)


def used_up(model: str) -> bool:
    """Has Google said this Gemini model's day is spent? Says nothing until it has."""
    with _lock:
        out = _out.get(model)
    return bool(out and time.time() < out["until"])


def _row(key: str, name: str, used_for: str, period: str) -> dict:
    return {"id": key, "name": name, "used_for": used_for, "period": period, "limit": None,
            "left": None, "as_of": None, "calls": None, "resets_at": None}


def _told_row(row: dict, told: dict | None, now: float) -> dict:
    if not told:
        return row
    if told["resets_at"]:
        fresh = now < told["resets_at"]
    else:
        fresh = now - told["at"] < _DAY
    if fresh:
        row.update(limit=told["limit"], left=told["left"], as_of=told["at"], resets_at=told["resets_at"])
    return row


def snapshot() -> dict:
    now = time.time()
    active = config.provider_name()
    order = config.waterfall_order() if active == "waterfall" else [active]
    writing = "Blurb, Promote and Story Map"
    rows = []
    with _lock:
        if "groq" in order and config.groq_api_key():
            model = config.model_name("groq")
            rows.append(_told_row(_row("groq", "Groq", writing, "day"), _told.get(("groq", model)), now))
        if config.gemini_api_key():
            uses: dict[str, str] = {}
            ideas = bool(os.getenv("SCOUT_CONTACT", "").strip())  # the topics' ways in (scout/topics.py)
            for i, model in enumerate(config.scout_writer_models()):
                uses[model] = ("Scout’s morning ideas" if ideas else "Scout’s scripts") if i == 0 else "Scout, as a backup"
            if "gemini" in order:
                model = config.model_name("gemini")
                uses[model] = f"{uses[model]}; {writing}" if model in uses else writing
            for model, used_for in uses.items():
                row = _row(f"gemini:{model}", "Gemini", used_for, "day")
                row["calls"] = _calls.get(model, 0)
                out = _out.get(model)
                if out and now < out["until"]:
                    row.update(left=0, limit=out["limit"], resets_at=out["until"])
                rows.append(row)
        if config.pexels_api_key():
            rows.append(_told_row(_row("pexels", "Pexels", "Video clips", "month"),
                                  _told.get(("pexels", "")), now))
    return {"since": _started, "services": rows}
