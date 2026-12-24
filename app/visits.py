"""Who has been here, without keeping who they are.

Off unless OWNER_CODE is set. A visitor is a scrambled ID made from their address
with a key that is replaced every day and then deleted, so yesterday's visitor
can't be linked to today's. Their address is used once, on this server, to look up
a rough place in a local file (tools/geo_update.py), and is never stored or logged.
"""
from __future__ import annotations

import datetime
import hashlib
import hmac
import logging
import re
import secrets
import sqlite3
import threading
from contextlib import closing
from pathlib import Path
from urllib.parse import unquote

from app import config

logger = logging.getLogger("quietshelf.visits")

DATA = Path(__file__).resolve().parent.parent / "data"
DB_FILE = DATA / "visits.db"
GEO_FILE = DATA / "geo" / "city.mmdb"
KEEP_DAYS = 90
NOW_SECONDS = 300  # the page checks in every two minutes while it is on screen
_BOT = re.compile(r"bot\b|crawl|spider|slurp|preview|headless|monitor|curl|python|wget|http-client", re.I)
_HOST = re.compile(r"^[a-z0-9.-]{1,100}$")

_lock = threading.Lock()
_reader: tuple[float, object] | None = None  # (file time, open reader)


def _now() -> datetime.datetime:
    try:
        from zoneinfo import ZoneInfo
        zone: datetime.tzinfo = ZoneInfo("America/Los_Angeles")
    except Exception:  # noqa: BLE001 - no time zone data on this machine
        zone = datetime.timezone(datetime.timedelta(hours=-8))
    return datetime.datetime.now(zone)


def _connect() -> sqlite3.Connection:
    DB_FILE.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB_FILE, timeout=5)
    db.execute("CREATE TABLE IF NOT EXISTS salt (day TEXT PRIMARY KEY, value TEXT)")
    db.execute("CREATE TABLE IF NOT EXISTS visitor (day TEXT, id TEXT, first REAL, last REAL, country TEXT,"
               " region TEXT, city TEXT, device TEXT, source TEXT, PRIMARY KEY (day, id))")
    db.execute("CREATE TABLE IF NOT EXISTS opened (day TEXT, id TEXT, tab TEXT, times INTEGER,"
               " PRIMARY KEY (day, id, tab))")
    return db


def place(ip: str) -> tuple[str, str, str]:
    """(country, region, city) in English; blanks wherever the file doesn't say."""
    global _reader
    try:
        import maxminddb
        changed = GEO_FILE.stat().st_mtime
        with _lock:
            if _reader is None or _reader[0] != changed:
                _reader = (changed, maxminddb.open_database(str(GEO_FILE)))
        found = _reader[1].get(ip) or {}
    except Exception as exc:  # noqa: BLE001 - no file, a bad file or a bad address: place unknown
        if not isinstance(exc, FileNotFoundError):
            logger.warning("place lookup failed: %s", type(exc).__name__)  # never the address
        return "", "", ""

    def name(part: dict | None) -> str:
        return str(((part or {}).get("names") or {}).get("en") or "")[:80]
    return name(found.get("country")), name((found.get("subdivisions") or [None])[0]), name(found.get("city"))


def device(agent: str) -> str:
    kind = ("Tablet" if re.search(r"iPad|Tablet", agent) or ("Android" in agent and "Mobile" not in agent)
            else "Phone" if re.search(r"Mobi|iPhone|Android", agent) else "Computer")
    system = next((name for mark, name in (("iPhone", "iPhone"), ("iPad", "iPad"), ("Android", "Android"),
                                           ("Windows", "Windows"), ("Mac OS", "Mac"), ("CrOS", "Chromebook"),
                                           ("Linux", "Linux")) if mark in agent), "")
    return f"{kind}, {system}" if system else kind


def record(ip: str, agent: str, tab: str, source: str, still_here: bool = False) -> None:
    """Count a tab being opened, or (still_here) only that the page is still on screen."""
    if not agent or _BOT.search(agent):
        return
    now = _now()
    day, at = now.date().isoformat(), now.timestamp()
    with closing(_connect()) as db, db:
        db.execute("INSERT OR IGNORE INTO salt VALUES (?, ?)", (day, secrets.token_hex(32)))
        if db.execute("DELETE FROM salt WHERE day < ?", (day,)).rowcount:
            old = (now.date() - datetime.timedelta(days=KEEP_DAYS)).isoformat()
            db.execute("DELETE FROM visitor WHERE day <= ?", (old,))
            db.execute("DELETE FROM opened WHERE day <= ?", (old,))
        salt = db.execute("SELECT value FROM salt WHERE day = ?", (day,)).fetchone()[0]
        who = hmac.new(salt.encode(), f"{ip}|{agent}".encode(), hashlib.sha256).hexdigest()[:16]
        if not db.execute("UPDATE visitor SET last = ? WHERE day = ? AND id = ?", (at, day, who)).rowcount:
            host = source.strip().lower().removeprefix("www.")
            db.execute("INSERT OR IGNORE INTO visitor VALUES (?,?,?,?,?,?,?,?,?)",
                       (day, who, at, at, *place(ip), device(agent), host if _HOST.match(host) else ""))
            still_here = False  # first seen today through a check-in (midnight): count the tab
        if not still_here:
            db.execute("INSERT INTO opened VALUES (?,?,?,1) ON CONFLICT DO UPDATE SET times = times + 1",
                       (day, who, tab))


def summary(days: int = 30) -> dict:
    now = _now()
    first = (now.date() - datetime.timedelta(days=days - 1)).isoformat()
    with closing(_connect()) as db:
        per_day = dict(db.execute("SELECT day, COUNT(*) FROM visitor WHERE day >= ? GROUP BY day", (first,)))

        def top(sql: str) -> list[dict]:
            return [{"name": n, "count": c} for n, c in db.execute(sql, (first,))]
        recent = [
            {"first": f, "last": la, "country": co, "region": r, "city": ci, "device": d, "source": s,
             "tabs": [t for (t,) in db.execute(
                 "SELECT tab FROM opened WHERE day = ? AND id = ? ORDER BY rowid", (day, who))]}
            for day, who, f, la, co, r, ci, d, s in db.execute(
                "SELECT day, id, first, last, country, region, city, device, source FROM visitor"
                " WHERE day >= ? ORDER BY last DESC LIMIT 50", (first,))]
        return {
            "now": db.execute("SELECT COUNT(DISTINCT id) FROM visitor WHERE last >= ?",
                              (now.timestamp() - NOW_SECONDS,)).fetchone()[0],
            "days": [{"day": d, "count": per_day.get(d, 0)} for d in (
                (now.date() - datetime.timedelta(days=i)).isoformat() for i in range(days - 1, -1, -1))],
            "countries": top("SELECT country, COUNT(*) c FROM visitor WHERE day >= ? GROUP BY country ORDER BY c DESC LIMIT 12"),
            "tabs": top("SELECT tab, COUNT(*) c FROM opened WHERE day >= ? GROUP BY tab ORDER BY c DESC"),
            "sources": top("SELECT source, COUNT(*) c FROM visitor WHERE day >= ? AND source != '' GROUP BY source ORDER BY c DESC LIMIT 12"),
            "recent": recent,
            "knows_places": GEO_FILE.is_file(),
            "keep_days": KEEP_DAYS,
        }


def is_owner(code: str | None) -> bool:
    mine = config.owner_code()
    return bool(mine and code and hmac.compare_digest(unquote(code).encode(), mine.encode()))
