"""What people say about a topic, from places other than Bluesky.

Personal blogs (WordPress.com's tag pages), Lemmy's communities for talking about your life,
and Mastodon. All public, none needs an account. Long posts bury the feeling, so what is kept
is the passage where the writer speaks for themselves about the topic, word for word.
"""
from __future__ import annotations

import datetime
import html
import logging
import re
import time
from urllib.parse import urlsplit

import httpx

from app.services.scout import research

logger = logging.getLogger("quietshelf.voices")

BLOGS_URL = "https://public-api.wordpress.com/rest/v1.1/read/tags/{tag}/posts"
FORUM_URL = "https://lemmy.world/api/v3/{kind}/list"
MASTODON_URL = "https://mastodon.social/api/v1/timelines/tag/{tag}"
# Not its mental health or venting ones: people there may be in trouble, and are not material.
COMMUNITIES = ("goodoffmychest@lemmy.world", "casualconversation@piefed.social", "relationship_advice@lemmy.world")
KEEP_DAYS = 60  # slower places than Bluesky; every date is shown
PASSAGE = 235  # characters
SHORTEST = 60
EACH = 8  # from each place, for the sorting
PAUSE = 1.0  # between Lemmy pages

_ME = re.compile(r"\b(?:I|me|my|myself)\b")
_FELT = re.compile(r"\b(?:fe(?:el|els|lt|eling|elings)|hurts?|cr(?:y|ied|ying)|tears|afraid|scared|asham\w*|miss(?:ed|ing)?|wish\w*|"
                   r"lov(?:e|ed)|hat(?:e|ed)|alone|lonely|tired|angry|sad|happy|joy|grie\w+|guilt\w*|hop(?:e|ed)|heart|numb|"
                   r"relie\w+|proud|sorry|realiz\w+|used to)\b", re.I)
# Somebody who may be a child: the whole post is left alone, not only the line that says so.
_YOUNG = re.compile(r"\b(?:[89]|1[0-7])\s?(?:yo\b|y/o|years?[ -]old|[mf]\b)|\bI(?:'m|\u2019m| am) (?:[89]|1[0-7])\b|"
                    r"\b(?:middle|high) ?school|\bmy teachers?\b|\bhomework\b|\b(?:9|10|11|12)th grade", re.I)
_PETS = re.compile(r"\b(?:dogs?|pups?|pupp(?:y|ies)|cats?|kittens?|kitty|foster (?:mom|fail))\b", re.I)  # most of what "adoption" finds
_SMALL = {"being", "with", "from", "that", "your", "about", "over"}


def plain(markup: str) -> str:
    text = re.sub(r"(?is)<(script|style|figure|blockquote)\b.*?</\1>", " ", markup or "")
    text = re.sub(r"(?m)^\s*>.*$", " ", text)  # someone else, quoted
    text = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", text)  # markdown links
    text = html.unescape(re.sub(r"<[^>]+>", " ", text))
    return re.sub(r"\s+", " ", re.sub(r"[*_~`]{1,3}|^#+ ", "", text)).strip()


def about(topic: dict) -> re.Pattern:
    words = [w for w in re.findall(r"[a-z]+", topic["name"].lower()) if len(w) > 3 and w not in _SMALL]
    stems = [rf"\b{w[:max(4, len(w) - 3)]}" for w in words]
    return re.compile("|".join(stems + [re.escape(p) for p in topic["phrases"]]), re.I)


def _quoting(run: str) -> bool:
    """Someone else's words: a long quotation, or one that began or ends outside the run."""
    opened, closed = len(re.findall("\u201c", run)), len(re.findall("\u201d", run))
    return opened != closed or run.count('"') % 2 == 1 or bool(re.search(r'["\u201c][^"\u201d]{40,}["\u201d]', run))


def passage(text: str, subject: re.Pattern) -> str:
    """The run of whole sentences that is most the writer's own, or ''."""
    sentences = re.split(r"(?<=[.!?\u2026])\s+", text)
    best, best_score = "", 0
    for i in range(len(sentences)):
        run = sentences[i]
        for more in sentences[i + 1:]:
            if len(run) + len(more) >= PASSAGE:
                break
            run += " " + more
        me = len(_ME.findall(run))
        if not SHORTEST <= len(run) <= PASSAGE or me < 2 or not subject.search(run) or _quoting(run):
            continue
        score = min(me, 4) + 2 * len({m.lower() for m in _FELT.findall(run)})
        if score > best_score:
            best, best_score = ("\u2026" if i else "") + run, score
    return best


