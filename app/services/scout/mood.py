"""The mood right now: what people sound like today, read when somebody asks.

The five topics move once a day, because Wikipedia's counts do. This is the live part. It never
searches for a feeling, or it would only find what it looked for. It reads how people open a
sentence ("today I", "this year I"), a forum, blogs and search boxes, and counts which feelings
turn up. The time of year is listened for too, because people write differently on New Year's Eve.

One reading serves everyone, kept in data/scout/mood.json. Code counts; one small AI call puts it
into words, and is shown only if it passes the same checks as the topics' ways in.

Off unless SCOUT_CONTACT is set, like the topics.
"""
from __future__ import annotations

import datetime
import json
import logging
import os
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx
from pydantic import BaseModel, Field

from app.providers.json_engine import generate_json
from app.services.scout import checks, research, starts, suggest, topics, voices
from app.services.scout.writer import DATA_RULE
from app.visits import _now as pacific_now

logger = logging.getLogger("quietshelf.mood")

FILE = Path(__file__).resolve().parents[3] / "data" / "scout" / "mood.json"
DAYS = 3  # how far back "now" reaches
REST = 20 * 60  # seconds between readings, for everyone together
REST_FAILED = 2 * 60
MAX_AGE = 36 * 3600  # older than this is not "now"
ENOUGH = 30  # posts; fewer is a handful of people, not a mood
SHOWN_TO_AI = 60
WORKERS = 6

OPENERS = ("today I", "this year I", "lately I", "I keep thinking", "I realized", "tonight I")
TAGS = ("life", "personal", "thoughts")
TYPED = ("why do i feel", "why am i so", "is it normal to", "how do i stop")
ENGINES = {"google": "Google", "youtube": "YouTube", "bing": "Bing"}
PLACES = {"bluesky": "Bluesky", "mastodon": "Mastodon", "blog": "blogs", "lemmy": "a forum"}

_WORN = re.compile(r"\b(?:shadows?|flames?|flicker\w*|whisper\w*|dawn|tangled|linger\w*|edge of|as if|like an?|bittersweet)\b", re.I)

_NAMED = re.compile(r"\b(?:hope\w*|sad\w*|joy\w*|happ\w+|ang(?:er|ry)|fear\w*|grie\w+|grateful|gratitude|lone\w+|tired|tens\w+|anxi\w+|dread|regret\w*)\b", re.I)

# Words people use for it. Looked for in what was read, never searched for.
FEELINGS = {
    "Tired": r"tired|exhaust\w+|drained|burn(?:ed|t) out|worn out",
    "Hopeful": r"hope(?:ful|fully)?|hoping|optimis\w+|looking forward",
    "Grateful": r"grateful|thankful|gratitude|blessed",
    "Lonely": r"lonely|loneliness|alone",
    "Sad": r"sad|sadness|cr(?:y|ied|ying)|tears|heartbr\w+|depress\w+",
    "Angry": r"angry|anger|furious|rage|hate|frustrat\w+",
    "Afraid": r"afraid|scared|anxi\w+|worr(?:y|ied|ying)|dread\w*|nervous",
    "Happy": r"happy|happiness|joy|joyful|excited|delight\w*",
    "Missing someone": r"miss (?:you|him|her|them|my)|missing (?:you|him|her|them|my)|grie\w+",
    "Proud": r"proud|accomplish\w*",
    "Relieved": r"relie(?:f|ved)|at peace|peaceful",
    "Regretful": r"regret\w*|guilt\w*|asham\w+",
}
_FEELINGS = {name: re.compile(rf"\b(?:{words})\b", re.I) for name, words in FEELINGS.items()}
_GREETING = re.compile(r"\bhappy (?:new year\w*|holidays?|birthday|christmas|thanksgiving|valentine\w*|\w+ day)\b", re.I)
_ANYTHING = re.compile("")

