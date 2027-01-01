"""Five topics people are thinking about this week, worked out once a day for everyone.

The ranking is counting, not opinion: readers of each topic's Wikipedia article over seven
days against the seven before. A rise is only claimed when it is bigger than chance and holds on
most days. The five then get questions people type into search bars and a few public posts,
sorted by one small AI call per topic; when that fails the topic shows neither.

Once they are up, each gets a way in (starts.py) from Gemini's free daily calls. That can fail
or wait without holding the topics back.

Off unless SCOUT_CONTACT says who runs the site, because Wikipedia asks for that.

Try it now:  python -m app.services.scout.topics
"""
from __future__ import annotations

import datetime
import json
import logging
import math
import os
import re
import threading
import time
from pathlib import Path

import httpx
from pydantic import BaseModel, Field

from app import allowance, config
from app.providers.base import ProviderError
from app.providers.json_engine import generate_json
from app.services.scout import research, starts, suggest, voices
from app.services.scout.writer import DATA_RULE
from app.visits import _now as pacific_now

logger = logging.getLogger("quietshelf.topics")

LIST = Path(__file__).with_name("topic_list.txt")
FILE = Path(__file__).resolve().parents[3] / "data" / "scout" / "topics.json"
HOW_MANY = 5
MIN_READERS = 500  # below this a few curious people look like a trend
MIN_SURPRISE = 2.0  # standard deviations: a smaller change is likely chance
MIN_ANSWERED = 0.8  # of the list; with fewer, the ranking would be of whoever answered
MIN_DAYS_UP = 5  # of 7: one odd day is not a week
PAUSE = 0.25  # between articles
TURNED_AWAY = (5, 20, 60)  # seconds to wait when Wikipedia says slow down
MAX_QUESTIONS = 6
MAX_POSTS = 2  # two that are felt beat four that fill the space
SORT_EACH = 32  # questions, and posts, sent to be sorted
SHAPE = 4  # raise it when a run gathers something new, and a deploy works the topics out again
POST_CHARS = 240
MAX_AGE = 8 * 86400  # "this week" stops being true
MORNING = 5  # Pacific; Wikipedia's count for the day before is in by then
RETRY = 3600
START_TRIES = 3  # a topic a day; kept in the file, so a restart can't spend them again

_stop = threading.Event()
ENGINES = ("google", "youtube", "bing")
_ASKS = re.compile(r"(?:why|how|what|when|who|where|is|are|am|do|does|did|can|could|should|will)\b", re.I)
_SENSITIVE = voices.SENSITIVE


def _private(text: str) -> bool:
    return bool(_SENSITIVE.search(text) or voices.TELLS.search(text))


SORT_PROMPT = """You are choosing what to show on a public page for writers, under the topic "%s",
meaning that experience in a person's life and no other sense of the word.
QUESTIONS were typed into search bars. Choose up to 6 that someone living with this would ask, each
asking something different, the most human first. Leave out songs, films, books, games, brands,
products, celebrities, animals, politics, religious rulings, and broken phrases.
POSTS are public, each from the place named. Choose up to 4, best first, where a real person lets
you feel what living with this is like: a moment, an ache, something admitted. The topic must be what the
post is about, not a word in passing or a figure of speech. Leave out explaining, advice, tips and slogans, organisations and
campaigns, anyone selling, coaching or writing fiction or poems, anyone who may be a child or in danger,
anyone telling of their sexuality, gender, race, religion, disability or illness, or of a prize, job title or event that says who they are, posts that make no sense alone, jokes, adverts, politics, fiction, games, song lyrics, scripture or prayers, quoted or retold, crude or hateful language, anything sexual,
anything about self-harm or abuse, and anything that names or could identify a private person.
Fewer is better than weak. Choosing none is a good answer.
""" + DATA_RULE + """
Reply with JSON only: {"questions": [ids], "posts": [ids]}"""


class Picked(BaseModel):
    questions: list[int] = Field(default_factory=list)
    posts: list[int] = Field(default_factory=list)


