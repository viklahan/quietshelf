"""What people say about a topic, from places other than Bluesky.

Personal blogs (WordPress.com's tag pages), Lemmy's communities for talking about your life,
and Mastodon. All public, none needs an account. Long posts bury the feeling, so what is kept
is the passage where the writer speaks for themselves about the topic, word for word.
"""
from __future__ import annotations

import datetime
import functools
import logging
import re
import time
from html.parser import HTMLParser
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
LONGEST = 100_000  # characters of markup
EACH = 8  # from each place, for the sorting
PAUSE = 60.0  # seconds between Lemmy requests: what its robots.txt asks for

_ME = re.compile(r"\b(?:I|me|my|myself)\b")
_FELT = re.compile(r"\b(?:fe(?:el|els|lt|eling|elings)|hurts?|cr(?:y|ied|ying)|tears|afraid|scared|asham\w*|miss(?:ed|ing)?|wish\w*|"
                   r"lov(?:e|ed)|hat(?:e|ed)|alone|lonely|tired|angry|sad|happy|joy|grie\w+|guilt\w*|hop(?:e|ed)|heart|numb|"
                   r"relie\w+|proud|sorry|realiz\w+|used to)\b", re.I)
SENSITIVE = re.compile(r"\b(?:suicid\w*|kill(?:ing|ed)?|self.?harm\w*|abus\w*|rap(?:e|ed|ist)|molest\w*|assault\w*|anorexi\w*|bulimi\w*|"
                       r"overdos\w*|porn\w*|sex\w*|nude\w*|horny|(?:man-?)?tits|kink\w*)\b", re.I)
# What a person is, or a prize that says who they are: not ours to put on a page, however public the post.
TELLS = re.compile(r"\b(?:disab(?:led|ility|ilities)|bipoc|autis\w*|adhd|neurodiver\w*|bipolar|schizo\w*|ptsd|diagnos\w*|cancer|chemo\w*|hiv|"
                   r"trans(?:gender)?|non-?binary|queer|lesbian|gay|bisexual|lgbt\w*|awards?|awarded|nominat\w*)\b", re.I)
# Somebody who may be a child: the whole post is left alone, not only the line that says so.
_YOUNG = re.compile(r"\b(?:[89]|1[0-7])\s?(?:yo\b|y/o|years?[ -]old|[mf]\b)|\bI(?:'m|\u2019m| am) (?:[89]|1[0-7])\b|"
                    r"\b(?:middle|high) ?school|\bmy teachers?\b|\bhomework\b|\b(?:9|10|11|12)th grade", re.I)
_PETS = re.compile(r"\b(?:dogs?|pups?|pupp(?:y|ies)|cats?|kittens?|kitty|foster (?:mom|fail))\b", re.I)  # most of what "adoption" finds
_SCRIPTURE = re.compile(r"\b(?:ungodly|thee|thou|thy|psalms?|scriptures?|the lord|gospel|holy spirit|righteous(?:ness)?|god works)\b", re.I)
_SMALL = {"being", "with", "from", "that", "your", "about", "over"}


