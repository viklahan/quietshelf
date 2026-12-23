"""Scout API: a feeling in, a week of evidence and a script out.

Each endpoint streams server-sent events, because writing and repairing a
script takes longer than nginx's 60s of tolerated silence:
  {"type": "progress", "message": ...}   any number
  {"type": "done", "result": {...}}      or
  {"type": "error", "message": ...}"""
from __future__ import annotations

import json
import logging
import queue
import threading
import time
from typing import Callable

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator

from app.deps import scout_guard
from app.providers.base import ProviderError
from app.providers.json_engine import JSONParseError
from app.services.scout import feelings, research, writer

logger = logging.getLogger("quietshelf.scout")

# Router-level guard: every Scout endpoint, present and future, gets the access
# code and the rate limit. Drafting spends the provider quota.
router = APIRouter(prefix="/api/scout", tags=["scout"], dependencies=[Depends(scout_guard)])

HEARTBEAT_SECONDS = 10
GIVE_UP_SECONDS = 420
MAX_EVIDENCE = research.MAX_POSTS + research.MAX_SUGGESTIONS


class Evidence(BaseModel):
    id: int
    source: str = Field(..., max_length=40)
    text: str = Field(..., max_length=500)


class AngleIn(BaseModel):
    contradiction: str = Field("", max_length=600)
    moment: str = Field("", max_length=1000)
    question: str = Field("", max_length=400)


class ResearchRequest(BaseModel):
    feeling: str = Field(..., max_length=60)

    @field_validator("feeling")
    @classmethod
    def _has_letters(cls, v: str) -> str:
        v = " ".join(v.split())
        if not any(c.isalpha() for c in v):
            raise ValueError("Give Scout a feeling to look for.")
        return v


class ScriptRequest(ResearchRequest):
    evidence: list[Evidence] = Field(..., min_length=1, max_length=MAX_EVIDENCE)
    avoid: list[str] = Field(default_factory=list, max_length=20)
    house_style: str = Field("", max_length=6000)


class ReviseRequest(ResearchRequest):
    before: str = Field("", max_length=12000)
    passage: str = Field(..., min_length=1, max_length=12000)
    after: str = Field("", max_length=12000)
    instruction: str = Field(..., min_length=2, max_length=1000)
    angle: AngleIn = Field(default_factory=AngleIn)
    evidence: list[Evidence] = Field(default_factory=list, max_length=MAX_EVIDENCE)
    house_style: str = Field("", max_length=6000)


def _stream(job: Callable[[writer.Progress], dict]) -> StreamingResponse:
    """Run `job` on a thread; relay its progress, its result, or a plain error."""
    events: queue.Queue = queue.Queue()

    def work() -> None:
        try:
            result = job(lambda m: events.put({"type": "progress", "message": m}))
            events.put({"type": "done", "result": result})
        except research.ResearchError as exc:
            events.put({"type": "error", "message": f"{exc} Try again in a minute, or try another word."})
        except (ProviderError, JSONParseError) as exc:
            logger.warning("scout AI failure: %.300s", exc)
            events.put({"type": "error", "message": "The AI writers are busy right now. Your work is safe; try again in a minute."})
        except Exception:  # noqa: BLE001
            logger.exception("scout job failed")
            events.put({"type": "error", "message": "Something went wrong on our side. Your work is safe; try again."})

    threading.Thread(target=work, daemon=True).start()

    def send():
        deadline = time.monotonic() + GIVE_UP_SECONDS
        while True:
            try:
                event = events.get(timeout=HEARTBEAT_SECONDS)
            except queue.Empty:
                if time.monotonic() > deadline:
                    yield 'data: {"type": "error", "message": "This took too long. Your work is safe; try again."}\n\n'
                    return
                yield ": hb\n\n"
                continue
            yield f"data: {json.dumps(event)}\n\n"
            if event["type"] != "progress":
                return

    return StreamingResponse(send(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.post("/research")
def do_research(req: ResearchRequest):
    def job(progress):
        phrases = feelings.lived_phrases(req.feeling)
        if phrases is None:
            progress("Working out how people say it\u2026")
            phrases = writer.expand(req.feeling)
        progress("Listening to this week\u2026")
        found = research.gather(req.feeling, phrases)
        progress(f"Reading {len(found['evidence'])} things people wrote\u2026")
        kept = writer.sift(req.feeling, found["evidence"])
        return {**found, "evidence": kept, "gathered": len(found["evidence"]), "phrases": phrases,
                "terms": research.key_terms(kept, req.feeling, phrases)}
    return _stream(job)


@router.post("/script")
def do_script(req: ScriptRequest):
    def job(progress):
        evidence = [e.model_dump() for e in req.evidence]
        progress("Looking for what doesn\u2019t add up\u2026")
        angle = writer.pick_angle(req.feeling, evidence, [a[:600] for a in req.avoid]).model_dump()
        progress("Writing\u2026")
        return {"angle": angle, **writer.draft(req.feeling, angle, evidence, progress, req.house_style)}
    return _stream(job)


@router.post("/revise")
def do_revise(req: ReviseRequest):
    def job(progress):
        progress("Rewriting\u2026")
        return writer.revise(req.before, req.passage, req.after, req.instruction, req.angle.model_dump(),
                             req.feeling, [e.model_dump() for e in req.evidence], progress, req.house_style)
    return _stream(job)