def load_list() -> list[dict]:
    out = []
    for line in LIST.read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.startswith("#"):
            name, article, group, phrases = (c.strip() for c in line.split("|"))
            out.append({"name": name, "article": article, "group": group,
                        "phrases": [p.strip() for p in phrases.split(";") if p.strip()]})
    return out


def rank(counted: list[dict]) -> list[dict]:
    """The biggest real rises, then the most read. One topic from each group."""
    known = [t for t in counted if t["readers"] >= MIN_READERS and t["before"] > 0]
    for t in known:
        t["change_pct"] = round(100 * (t["readers"] - t["before"]) / t["before"])
        t["rising"] = t["change_pct"] > 0 and t["days_up"] >= MIN_DAYS_UP and (t["readers"] - t["before"]) / math.sqrt(t["readers"] + t["before"]) >= MIN_SURPRISE
    order = sorted((t for t in known if t["rising"]), key=lambda t: (-t["change_pct"], -t["readers"]))
    order += sorted((t for t in known if not t["rising"]), key=lambda t: -t["readers"])
    chosen: list[dict] = []
    for t in order:
        if len(chosen) < HOW_MANY and t["group"] not in {c["group"] for c in chosen}:
            chosen.append(t)
    return chosen


def count_readers(client: httpx.Client, topics: list[dict]) -> list[dict]:
    """One article at a time: nobody is waiting, and Wikipedia turns away a crowd."""
    counted = []
    for t in topics:
        for wait in (PAUSE, *TURNED_AWAY):
            if _stop.wait(wait):
                raise research.ResearchError("the site is stopping")
            try:
                got = research.article_trend(client, t["article"])
            except httpx.HTTPStatusError as exc:
                if exc.response.status_code == 429:
                    continue
                logger.warning("no readers for %s: %s", t["article"], exc.response.status_code)
                break
            except Exception as exc:  # noqa: BLE001 - one article must not sink the rest
                logger.warning("no readers for %s: %s", t["article"], type(exc).__name__)
                break
            # An article with too little history answered; it just has nothing to rank.
            got = got or {"this_week": 0, "last_week": 0, "days_up": 0, "url": ""}
            counted.append({**t, "readers": got["this_week"], "before": got["last_week"],
                            "days_up": got["days_up"], "url": got["url"]})
            break
    if len(counted) < MIN_ANSWERED * len(topics):
        raise research.ResearchError(f"only {len(counted)} of {len(topics)} articles answered")
    return counted


def questions(client: httpx.Client, topic: dict) -> list[str]:
    """What people type about it. Still unsorted."""
    name = topic["name"].lower()
    found: list[list[str]] = []
    for seed in (f"why {name}", f"how to deal with {name}", f"is {name}", *(f"why {p}" for p in topic["phrases"][:2])):
        for engine in ENGINES:
            try:
                found.append(suggest.fetch_suggestions(client, engine, seed))
            except Exception as exc:  # noqa: BLE001
                logger.warning("%s gave no questions: %s", engine, type(exc).__name__)
    out: list[str] = []
    seen: list[set[str]] = []
    # A round from each list at a time, so one engine's near-repeats don't fill the page.
    for i in range(max((len(f) for f in found), default=0)):
        for q in (f[i].strip() for f in found if i < len(f)):
            words = set(re.findall(r"\w+", q.lower()))
            if (len(words) >= 4 and len(q) <= 90 and _ASKS.match(q) and not _SENSITIVE.search(q)
                    and not any(len(words & s) / len(words | s) > 0.6 for s in seen)):
                seen.append(words)
                out.append(re.sub(r"\bi\b", "I", q[:1].upper() + q[1:]))
    return out[:SORT_EACH]


