"""What people are writing and reading about a feeling this week.

Every source is labelled for what it can honestly show:
  bluesky       public posts, dated, inside the last seven days
  autocomplete  what people type into search bars - NO dates, NO volumes
  wikipedia     how many people read the article, this week against last

Counting is done here, in code. Nothing in this module asks an AI anything."""
from __future__ import annotations

import logging
import os
import re
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

import httpx

from app.services.scout import suggest
from app.services.scout.feelings import article_for

logger = logging.getLogger("quietshelf.scout")

UA = {"User-Agent": suggest.USER_AGENT}
BLUESKY_URL = "https://api.bsky.app/xrpc/app.bsky.feed.searchPosts"
PAGEVIEWS_URL = ("https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/"
                 "en.wikipedia/all-access/user/{article}/daily/{start}/{end}")
SUGGEST_ENGINES = ("google", "youtube", "bing")
WINDOW_DAYS = 7
MAX_PHRASES = 5
MAX_POSTS = 60
MAX_SUGGESTIONS = 60
MIN_POST_CHARS = 40
MAX_POST_CHARS = 400
CACHE_TTL = 6 * 3600
CACHE_MAX = 200
WORKERS = 6

_cache: dict[tuple, tuple[float, dict]] = {}


class ResearchError(Exception):
    """No source returned anything usable."""


def _now() -> datetime:
    return datetime.now(timezone.utc)


def fetch_posts(client: httpx.Client, phrase: str, since: datetime) -> list[dict]:
    r = client.get(BLUESKY_URL, headers=UA, timeout=12, params={
        "q": f'"{phrase}"', "sort": "top", "limit": 25, "lang": "en",
        "since": since.strftime("%Y-%m-%dT%H:%M:%SZ")})
    r.raise_for_status()
    out = []
    for p in r.json().get("posts") or []:
        record = p.get("record") or {}
        text = re.sub(r"\s+", " ", record.get("text") or "").strip()
        try:
            created = datetime.fromisoformat((record.get("createdAt") or "").replace("Z", "+00:00"))
            if created.tzinfo is None:
                created = created.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
        # The service's own window is a request, not a promise: check it.
        if created < since or len(text) < MIN_POST_CHARS or p.get("labels"):
            continue
        did = (p.get("author") or {}).get("did") or ""
        rkey = (p.get("uri") or "").rsplit("/", 1)[-1]
        out.append({
            "source": "bluesky", "text": text[:MAX_POST_CHARS],
            "url": f"https://bsky.app/profile/{did}/post/{rkey}",
            "date": created.date().isoformat(),
            "likes": int(p.get("likeCount") or 0), "replies": int(p.get("replyCount") or 0),
        })
    return out


def fetch_trend(client: httpx.Client, feeling: str) -> dict | None:
    """Readers of the feeling's article, last 7 whole days against the 7 before."""
    return article_trend(client, article_for(feeling))


def article_trend(client: httpx.Client, article: str) -> dict | None:
    contact = os.getenv("SCOUT_CONTACT", "").strip()
    if not contact:
        # Wikimedia refuses automated clients that do not say who runs them.
        # Whose address to give is the site owner's decision, so: off until set.
        return None
    end = _now() - timedelta(days=1)
    r = client.get(PAGEVIEWS_URL.format(
        article=quote(article.replace(" ", "_"), safe=""),
        start=(end - timedelta(days=16)).strftime("%Y%m%d"), end=end.strftime("%Y%m%d")),
        headers={"User-Agent": f"QuietShelf-Scout/1.0 ({contact})"}, timeout=12)
    if r.status_code == 404:
        return None  # no such article: an ordinary answer, not a failure
    r.raise_for_status()
    views = [int(i["views"]) for i in r.json().get("items") or []][-14:]
    if len(views) < 14 or not sum(views[:7]):
        return None
    before, now = sum(views[:7]), sum(views[7:])
    return {"article": article,
            "url": "https://en.wikipedia.org/wiki/" + quote(article.replace(" ", "_")),
            "this_week": now, "last_week": before,
            # Days this week that beat last week's middle day: one odd day is not a week.
            "days_up": sum(v > sorted(views[:7])[3] for v in views[7:]),
            "change_pct": round(100 * (now - before) / before)}