MOOD_PROMPT = """You put into words the mood people are in right now, for writers looking for something true to
write about. You get today's date and the time of year (the year is not over until December 31 is), a count of the feelings that came up in public posts, some of
the posts, and things typed into search boxes. Say what these people sound like together. Use only
what is there. Where two feelings pull against each other, that is usually the mood.

- title: three to eight plain words in Title Case: the mood as somebody would admit it to a friend, a
  whole thought with a verb in it. Never the names of feelings side by side (not "Hopeful Yet Tense",
  not "Hope and Sadness Together"). No colon.
- line: one or two plain sentences, under forty words, on what it is like to be in this mood now: what
  people in it do, put off, or catch themselves thinking, taken from the evidence. Not a list of
  emotions. No numbers, and no mention of posts, data, searches or websites.
- name: one to three words for what a script about it would be about.
- contradiction: one or two plain sentences, under thirty words: what does not add up in it.
- moment: one ordinary moment, in one or two sentences, where it can be felt, away from a screen.
  Never retell a single person's post.
- question: the one question underneath, under fifteen words, plain enough to say out loud.
- searches: three searches for quiet stock video that fits this mood, two to four words each: a place,
  light, hands, a person from a distance. Muted and low-lit. Nothing cheerful or brightly coloured.
- posts: ids of two or three posts, from different places if you can, where a real person lets you feel
  it in their own life. Leave out anyone talking about or scolding other people, advice, slogans, adverts, celebrities, politics, fiction, jokes, crude language,
  anything about self-harm, abuse or sex, anyone who may be a child or in danger, and anything that
  names or could identify a private person.
- questions: ids of up to four searches a person in this mood would type.

Speak of the reader as "you". Words people use across a table. No self-help, nothing clinical, no
comparisons ("like a", "as if"), and no shadows, flames, edges, whispers, weight or things tangled.
""" + DATA_RULE + """
Reply with JSON only: {"title": "", "line": "", "name": "", "contradiction": "", "moment": "", "question": "", "searches": ["", "", ""], "posts": [ids], "questions": [ids]}"""


class Words(BaseModel):
    title: str = Field(..., min_length=5, max_length=70)
    line: str = Field(..., min_length=20, max_length=320)
    name: str = Field(..., min_length=3, max_length=40)
    contradiction: str = Field(..., min_length=20, max_length=300)
    moment: str = Field(..., min_length=20, max_length=400)
    question: str = Field(..., min_length=8, max_length=140)
    searches: list[str] = Field(default_factory=list)
    posts: list[int] = Field(default_factory=list)
    questions: list[int] = Field(default_factory=list)


class NoMood(Exception):
    """This reading can't be shown. The message is for the page."""


def _nth(year: int, month: int, weekday: int, n: int) -> datetime.date:
    first = datetime.date(year, month, 1)
    return first + datetime.timedelta(days=(weekday - first.weekday()) % 7 + 7 * (n - 1))


def occasion(day: datetime.date) -> dict:
    """What the calendar says people may have on their minds: what to call it, and what to listen for."""
    y, md = day.year, (day.month, day.day)
    near = lambda d, before, after: -before <= (day - d).days <= after  # noqa: E731
    if md >= (12, 29) or md <= (1, 3):
        name = {(12, 31): "New Year’s Eve", (1, 1): "New Year’s Day"}.get(md, "the turn of the year")
        ending = y if day.month == 12 else y - 1
        return {"name": name, "phrases": [f"{ending} was", f"in {ending + 1} I", "new year's eve"],
                "tags": ["newyear", "newyearseve"], "typed": ["why does new year", "on new years eve i"]}
    if (1, 4) <= md <= (1, 18):
        return {"name": "the first weeks of the year", "phrases": ["new year's resolution", "so far this year"],
                "tags": ["newyear", "january"], "typed": ["why is january so"]}
    if (2, 12) <= md <= (2, 15):
        return {"name": "Valentine’s Day", "phrases": ["valentine's day"], "tags": ["valentinesday"], "typed": ["why does valentines day"]}
    if near(_nth(y, 5, 6, 2), 2, 1):
        return {"name": "Mother’s Day", "phrases": ["mother's day"], "tags": ["mothersday"], "typed": ["why does mothers day"]}
    if near(_nth(y, 6, 6, 3), 2, 1):
        return {"name": "Father’s Day", "phrases": ["father's day"], "tags": ["fathersday"], "typed": ["why does fathers day"]}
    if (8, 20) <= md <= (9, 7):
        return {"name": "the end of summer", "phrases": ["end of summer", "back to school"], "tags": ["backtoschool"], "typed": ["why does end of summer"]}
    if near(_nth(y, 11, 3, 4), 2, 2):
        return {"name": "Thanksgiving", "phrases": ["thanksgiving"], "tags": ["thanksgiving"], "typed": ["why does thanksgiving"]}
    if (12, 20) <= md <= (12, 28):
        return {"name": "Christmas", "phrases": ["this christmas", "christmas morning"], "tags": ["christmas"], "typed": ["why does christmas"]}
    return {"name": "", "phrases": [], "tags": [], "typed": []}


