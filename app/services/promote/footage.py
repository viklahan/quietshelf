"""Stock clips for a Promote scene, from the Pexels video search API.

Pexels allows 200 requests/hour by default for the whole site, and one script
makes dozens of scenes, so results are fetched a page (15) at a time and cached
here; the UI deals them out three by three without coming back.
"""
from __future__ import annotations

import logging
import threading
import time
from collections import OrderedDict
from urllib.parse import urlsplit

import httpx

from app import allowance, config
from app.ratelimit import RateLimiter

logger = logging.getLogger("quietshelf.footage")

SEARCH_URL = "https://api.pexels.com/v1/videos/search"
PAGE_SIZE = 15
MAX_TERM_CHARS = 100  # same bound as the /promote/footage request model
ORIENTATIONS = ("landscape", "portrait", "square")
THUMB_QUERY = "auto=compress&cs=tinysrgb&fit=crop&w=400&h=225"
CACHE_TTL_SECONDS = 6 * 3600.0
CACHE_MAX = 512
_TIMEOUT = 8.0
# Whole-site ceiling on real Pexels calls, kept under their 200/hour default.
_site_limiter = RateLimiter(limit=180)

_cache: OrderedDict[tuple[str, str, int, int], tuple[float, dict]] = OrderedDict()
_cache_lock = threading.Lock()


class FootageUnavailable(Exception):
    """Clips could not be fetched; the message is safe to show a writer."""


def _pexels_url(value: object) -> str | None:
    """The value if it is an https pexels.com URL, else None."""
    if not isinstance(value, str):
        return None
    try:
        parts = urlsplit(value)
        host = (parts.hostname or "").lower()
    except ValueError:
        return None
    ok = parts.scheme == "https" and (host == "pexels.com" or host.endswith(".pexels.com"))
    return value if ok else None


def _title(url: str) -> str:
    """'.../video/rainy-nights-4458918/' -> 'rainy nights' (Pexels sends no title)."""
    slug = urlsplit(url).path.rstrip("/").rsplit("/", 1)[-1]
    return " ".join(w for w in slug.split("-") if w and not w.isdigit())


def _rendition(files: object, short_side: int) -> str | None:
    """Smallest mp4 at least short_side pixels on its short side, else the largest."""
    usable = []
    for f in files if isinstance(files, list) else []:
        link = _pexels_url(f.get("link"))
        side = min(f.get("width") or 0, f.get("height") or 0)
        if link and side and f.get("file_type") == "video/mp4":
            usable.append((side, f.get("size") or 0, link))
    if not usable:
        return None
    big_enough = [u for u in usable if u[0] >= short_side]
    return min(big_enough)[2] if big_enough else max(usable)[2]


def _clip(raw: dict) -> dict | None:
    url = _pexels_url(raw.get("url"))
    image = _pexels_url(raw.get("image"))
    video = _rendition(raw.get("video_files"), 720)
    if not url or not image or not video or raw.get("id") is None:
        return None
    user = raw.get("user") or {}
    return {
        "id": raw["id"],
        "url": url,
        "thumb_url": f"{image.split('?')[0]}?{THUMB_QUERY}",
        "video_url": video,
        "preview_url": _rendition(raw.get("video_files"), 360),
        "title": _title(url),
        "duration": raw.get("duration") or 0,
        "photographer": user.get("name") or "Unknown",
    }


def budget_left() -> int:
    """Real Pexels calls the site may still make this hour."""
    return _site_limiter.remaining("pexels")


def _client() -> httpx.Client:
    return httpx.Client(timeout=_TIMEOUT)


def search_clips(term: str, orientation: str = "", page: int = 1, max_seconds: int = 0) -> dict:
    """{"clips": [...], "has_more": bool}. Raises FootageUnavailable; an empty
    clips list means Pexels answered and genuinely had nothing. max_seconds 0
    means any length."""
    term = " ".join(term.split())[:MAX_TERM_CHARS].strip()
    key = (term.lower(), orientation, page, max_seconds)
    with _cache_lock:
        hit = _cache.get(key)
        if hit and time.monotonic() - hit[0] < CACHE_TTL_SECONDS:
            _cache.move_to_end(key)
            return hit[1]

    api_key = config.pexels_api_key()
    if not api_key:
        raise FootageUnavailable("Clip previews aren't set up on this server.")
    if not _site_limiter.allow("pexels"):
        logger.warning("footage_site_limit")
        raise FootageUnavailable("Clip search is busy right now. Try again in a little while.")
    params: dict[str, str | int] = {"query": term, "per_page": PAGE_SIZE, "page": page}
    if orientation:
        params["orientation"] = orientation
    if max_seconds:
        # Search honours this (checked 2026-12-23) though Pexels documents it only
        # for "popular", so the answer is filtered below as well.
        params["max_duration"] = max_seconds
    try:
        with _client() as client:
            resp = client.get(SEARCH_URL, params=params, headers={"Authorization": api_key})
        if resp.status_code == 429:
            logger.warning("footage_rate_limited")
            raise FootageUnavailable("Pexels needs a breather. Try again in a little while.")
        resp.raise_for_status()
        allowance.pexels_answered(getattr(resp, "headers", {}))
        data = resp.json()
        result = {
            "clips": [c for c in map(_clip, data.get("videos") or [])
                      if c and (not max_seconds or 0 < c["duration"] <= max_seconds)],
            # Presence only: the URL Pexels puts here is malformed (/v1/v1/...).
            "has_more": bool(data.get("next_page")),
        }
    except (httpx.HTTPError, ValueError, AttributeError, TypeError) as exc:
        logger.warning("footage_failed error=%s", type(exc).__name__)
        raise FootageUnavailable("Couldn't reach Pexels just now.") from exc

    with _cache_lock:
        _cache[key] = (time.monotonic(), result)
        _cache.move_to_end(key)
        while len(_cache) > CACHE_MAX:
            _cache.popitem(last=False)
    return result