_STOP = set("""a about after again all also always am an and any are aren't as at be because been
before being but by can can't cannot could did didn't do does doesn't doing don't down even ever
every feel feeling feels felt for from get gets getting go going gonna got had has have haven't
having he he's her here him his how i i'd i'll i'm i've if in into is isn't it it's its just know
like lot make makes many me more most much my myself need never new no not now of off on one only
or other our out over own people really right said same say see she she's should so some something
still such than that that's the their them then there there's these they they're thing things think
this those though through to too up us very want was wasn't way we we're we've well were what
what's when where which while who why will with won't would you you're you've your http https com
www amp let day today week year years time""".split())


def key_terms(evidence: list[dict], feeling: str, phrases: list[str] = (),
              limit: int = 14) -> list[dict]:
    """Words and pairs, by how many separate items use them. Counted, not guessed.
    Our own search words are left out: finding them only proves we searched."""
    skip = _STOP | set(re.findall(r"[^\W\d_]+", " ".join([feeling, *phrases]).lower()))
    seen: Counter[str] = Counter()
    for item in evidence:
        words = re.findall(r"[^\W\d_]+(?:'[^\W\d_]+)?", item["text"].lower().replace("\u2019", "'"))
        found = {w for w in words if len(w) > 2 and w not in skip}
        found |= {f"{a} {b}" for a, b in zip(words, words[1:])
                  if min(len(a), len(b)) > 2 and a not in skip and b not in skip}
        seen.update(found)
    ranked = sorted(((t, n) for t, n in seen.items() if n >= 3),
                    key=lambda x: (-x[1], -len(x[0]), x[0]))
    kept: list[dict] = []
    for term, n in ranked:
        # "mental" beside "mental health" with the same count says nothing extra.
        if any(term in k["term"].split() and k["count"] == n for k in kept):
            continue
        kept.append({"term": term, "count": n})
    return kept[:limit]


def gather(feeling: str, phrases: list[str]) -> dict:
    phrases = [p.strip() for p in phrases if p.strip()][:MAX_PHRASES] or [feeling]
    key = (feeling.strip().lower(), tuple(phrases))
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < CACHE_TTL:
        return hit[1]

    since = _now() - timedelta(days=WINDOW_DAYS)
    errors: list[str] = []
    posts: list[dict] = []
    typed: list[tuple[str, str]] = []
    trend = None
    with httpx.Client(follow_redirects=True) as client, ThreadPoolExecutor(WORKERS) as pool:
        jobs = [("bluesky", pool.submit(fetch_posts, client, p, since)) for p in phrases]
        jobs += [(e, pool.submit(suggest.fetch_suggestions, client, e, p))
                 for e in SUGGEST_ENGINES for p in phrases[:3]]
        jobs.append(("wikipedia", pool.submit(fetch_trend, client, feeling)))
        for name, job in jobs:
            try:
                got = job.result()
            except Exception as exc:  # noqa: BLE001 - one source must never sink the rest
                logger.warning("scout source %s failed: %s", name, type(exc).__name__)
                if name not in errors:
                    errors.append(name)
                continue
            if name == "bluesky":
                posts += got
            elif name == "wikipedia":
                trend = got
            else:
                typed += [(name, s) for s in got]

    evidence: list[dict] = []
    seen: set[str] = set()
    for p in sorted(posts, key=lambda p: -(p["likes"] + 2 * p["replies"])):
        if p["text"].lower() not in seen and len(evidence) < MAX_POSTS:
            seen.add(p["text"].lower())
            evidence.append(p)
    n_posts = len(evidence)
    for engine, s in typed:
        if s.lower() not in seen and len(evidence) - n_posts < MAX_SUGGESTIONS:
            seen.add(s.lower())
            evidence.append({"source": f"autocomplete ({engine})", "text": s, "url": None,
                             "date": None, "likes": 0, "replies": 0})
    if not evidence:
        raise ResearchError("Nothing came back this time" +
                            (f" ({', '.join(errors)} failed)." if errors else "."))
    for i, item in enumerate(evidence, 1):
        item["id"] = i
    result = {"evidence": evidence, "trend": trend, "terms": key_terms(evidence, feeling, phrases),
              "errors": errors, "since": since.date().isoformat()}
    if not errors:  # a partial answer must not stick for six hours
        if len(_cache) >= CACHE_MAX:
            _cache.pop(min(_cache, key=lambda k: _cache[k][0]))
        _cache[key] = (time.time(), result)
    return result