_lock = threading.Lock()
_running = False
_steps: list[dict] = []
_note = ""  # why the last try has nothing to show
_rest_until = 0.0


def _step(text: str) -> None:
    """A new line on the page; the one before it is finished."""
    with _lock:
        for s in _steps:
            s["done"] = True
        _steps.append({"text": text, "done": False})


def _found(text: str) -> None:
    """The line being worked on, now with what came of it."""
    with _lock:
        _steps[-1]["text"] = text


def _private(text: str) -> bool:
    return topics._private(text) or bool(voices._YOUNG.search(text))


def _posts(client: httpx.Client, when: dict, pool: ThreadPoolExecutor) -> tuple[list[dict], int]:
    """First-person posts from the last days, and how many were put aside."""
    since = research._now() - datetime.timedelta(days=DAYS)
    day = since.date().isoformat()

    def bluesky(phrase):
        return [{**p, "tidy": True} for p in research.fetch_posts(client, phrase, since)]

    def mastodon(tag):
        return [voices._item("mastodon", p, _ANYTHING, day) for p in voices._mastodon(client, {"name": tag})]

    def blogs(tag):
        return [voices._item("blog", p, _ANYTHING, day) for p in voices._blogs(client, {"name": tag, "article": tag})]

    jobs = [("Bluesky", pool.submit(bluesky, p)) for p in (*OPENERS, *when["phrases"])]
    jobs += [("Mastodon", pool.submit(mastodon, t)) for t in (*when["tags"], *TAGS)]
    jobs += [("blogs", pool.submit(blogs, t)) for t in (*when["tags"], *TAGS)]
    jobs.append(("the forum", pool.submit(
        lambda: [voices._item("lemmy", p, _ANYTHING, day) for p in voices.latest(client)])))
    kept: dict[str, dict] = {}
    aside = 0
    for name, job in jobs:
        try:
            got = job.result()
        except Exception as exc:  # noqa: BLE001 - one place must not sink the rest
            logger.warning("mood: %s failed: %s", name, type(exc).__name__)
            continue
        for p in got:
            text = topics._tidy(p["text"]) if p else ""
            key = text.lower().lstrip("…")[:80]
            if not p or len(text) < research.MIN_POST_CHARS or _private(p["text"]) or not voices._ME.search(text) or key in kept:
                aside += 1
                continue
            kept[key] = {"source": p["source"], "text": text, "url": p["url"], "date": p["date"]}
    return list(kept.values()), aside


def _typed(client: httpx.Client, when: dict, pool: ThreadPoolExecutor) -> list[str]:
    jobs = [pool.submit(suggest.fetch_suggestions, client, e, s) for s in (*when["typed"], *TYPED) for e in ENGINES]
    out: dict[str, str] = {}
    for job in jobs:
        try:
            for q in job.result():
                if 3 <= len(q.split()) and len(q) <= 90 and not _private(q):
                    out.setdefault(q.lower(), re.sub(r"\bi\b", "I", q[:1].upper() + q[1:]))
        except Exception as exc:  # noqa: BLE001
            logger.warning("mood: a search box failed: %s", type(exc).__name__)
    return list(out.values())


