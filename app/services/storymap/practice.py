"""One practice opening a night, so the site's owner can see what keeps going wrong.

The cast is one of ours, made up below: nothing a visitor wrote is ever used. The scene is
written exactly as a visitor's would be. Google's free writer then marks it against a fixed
list, and writes its own from the same cast to read beside it. Nothing here changes how the
site writes: a person reads the list and decides.

The library runs this, and counts its calls in the night's limit.
"""
from __future__ import annotations

import datetime
import json
import logging
import os
import re
from pathlib import Path

from pydantic import BaseModel

from app import config
from app.providers import JSONParseError, ProviderError
from app.providers.gemini import GeminiProvider
from app.providers.json_engine import _extract_json
from app.services.storymap.engine import write_opening
from app.services.storymap.grounding import cast_sheet, parse_map
from app.services.storymap.models import StoryMap

logger = logging.getLogger("quietshelf.practice")

FILE = Path(__file__).resolve().parents[3] / "data" / "storymap" / "practice.json"
KEEP = 30  # nights
MAX_MARKS = 6  # a scene

FAULTS = {
    "told": "Explains what the scene could show",
    "stock": "Stock phrase",
    "talk": "People say exactly what they mean",
    "view": "Leaves the main character’s head",
    "cast": "Gets somebody in the cast wrong",
    "sense": "Doesn’t make sense",
    "ending": "The ending falls flat",
}

MARK_PROMPT = """You are a strict fiction editor. You get a cast and the opening scene written from it.
Find the scene's real faults, worst first, at most 6. Fewer is fine, and none is fine: do not
invent one. Each fault is one of these kinds:
""" + "\n".join(f"- {k}: {v}" for k, v in FAULTS.items()) + """

"view" means the scene reports what the main character could not see, hear or know.

Return ONLY JSON: {"marks": [{"kind": "told", "quote": "words copied exactly from the scene, 4 to 25 of them", "why": "one plain sentence"}]}
"""


def _cast(nudge: str, *people: tuple[str, str, str, str], tie: str) -> tuple[str, StoryMap]:
    """(name, role, personality, object or place); the tie is what the first is to the second."""
    characters = [
        {"id": f"c{i}", "name": name, "role": role, "importance": 5 - i, "personality": personality,
         "texture": {"notable_objects": thing}, "relationships": [{"with": "c0", "type": "other", "label": tie}] if i == 1 else []}
        for i, (name, role, personality, thing) in enumerate(people)
    ]
    return nudge, parse_map({"story_detected": True, "fabricated": True, "characters": characters})


CASTS = [
    _cast("", ("Marta Quill", "protagonist", "Keeps a ferry ticket office open though no ferry comes.", "a brass ticket punch"),
          ("Oren Quill", "antagonist", "Charming, always about to explain. He sold the boat.", "a pocket of exact coins"), tie="older sister"),
    _cast("funny", ("Ilse Varga", "protagonist", "A retired piano tuner losing her hearing and telling no one.", "a tuning fork"),
          ("Tomas", "supporting", "Practises badly, late at night, and hopes to be praised.", "an upright piano"), tie="neighbour"),
    _cast("a ghost story", ("Bram Okafor", "protagonist", "A night porter who writes down everything that happens.", "a logbook"),
          ("Mrs Lund", "supporting", "Rings at three every morning to ask for a room she already has.", "a room key with no number"), tie="porter"),
    _cast("", ("Noor", "protagonist", "Sixteen, drives her father's delivery van without a licence.", "a clipboard in her father's handwriting"),
          ("Sami", "supporting", "Her father. Will not say his eyes are going.", "glasses he never puts on"), tie="daughter"),
    _cast("a love story", ("Pavel", "protagonist", "Mends umbrellas in a town where it has stopped raining.", "a jar of old umbrella handles"),
          ("Agnes", "supporting", "Brings in the same umbrella every month and it is never broken.", "a green umbrella"), tie="repairman"),
    _cast("tense", ("Ruth Amadi", "protagonist", "A school nurse who notices one thing too many.", "a list of absences"),
          ("Headmaster Cole", "antagonist", "Polite in the way of someone closing a door.", "a fountain pen"), tie="nurse"),
    _cast("", ("Leo", "protagonist", "Nine. Is teaching his grandmother to read and has promised to tell nobody.", "a library card"),
          ("Gran Petra", "supporting", "Proud, quick at cards, furious at the alphabet.", "a shopping list of drawings"), tie="grandson"),
]


class Mark(BaseModel):
    kind: str
    quote: str
    why: str = ""


class _Marks(BaseModel):
    marks: list[Mark]


def _plain(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub("[‘’]", "'", re.sub("[“”]", '"', text))).strip(' ".').lower()


def _marked(raw: str, scene: str) -> list[dict]:
    """Only faults of a known kind whose words really are in the scene."""
    here = _plain(scene)
    return [m.model_dump() for m in _Marks.model_validate(_extract_json(raw)).marks
            if m.kind in FAULTS and len(m.quote.split()) >= 2 and _plain(m.quote) in here][:MAX_MARKS]


def _read() -> dict:
    try:
        got = json.loads(FILE.read_text(encoding="utf-8"))
        return got if isinstance(got, dict) else {}
    except (OSError, ValueError):
        return {}


def _write(what: dict) -> None:
    FILE.parent.mkdir(parents=True, exist_ok=True)
    part = FILE.with_suffix(".part")
    part.write_text(json.dumps(what, ensure_ascii=False), encoding="utf-8")
    os.replace(part, FILE)


def tried(day: str) -> bool:
    return _read().get("tried") == day


def tonight(day: str) -> None:
    """One cast, once a night, whether or not it works out."""
    _write({**_read(), "tried": day})
    nudge, cast = CASTS[datetime.date.fromisoformat(day).toordinal() % len(CASTS)]
    google = GeminiProvider(config.scout_writer_models()[0])
    try:
        ours = write_opening(cast, nudge=nudge)
        raw = google.generate(MARK_PROMPT, f"{cast_sheet(cast)}\n\nTHE SCENE\n{ours.title}\n\n{ours.text}", json_mode=True)
        marks = _marked(raw, ours.text)
    except (ProviderError, JSONParseError, ValueError) as exc:
        logger.warning("no practice tonight: %s", type(exc).__name__)
        return
    try:
        theirs = write_opening(cast, nudge=nudge, provider=google)
        other = {"title": theirs.title, "text": theirs.text}
    except (ProviderError, JSONParseError) as exc:
        logger.warning("practice has no second scene: %s", type(exc).__name__)
        other = None
    night = {"day": day, "people": [c.name for c in cast.characters], "nudge": nudge,
             "ours": {"title": ours.title, "text": ours.text}, "google": other, "marks": marks}
    saved = _read()
    _write({**saved, "nights": [night, *saved.get("nights", [])][:KEEP]})
    logger.info("practice: %d faults marked", len(marks))


def seen() -> dict:
    """What keeps going wrong: nights each fault turned up in, and the nights themselves."""
    nights = _read().get("nights", [])
    count = {k: sum(any(m["kind"] == k for m in n["marks"]) for n in nights) for k in FAULTS}
    return {
        "faults": [{"name": FAULTS[k], "count": c} for k, c in sorted(count.items(), key=lambda r: -r[1]) if c],
        "nights": [{**n, "marks": [{**m, "kind": FAULTS[m["kind"]]} for m in n["marks"]]} for n in nights],
    }
