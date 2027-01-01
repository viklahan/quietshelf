"""A way into each topic of the week: a title, a contradiction, a moment and a question.

Written once a day for everyone by the best writer only, from the questions and posts already
on the page. It is published without anyone reading it first, so code checks what it can: a
start that fails is not shown. topics.py decides when, and how often to try.
"""
from __future__ import annotations

import json
import logging
import re

from pydantic import BaseModel, Field

from app.providers.json_engine import _extract_json
from app.services.promote import footage
from app.services.scout import checks, writer

logger = logging.getLogger("quietshelf.topics")

_LINK = re.compile(r"https?:|www\.|[@#]\w")

MAX_CLIP_SECONDS = 30

START_PROMPT = """You give a writer a way into a quiet, introspective video essay. The topic is "%s",
meaning that experience in a person's life and no other sense of the word. Read the EVIDENCE of
what people ask and say about it, and find ONE lived contradiction underneath: something many
people do or feel that does not add up, and that nobody has quite said to them.

- title: four to nine plain words in Title Case that say what living with this is like, as the
  listener might say it of themselves. An inner experience, never a chore, an object or a place.
  No colon, and no punctuation at the end.
- contradiction: one or two plain sentences, under thirty words. An experience, not a definition.
- moment: one ordinary moment, in one or two sentences, where the contradiction can be felt. It
  opens the script. So common that most people have lived it, and set away from a screen unless
  the topic itself is about screens. Never retell a single person's post.
- question: the one question the script turns on, near its end. Under fifteen words, plain enough
  to say out loud. It moves the listener from "what is wrong with me" to seeing the situation
  differently. Not "What if", and not advice in disguise.
- searches: three searches for quiet stock video to go with the moment and the feeling, two to four
  words each, each showing something different. Only what a camera can see: a place, hands, light, a
  person from a distance. Muted and low-lit: say so with words like dim, dusk, night or rain. Nothing
  cheerful or brightly coloured.

The contradiction must belong to THIS topic: with another in its place, it should stop being true.
Avoid the obvious first idea, self-help, images and comparisons, numbers, and anything clinical.
Use words people use across a table. Speak of the listener as "you".
""" + writer.DATA_RULE + """
Reply with JSON only: {"title": "", "contradiction": "", "moment": "", "question": "", "searches": ["", "", ""]}"""


class Start(BaseModel):
    title: str = Field(..., min_length=8, max_length=90)
    contradiction: str = Field(..., min_length=20, max_length=300)
    moment: str = Field(..., min_length=20, max_length=400)
    question: str = Field(..., min_length=8, max_length=140)
    searches: list[str] = Field(default_factory=list)  # a poor one costs its clip, never the idea


def problem(start: dict, posts: list[str]) -> str:
    """Why this one can't be shown, else ''."""
    text = "\n".join(start.values())
    if not 3 <= checks.count_words(start["title"]) <= 11:
        return "title length"
    if not start["question"].endswith("?"):
        return "no question"
    if _LINK.search(text) or checks._NUMBER.search(text) or checks._SOURCES.search(text):
        return "a link, number or source"
    if checks._shared_run(checks._tokens(text), posts, checks.POST_RUN):
        return "copies a post"
    return ""


def write(topic: dict, avoid: list[str]) -> dict:
    """One call to the best writer. Raises ProviderError when it isn't available."""
    evidence = json.dumps({"questions": topic["questions"], "posts": [p["text"] for p in topic["posts"]]}, ensure_ascii=False)
    user = "EVIDENCE:\n" + evidence
    if avoid:
        user += "\n\nALREADY USED. Find a genuinely different truth:\n" + "\n".join(f"- {a}" for a in avoid)
    with writer.best_only():
        got, _ = writer._best(START_PROMPT % topic["name"], user, True, lambda raw: Start.model_validate(_extract_json(raw)))
    tidy = lambda v: re.sub(r"\s+", " ", v).strip()  # noqa: E731
    start = got.model_dump()
    searches = [tidy(s) for s in start.pop("searches")]
    return {**{k: tidy(v) for k, v in start.items()}, "searches": [s for s in searches if 0 < len(s) <= 60][:3]}


def clips(searches: list[str]) -> list[dict]:
    """The first new clip for each search. Pexels not answering only means fewer clips."""
    out: list[dict] = []
    for term in searches:
        try:
            found = footage.search_clips(term, "landscape", 1, MAX_CLIP_SECONDS)["clips"]
        except footage.FootageUnavailable:
            continue
        out += [c for c in found if c["id"] not in {o["id"] for o in out}][:1]
    return out