def count(posts: list[dict]) -> list[dict]:
    """How many posts hold each feeling's words, the most first. A greeting is not a feeling."""
    texts = [_GREETING.sub(" ", p["text"]) for p in posts]
    rows = [{"name": n, "count": sum(bool(rx.search(t)) for t in texts)} for n, rx in _FEELINGS.items()]
    return sorted((r for r in rows if r["count"] >= 2), key=lambda r: -r["count"])[:6]


def _spread(posts: list[dict]) -> list[dict]:
    """A turn from each place at a time, those that say a feeling first."""
    felt = lambda p: -sum(bool(rx.search(p["text"])) for rx in _FEELINGS.values())  # noqa: E731
    return topics.mixed(sorted(posts, key=felt))[:SHOWN_TO_AI]


def _wrong(said: dict, posts: list[str]) -> str:
    """Why these words can't be shown, said so the writer can mend them, else ''."""
    four = {k: said[k] for k in ("title", "contradiction", "moment", "question")}
    if problem := starts.problem(four, posts):
        return problem
    if starts._LINK.search(said["line"]) or checks._NUMBER.search(said["line"]):
        return "a link or number in the line"
    if checks._shared_run(checks._tokens(said["line"]), posts, checks.POST_RUN):
        return "the line copies a post"
    for key in ("title", "line", "contradiction"):
        if worn := _WORN.search(said[key]):
            return f'the {key} leans on "{worn.group()}"; say the plain thing instead'
    if " yet " in f" {said['title'].lower()} " or len(_NAMED.findall(said["title"])) > 1:
        return "the title only names feelings; say the whole thought a person would say"
    return "a word that can't be on a public page" if _private(" ".join(said.values())) else ""


def _words(when: dict, felt: list[dict], posts: list[dict], typed: list[str]) -> dict:
    """The AI's words for it, checked. Each retry is told what was wrong; after four, NoMood."""
    listed = "EVIDENCE:\n" + json.dumps({
        "today": f"{pacific_now():%A, %B} {pacific_now().day}, {pacific_now().year}", "time_of_year": when["name"] or "an ordinary week", "feelings": felt,
        "posts": [{"id": i, "from": PLACES[p["source"]], "text": p["text"]} for i, p in enumerate(posts, 1)],
        "searches": [{"id": i, "text": q} for i, q in enumerate(typed, 1)]}, ensure_ascii=False)
    again = ""
    for _ in range(4):
        try:
            got = generate_json(MOOD_PROMPT, listed + again, Words)
        except Exception as exc:  # noqa: BLE001
            logger.warning("mood: no words: %s", type(exc).__name__)
            break
        said = {k: re.sub(r"\s+", " ", getattr(got, k)).strip() for k in ("title", "line", "name", "contradiction", "moment", "question")}
        if wrong := _wrong(said, [p["text"] for p in posts]):
            logger.warning("mood: words not kept: %s", wrong)
            again = (f"\n\nYOUR LAST ANSWER was refused: {wrong}. Mend that and keep what was good:\n"
                     + json.dumps(said, ensure_ascii=False))
            continue
        pick = lambda ids, items, most: [items[i - 1] for i in dict.fromkeys(ids) if 0 < i <= len(items)][:most]  # noqa: E731
        searches = [s.strip() for s in got.searches if 0 < len(s.strip()) <= 60 and not _private(s)][:3]
        return {**said, "searches": searches, "posts": pick(got.posts, posts, 3), "questions": pick(got.questions, typed, 4)}
    raise NoMood("We read it all but couldn’t put the mood into words we trust.")