class _Text(HTMLParser):
    """The words of a post. A tag inside a line adds no space, so "@<span>ann</span>" stays one word."""

    BLOCKS = {"p", "br", "div", "li", "ul", "ol", "tr", "td", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "section", "article", "img"}
    LEFT_OUT = {"script", "style", "figure", "blockquote"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.own: list[str] = []
        self.all: list[str] = []
        self.inside: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag in self.LEFT_OUT:
            self.inside.append(tag)
        if tag in self.BLOCKS or tag in self.LEFT_OUT:
            self._add("\n")

    def handle_endtag(self, tag):
        if tag in self.inside:
            self.inside.remove(tag)
        if tag in self.BLOCKS or tag in self.LEFT_OUT:
            self._add("\n")

    def _add(self, text):
        self.all.append(text)
        if not self.inside:
            self.own.append(text)

    handle_data = _add


@functools.lru_cache(maxsize=512)
def read(markup: str) -> tuple[str, str]:
    """A post's own words on one line, and everything in it, quotations too, for the checks."""
    parser = _Text()
    parser.feed(markup)
    parser.close()
    own = re.sub(r"(?m)^[ \t]*>.*$", " ", "".join(parser.own))  # someone else, quoted in markdown
    own = re.sub(r"!?\[([^\[\]]{0,300})\]\([^()\s]{0,2000}\)", r"\1", own)  # markdown links
    own = re.sub(r"[*_~`]{1,3}|\bu/[\w-]+|(?m:^#{1,6} )", "", own)
    # The same marks go from both, or "_abused_" would be shown as a word the checks never saw.
    everything = re.sub(r"[*_~`]+", "", "".join(parser.all))
    return re.sub(r"\s+", " ", own).strip(), re.sub(r"\s+", " ", everything)


def about(topic: dict) -> re.Pattern:
    words = [w for w in re.findall(r"[a-z]+", topic["name"].lower()) if len(w) > 3 and w not in _SMALL]
    stems = [rf"\b{w[:max(4, len(w) - 3)]}" for w in words]
    return re.compile("|".join(stems + [re.escape(p) for p in topic["phrases"]]), re.I)


def _quoting(run: str) -> bool:
    """Someone else's words: a long quotation, or one that began or ends outside the run."""
    opened, closed = len(re.findall("\u201c", run)), len(re.findall("\u201d", run))
    # A single closing mark after a stop is the end of speech; elsewhere it is an apostrophe.
    if re.search(r"[.,!?]\u2019(?=\s|$)", run) and "\u2018" not in run or re.search(r"\u2018[^\u2018]{40,}[.,!?]\u2019", run):
        return True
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
        if not SHORTEST <= len(run) <= PASSAGE or me < 2 or not subject.search(run) or _quoting(run) or _SCRIPTURE.search(run):
            continue
        score = min(me, 4) + 2 * len({m.lower() for m in _FELT.findall(run)})
        if score > best_score:
            best, best_score = ("\u2026" if i else "") + run, score
    return best


def _item(source: str, post: dict, subject: re.Pattern, since: str) -> dict | None:
    url, date, markup = post["url"], post["date"][:10], post["text"]
    # Too long to read whole is too long to vouch for.
    if date < since or not url.startswith(("https://", "http://")) or len(markup) > LONGEST:
        return None
    own, everything = read(markup)
    # Judged on the whole post: the excerpt may be the one harmless line in it.
    whole = f"{read(post.get('title') or '')[1]} {everything} {own}"
    if _YOUNG.search(whole) or SENSITIVE.search(whole) or TELLS.search(whole) or not (said := passage(own, subject)):
        return None
    return {"source": source, "text": said, "url": url, "date": date}


def _get(client: httpx.Client, url: str, params: dict):
    r = client.get(url, headers=research.UA, timeout=30, params=params)
    r.raise_for_status()
    return r.json()


def forum(client: httpx.Client) -> list[dict]:
    """The communities' latest posts and replies, read once for all five topics. Takes about five minutes."""
    out, asked = [], False
    for name in COMMUNITIES:
        for kind in ("post", "comment"):
            if asked:
                time.sleep(PAUSE)
            asked = True
            try:
                got = _get(client, FORUM_URL.format(kind=kind),
                           {"community_name": name, "sort": "New", "limit": 50, "type_": "All"})
                for p in got[f"{kind}s"]:
                    x = p[kind]
                    if not (x.get("nsfw") or x.get("removed") or x.get("deleted")):
                        out.append({"title": x.get("name"), "text": x.get("body") or x.get("content") or "", "url": x["ap_id"], "date": x["published"]})
            except Exception as exc:  # noqa: BLE001 - one community must not sink the rest
                logger.warning("lemmy %s failed: %s", name, type(exc).__name__)
    return out


def latest(client: httpx.Client) -> list[dict]:
    """What was last posted where people talk about their lives. One request, whatever it is about."""
    got = _get(client, FORUM_URL.format(kind="post"), {"community_name": COMMUNITIES[0], "sort": "New", "limit": 50, "type_": "All"})
    return [{"title": x.get("name"), "text": x.get("body") or "", "url": x["ap_id"], "date": x["published"]}
            for x in (p["post"] for p in got["posts"]) if not (x.get("nsfw") or x.get("removed") or x.get("deleted"))]


def _blogs(client: httpx.Client, topic: dict) -> list[dict]:
    out = []
    names = (topic["name"], re.sub(r"\s*\(.*\)", "", topic["article"]))
    for tag in dict.fromkeys(re.sub(r"[^a-z0-9]+", "-", n.lower()).strip("-") for n in names):
        try:
            got = _get(client, BLOGS_URL.format(tag=tag), {"number": 25})
        except httpx.TimeoutException:  # whole posts are heavy; a second ask is usually quick
            got = _get(client, BLOGS_URL.format(tag=tag), {"number": 10})
        out += [{"title": p.get("title"), "text": p.get("content") or "", "url": p.get("URL") or "", "date": p.get("date") or ""}
                for p in got["posts"]]
    return out


def _mastodon(client: httpx.Client, topic: dict) -> list[dict]:
    tag = re.sub(r"[^a-z0-9]", "", topic["name"].lower())
    # Blogs that post themselves here have an address without the @; they are found above.
    return [{"title": p.get("spoiler_text"), "text": p["content"], "url": p["url"], "date": p["created_at"]} for p in _get(client, MASTODON_URL.format(tag=tag), {"limit": 40})
            if p.get("language") == "en" and not p.get("sensitive") and not p["account"].get("bot") and "/@" in (p.get("url") or "")]


def gather(client: httpx.Client, topic: dict, talk: list[dict]) -> list[dict]:
    """Up to EACH from every place, richest first. Unsorted by meaning; a place that fails is left out."""
    subject = about(topic)
    since = (research._now() - datetime.timedelta(days=KEEP_DAYS)).date().isoformat()
    out: list[dict] = []
    for source, fetch in (("blog", lambda: _blogs(client, topic)), ("mastodon", lambda: _mastodon(client, topic)),
                          ("lemmy", lambda: talk)):
        try:
            found = [i for p in fetch()
                     if not (topic["article"] == "Adoption" and _PETS.search(p["text"])) and (i := _item(source, p, subject, since))]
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