def _item(source: str, text: str, url: str, date: str, subject: re.Pattern, since: str) -> dict | None:
    text = plain(text)
    if (date[:10] < since or not url.startswith(("https://", "http://")) or _YOUNG.search(text)
            or not (said := passage(text, subject))):
        return None
    return {"source": source, "text": said, "url": url, "date": date[:10]}


def _get(client: httpx.Client, url: str, params: dict):
    r = client.get(url, headers=research.UA, timeout=30, params=params)
    r.raise_for_status()
    return r.json()


def forum(client: httpx.Client) -> list[dict]:
    """The communities' latest posts and replies, read once for all five topics."""
    out = []
    for name in COMMUNITIES:
        for kind, pages in (("post", 2), ("comment", 3)):
            for page in range(1, pages + 1):
                try:
                    got = _get(client, FORUM_URL.format(kind=kind),
                               {"community_name": name, "sort": "New", "limit": 50, "page": page, "type_": "All"})
                    for p in got[f"{kind}s"]:
                        x = p[kind]
                        if not (x.get("nsfw") or x.get("removed") or x.get("deleted")):
                            out.append({"text": x.get("body") or x.get("content") or "", "url": x["ap_id"], "date": x["published"]})
                except Exception as exc:  # noqa: BLE001 - one page must not sink the rest
                    logger.warning("lemmy %s failed: %s", name, type(exc).__name__)
                time.sleep(PAUSE)
    return out


def _blogs(client: httpx.Client, topic: dict) -> list[tuple[str, str, str]]:
    out = []
    names = (topic["name"], re.sub(r"\s*\(.*\)", "", topic["article"]))
    for tag in dict.fromkeys(re.sub(r"[^a-z0-9]+", "-", n.lower()).strip("-") for n in names):
        try:
            got = _get(client, BLOGS_URL.format(tag=tag), {"number": 25})
        except httpx.TimeoutException:  # whole posts are heavy; a second ask is usually quick
            got = _get(client, BLOGS_URL.format(tag=tag), {"number": 10})
        out += [(p.get("content") or "", p.get("URL") or "", p.get("date") or "") for p in got["posts"]]
    return out


def _mastodon(client: httpx.Client, topic: dict) -> list[tuple[str, str, str]]:
    tag = re.sub(r"[^a-z0-9]", "", topic["name"].lower())
    # Blogs that post themselves here have an address without the @; they are found above.
    return [(p["content"], p["url"], p["created_at"]) for p in _get(client, MASTODON_URL.format(tag=tag), {"limit": 40})
            if p.get("language") == "en" and not p.get("sensitive") and not p["account"].get("bot") and "/@" in (p.get("url") or "")]


def gather(client: httpx.Client, topic: dict, talk: list[dict]) -> list[dict]:
    """Up to EACH from every place, richest first. Unsorted by meaning; a place that fails is left out."""
    subject = about(topic)
    since = (research._now() - datetime.timedelta(days=KEEP_DAYS)).date().isoformat()
    out: list[dict] = []
    for source, fetch in (("blog", lambda: _blogs(client, topic)), ("mastodon", lambda: _mastodon(client, topic)),
                          ("lemmy", lambda: [(p["text"], p["url"], p["date"]) for p in talk])):
        try:
            found = [i for text, url, date in fetch()
                     if not (topic["article"] == "Adoption" and _PETS.search(text)) and (i := _item(source, text, url, date, subject, since))]
        except Exception as exc:  # noqa: BLE001
            logger.warning("%s failed for %s: %s", source, topic["name"], type(exc).__name__)
            continue
        found.sort(key=lambda i: -len({m.lower() for m in _FELT.findall(i["text"])}))
        # One from each blog; on the other two a site is shared by many people, so one from each page.
        kept: dict[str, dict] = {}
        for i in found:
            kept.setdefault(urlsplit(i["url"]).netloc if source == "blog" else i["url"], i)
        out += list(kept.values())[:EACH]
    return out