def _tidy(text: str) -> str:
    """No names and no links; cut at a word."""
    text = re.sub(r"https?://\S+|\b\w[\w-]*\.(?:com|org|net|social|app)\S*|[@#]\S+", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text if len(text) <= POST_CHARS else text[:POST_CHARS].rsplit(" ", 1)[0].rstrip(",;:") + "…"


def posts(client: httpx.Client, topic: dict) -> list[dict]:
    """What people posted this week. Still unsorted."""
    since = research._now() - datetime.timedelta(days=research.WINDOW_DAYS)
    found: dict[str, dict] = {}
    for phrase in topic["phrases"]:
        try:
            for p in research.fetch_posts(client, phrase, since):
                text = _tidy(p["text"])
                if len(text) >= research.MIN_POST_CHARS and not _private(p["text"]):
                    found.setdefault(text.lower(), {**p, "text": text})
        except Exception as exc:  # noqa: BLE001
            logger.warning("bluesky failed: %s", type(exc).__name__)
    return sorted(found.values(), key=lambda p: -(p["likes"] + 2 * p["replies"]))[:SORT_EACH]


def sort(topic: dict, asked: list[str], said: list[dict]) -> tuple[list[str], list[dict]]:
    """Keep what is truly about the topic. Can only remove; if it fails, nothing is shown."""
    if not asked and not said:
        return [], []
    listed = json.dumps({"questions": [{"id": i, "text": q} for i, q in enumerate(asked, 1)],
                         "posts": [{"id": i, "from": p.get("source", "bluesky"), "text": p["text"]} for i, p in enumerate(said, 1)]}, ensure_ascii=False)
    try:
        got = generate_json(SORT_PROMPT % topic["name"], "EVIDENCE:\n" + listed, Picked)
    except Exception as exc:  # noqa: BLE001 - unsorted is never shown
        logger.warning("%s was not sorted, so nothing is shown: %s", topic["name"], type(exc).__name__)
        return [], []

    def take(ids: list[int], items: list, most: int) -> list:
        return [items[i - 1] for i in dict.fromkeys(ids) if 0 < i <= len(items)][:most]

    return (take(got.questions, asked, MAX_QUESTIONS),
            [{"text": p["text"], "url": p["url"], "date": p["date"], "source": p.get("source", "bluesky")}
             for p in mixed(take(got.posts, said, len(said)))[:MAX_POSTS]])


def mixed(chosen: list[dict]) -> list[dict]:
    """One from each place before a second from any, otherwise in the order chosen."""
    seen: dict[str, int] = {}
    turn = []
    for p in chosen:
        source = p.get("source", "bluesky")
        turn.append(seen.get(source, 0))
        seen[source] = turn[-1] + 1
    return [p for _, p in sorted(zip(turn, chosen), key=lambda pair: pair[0])]


def said_about(client: httpx.Client, topic: dict, talk: list[dict]) -> list[dict]:
    """Every place's posts, tidied, none twice. Still unsorted."""
    found: dict[str, dict] = {}
    for p in posts(client, topic)[:voices.EACH] + voices.gather(client, topic, talk):
        text = _tidy(p["text"])
        if len(text) >= research.MIN_POST_CHARS and not _private(p["text"]):
            found.setdefault(text.lower().lstrip("\u2026")[:80], {**p, "text": text})
    return list(found.values())


def make() -> dict:
    listed = load_list()
    with httpx.Client(follow_redirects=True) as client:
        chosen = rank(count_readers(client, listed))
        if not chosen:
            raise research.ResearchError("no topic had enough readers")
        talk = voices.forum(client)
        out = []
        for t in chosen:
            asked, said = sort(t, questions(client, t), said_about(client, t, talk))
            out.append({"name": t["name"], "rising": t["rising"], "change_pct": t["change_pct"], "readers": t["readers"],
                        "before": t["before"], "article": t["article"], "url": t["url"], "questions": asked, "posts": said})
    if not any(t["questions"] or t["posts"] for t in out):
        raise research.ResearchError("nothing could be sorted")
    return {"made_at": time.time(), "shape": SHAPE, "looked_at": len(listed), "topics": out}


def _save(made: dict) -> None:
    FILE.parent.mkdir(parents=True, exist_ok=True)
    part = FILE.with_suffix(".part")
    part.write_text(json.dumps(made, ensure_ascii=False), encoding="utf-8")
    os.replace(part, FILE)


def refresh() -> bool:
    """Work out today's five and save them. Whatever fails, the last good ones stay."""
    try:
        made = make()
        # Still a topic today: yesterday's way in stands until today's is written.
        had = {t["name"]: t["start"] for t in (_saved() or {"topics": []})["topics"] if t.get("start")}
        for t in made["topics"]:
            if t["name"] in had:
                t["start"] = had[t["name"]]
        _save(made)
    except Exception as exc:  # noqa: BLE001
        logger.warning("today's topics failed, keeping the last ones: %s: %.200s", type(exc).__name__, exc)
        return False
    logger.info("topics: %s", ", ".join(t["name"] for t in made["topics"]))
    return True


def _saved() -> dict | None:
    try:
        got = json.loads(FILE.read_text(encoding="utf-8"))
        return got if float(got["made_at"]) and isinstance(got["topics"], list) else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def current() -> dict:
    got = _saved()
    if not got or time.time() - got["made_at"] > MAX_AGE:
        return {"made_at": None, "looked_at": 0, "topics": []}
    return {k: v for k, v in got.items() if k not in ("start_tries", "shape")}


def way_in(topic: dict, used: list[str]) -> dict | None:
    """One way in, checked, with clips to go with it. None: refused. ProviderError: no writer now."""
    got = starts.write(topic, used)
    searches = got.pop("searches", [])
    wrong = starts.problem(got, [p["text"] for p in topic["posts"]]) or (_SENSITIVE.search(" ".join(got.values())) and "sensitive")
    if wrong:
        logger.warning("%s: way in not kept, %s", topic["name"], wrong)
        return None
    return {**got, "clips": starts.clips([s for s in searches if not _SENSITIVE.search(s)]), "made_at": time.time()}


def fill_starts() -> bool:
    """Give each topic today's way in, saving as each one arrives. False: some are left, try later."""
    from app.services.scout import library  # it reads this module

    made = _saved()
    if not made or not config.gemini_api_key():
        return True
    tries = made.setdefault("start_tries", {})

    def waiting() -> list[dict]:
        return [t for t in made["topics"] if (t.get("questions") or t.get("posts")) and tries.get(t["name"], 0) < START_TRIES
                and (t.get("start") or {}).get("made_at", 0) < made["made_at"]]

    # The least tried first, so one stubborn topic doesn't hold up the others.
    for t in sorted(waiting(), key=lambda t: tries.get(t["name"], 0)):
        if _stop.is_set() or allowance.used_up(config.scout_writer_models()[0]):
            break
        tries[t["name"]] = tries.get(t["name"], 0) + 1
        _save(made)  # before the call: a crash must not make it free
        used = [o["start"]["contradiction"] for o in made["topics"] if o.get("start")]
        try:
            start = way_in(t, used)
        except ProviderError:
            logger.warning("%s has no way in yet: the best writer is unavailable", t["name"])
            break
        if not start:
            continue
        t["start"] = start
        _save(made)
        try:
            library.keep(t, start)
        except OSError:
            logger.exception("%s was not added to the library", t["name"])
        logger.info("%s: %s", t["name"], start["title"])
    return not waiting()


def due(now: datetime.datetime) -> bool:
    got = _saved()
    if not got or got.get("shape") != SHAPE or now.timestamp() - got["made_at"] >= 86400:
        return True
    made = datetime.datetime.fromtimestamp(got["made_at"], now.tzinfo)
    return made.date() < now.date() and now.hour >= MORNING


def _loop() -> None:
    from app.services.scout import mood  # it reads this module

    wait, starts_at = 5.0, 0.0
    while not _stop.wait(wait):
        wait = 60.0
        if mood.due():
            mood.update(wait=True)  # rests by itself after a failure
        if due(pacific_now()):
            if not refresh():
                wait = RETRY
            starts_at = 0.0
        if time.time() >= starts_at:
            try:
                done = fill_starts()
            except Exception:  # noqa: BLE001 - the topics must still come tomorrow
                logger.exception("the ways in failed")
                done = False
            starts_at = 0.0 if done else time.time() + RETRY


def start() -> None:
    if not os.getenv("SCOUT_CONTACT", "").strip():
        logger.info("no topics of the week: SCOUT_CONTACT is not set")
        return
    _stop.clear()
    threading.Thread(target=_loop, name="scout-topics", daemon=True).start()


def stop() -> None:
    _stop.set()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    raise SystemExit(0 if refresh() and fill_starts() else 1)