def make() -> dict:
    when = occasion(pacific_now().date())
    _step("Reading how people are starting their sentences: “today I…”, “this year I…”"
          + (f", and what they say about {when['name']}" if when["name"] else ""))
    with httpx.Client(follow_redirects=True) as client, ThreadPoolExecutor(WORKERS) as pool:
        posts, aside = _posts(client, when, pool)
        places = [PLACES[s] for s in PLACES if any(p["source"] == s for p in posts)]
        where = " and ".join(filter(None, [", ".join(places[:-1]), places[-1] if places else ""]))
        _found(f"Read {len(posts) + aside} posts from the last {DAYS} days")
        _step("Putting aside what isn’t ours to use")
        _found(f"Put {aside} aside: private, sensitive, repeated, too short, or not written as “I”")
        if len(posts) < ENOUGH:
            raise NoMood("Too few people were within reach just now to call it a mood.")
        _step("Looking at what people are typing into search boxes")
        typed = _typed(client, when, pool)
        _found(f"Looked at {len(typed)} things people type into Google, YouTube and Bing")
    _step("Counting the feelings in them")
    felt = count(posts)
    if not felt:
        raise NoMood("No feeling came up often enough to call it a mood.")
    _found(f"Counted the feelings in {len(posts)} posts from {where}. Most often: " + ", then ".join(f["name"].lower() for f in felt[:3]))
    _step("Working out what sits underneath")
    said = _words(when, felt, _spread(posts), typed[:40])
    _step("Finding footage that feels like it")
    clips = starts.clips(said.pop("searches"))
    return {
        "made_at": time.time(), "occasion": when["name"], "title": said["title"], "line": said["line"], "name": said["name"],
        "feelings": felt, "read": len(posts), "places": where, "days": DAYS, "posts": said["posts"], "questions": said["questions"],
        "start": {"title": said["title"], "contradiction": said["contradiction"], "moment": said["moment"],
                  "question": said["question"], "clips": clips},
    }


def _saved() -> dict | None:
    try:
        got = json.loads(FILE.read_text(encoding="utf-8"))
        return got if float(got["made_at"]) and got["title"] and got["feelings"] else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def _save(made: dict) -> None:
    FILE.parent.mkdir(parents=True, exist_ok=True)
    part = FILE.with_suffix(".part")
    part.write_text(json.dumps(made, ensure_ascii=False), encoding="utf-8")
    os.replace(part, FILE)


def on() -> bool:
    return bool(os.getenv("SCOUT_CONTACT", "").strip())


def _work() -> None:
    global _running, _note, _rest_until
    note, rest = "", REST
    try:
        made = make()
        was = _saved()
        if was:
            made["before"] = {"title": was["title"], "made_at": was["made_at"]}
        _save(made)
        logger.info("mood: %s", made["title"])
    except NoMood as exc:
        note, rest = str(exc), REST_FAILED
    except Exception:  # noqa: BLE001 - the last reading stays
        logger.exception("the mood failed")
        note, rest = "Something went wrong on our side.", REST_FAILED
    with _lock:
        for s in _steps:
            s["done"] = True
        _running, _note, _rest_until = False, note, time.time() + rest


def update(wait: bool = False) -> None:
    """Start a reading unless one is going or just finished. Whoever asks, everyone sees it."""
    global _running, _note
    if not on():
        return
    with _lock:
        if _running or time.time() < _next():
            return
        _running, _note = True, ""
        _steps.clear()
    if wait:
        _work()
        return
    try:
        threading.Thread(target=_work, name="scout-mood", daemon=True).start()
    except RuntimeError:
        with _lock:
            _running = False
        raise


def _next() -> float:
    """When another reading may start. From the file too, so a restart doesn't reset it."""
    was = _saved()
    return max(_rest_until, was["made_at"] + REST if was else 0.0)


def due() -> bool:
    """Once a morning by itself, so there is a mood before anybody asks."""
    was, now = _saved(), pacific_now()
    if not on():
        return False
    if not was or now.timestamp() - was["made_at"] >= 86400:
        return True
    return datetime.datetime.fromtimestamp(was["made_at"], now.tzinfo).date() < now.date() and now.hour >= topics.MORNING


def current() -> dict:
    was, again = _saved(), _next()
    if was and time.time() - was["made_at"] > MAX_AGE:
        was = None
    with _lock:
        return {"on": on(), "mood": was, "running": _running, "steps": [dict(s) for s in _steps], "note": _note,
                "again_at": again if again > time.time() else None}


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    update(wait=True)
    print(json.dumps(current(), ensure_ascii=False, indent=1))
