"""Scout API: a feeling in, a week of evidence and a script out.

Each endpoint streams server-sent events, because writing and repairing a
script takes longer than nginx's 60s of tolerated silence:
  {"type": "progress", "message": ...}   any number
  {"type": "done", "result": {...}}      or
  {"type": "error", "message": ...}"""
from __future__ import annotations

import asyncio
import json
import logging
import threading
import time
from collections import Counter
from typing import Callable, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator

from app.deps import aside_guard, client_ip, require_access, scout_guard, visit_guard, scout_revise_guard, scout_script_guard
from app import config, visits
from app.providers.base import ProviderError
from app.providers.json_engine import JSONParseError
from app.services.scout import feelings, library, mood, nightly, research, topics, writer

logger = logging.getLogger("quietshelf.scout")

# Router-level guard: every Scout endpoint, present and future, gets the access
# code and the rate limit. Drafting spends the provider quota.
router = APIRouter(prefix="/api/scout", tags=["scout"], dependencies=[Depends(scout_guard)])

# Reading what was written overnight costs nothing, so it uses up nobody's allowance.
ready_router = APIRouter(prefix="/api/scout/ready", tags=["scout"], dependencies=[Depends(require_access)])

topics_router = APIRouter(prefix="/api/scout/topics", tags=["scout"], dependencies=[Depends(require_access)])
library_router = APIRouter(prefix="/api/scout/library", tags=["scout"], dependencies=[Depends(require_access)])

HEARTBEAT_SECONDS = 10
GIVE_UP_SECONDS = 540  # two strong writers may each time out once, on two steps
MAX_JOBS = 8         # at once, everyone together
MAX_JOBS_PER_IP = 2
MAX_EVIDENCE = research.MAX_POSTS + research.MAX_SUGGESTIONS


class Evidence(BaseModel):
    id: int
    source: str = Field(..., max_length=40)
    text: str = Field(..., max_length=500)


class AngleIn(BaseModel):
    title: str = Field("", max_length=300)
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
    angle: AngleIn | None = None  # one the visitor chose; none = Scout picks
    house_style: str = Field("", max_length=6000)


class ReviseRequest(ResearchRequest):
    before: str = Field("", max_length=12000)
    passage: str = Field(..., min_length=1, max_length=12000)
    after: str = Field("", max_length=12000)
    instruction: str = Field(..., min_length=2, max_length=1000)
    angle: AngleIn = Field(default_factory=AngleIn)
    evidence: list[Evidence] = Field(default_factory=list, max_length=MAX_EVIDENCE)
    house_style: str = Field("", max_length=6000)


_running: Counter[str] = Counter()
_slots = threading.Lock()


def _take_slot(ip: str) -> bool:
    with _slots:
        if _running[ip] >= MAX_JOBS_PER_IP or _running.total() >= MAX_JOBS:
            return False
        _running[ip] += 1
        return True


def _free_slot(ip: str) -> None:
    with _slots:
        _running[ip] -= 1
        if _running[ip] <= 0:
            del _running[ip]


def _sse(event: dict) -> str:
    return f"data: {json.dumps(event)}\n\n"


def _stream(request: Request, job: Callable[[writer.Progress], dict]) -> StreamingResponse:
    """Run `job` on a thread; relay its progress, its result, or a plain error.

    The relay is async on purpose: a sync one holds one of the server's few
    worker threads for minutes, and enough of them stop the whole site."""
    ip = client_ip(request)

    async def send():
        if not _take_slot(ip):
            yield _sse({"type": "error", "message": "Scout is already busy with other scripts. Your work is safe; try again in a minute."})
            return
        loop, events = asyncio.get_running_loop(), asyncio.Queue()

        def put(event: dict) -> None:
            try:
                loop.call_soon_threadsafe(events.put_nowait, event)
            except RuntimeError:
                pass  # the server is shutting down; nobody is listening

        def outcome() -> dict:
            try:
                return {"type": "done", "result": job(lambda m: put({"type": "progress", "message": m}))}
            except research.ResearchError as exc:
                return {"type": "error", "message": f"{exc} Try again in a minute, or try another word."}
            except (ProviderError, JSONParseError) as exc:
                logger.warning("scout AI failure: %.300s", exc)
                return {"type": "error", "message": "The AI writers are busy right now. Your work is safe; try again in a minute."}
            except Exception:  # noqa: BLE001
                logger.exception("scout job failed")
                return {"type": "error", "message": "Something went wrong on our side. Your work is safe; try again."}

        def work() -> None:
            try:
                last = outcome()
            finally:
                _free_slot(ip)  # when the work ends, not when the visitor leaves
            put(last)  # after the slot is free: the page may ask for more at once

        try:
            threading.Thread(target=work, daemon=True).start()
        except RuntimeError:
            _free_slot(ip)
            raise
        deadline = time.monotonic() + GIVE_UP_SECONDS
        while True:
            try:
                event = await asyncio.wait_for(events.get(), HEARTBEAT_SECONDS)
            except asyncio.TimeoutError:
                if time.monotonic() > deadline:
                    yield _sse({"type": "error", "message": "This took too long. Your work is safe; try again."})
                    return
                yield ": hb\n\n"
                continue
            yield _sse(event)
            if event["type"] != "progress":
                return

    return StreamingResponse(send(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


_found: dict[str, tuple[float, dict]] = {}


@ready_router.get("")
def ready_scripts() -> dict:
    return {"scripts": nightly.ready()}


@ready_router.get("/{feeling}")
def ready_script(feeling: str) -> dict:
    if not (got := nightly.one(feeling.lower())):
        raise HTTPException(status_code=404, detail="That script has been put away. Scout can write a new one.")
    return got


@topics_router.get("")
def topics_of_the_week() -> dict:
    """Read from the day's saved answer: no wait, and nobody's allowance is used."""
    return topics.current()


@topics_router.get("/mood")
def mood_now() -> dict:
    """The last reading, and how far a new one has got. Looking costs nothing."""
    return mood.current()


@topics_router.post("/mood", status_code=202, dependencies=[Depends(aside_guard)])
def mood_update() -> dict:
    """Update now. One reading at a time, shared by everyone, and a rest between them."""
    mood.update()
    return mood.current()


class PickIn(BaseModel):
    name: str = Field(..., max_length=60)
    where: Literal["week", "library"]


@library_router.get("")
def library_topics() -> dict:
    return {"topics": library.index()}


@library_router.post("/picked", status_code=204, dependencies=[Depends(visit_guard)])
def library_picked(body: PickIn, request: Request) -> None:
    """Write about this was pressed. Like visits: only with OWNER_CODE set, and never the owner."""
    if not config.owner_code() or visits.is_owner(request.headers.get("x-owner-code")):
        return
    try:
        library.picked(body.name, body.where)
    except OSError:
        logger.exception("pick_not_counted")  # never the visitor's problem


@library_router.get("/{name}")
def library_topic(name: str) -> dict:
    got = library.one(name)
    if not got:
        raise HTTPException(status_code=404, detail="Nothing on that topic yet.")
    return got


def find_evidence(feeling: str, progress: writer.Progress) -> dict:
    """A week of evidence for a feeling, sorted. Kept a while, so asking twice is free."""
    key = feeling.lower()
    hit = _found.get(key)
    if hit and time.time() - hit[0] < research.CACHE_TTL:
        return hit[1]
    phrases = feelings.lived_phrases(feeling)
    if phrases is None:
        progress("Working out how people say it\u2026")
        phrases = writer.expand(feeling)
    progress("Listening to this week\u2026")
    found = research.gather(feeling, phrases)
    progress(f"Reading {len(found['evidence'])} things people wrote\u2026")
    kept = writer.sift(feeling, found["evidence"])
    result = {**found, "evidence": kept, "gathered": len(found["evidence"]), "phrases": phrases,
              "terms": research.key_terms(kept, feeling, phrases)}
    # Finished work only: a missing source or a skipped sift must not stick.
    if not found["errors"] and kept is not found["evidence"]:
        while len(_found) >= research.CACHE_MAX:
            _found.pop(next(iter(_found)), None)
        _found[key] = (time.time(), result)
    return result


@router.post("/research")
def do_research(req: ResearchRequest, request: Request):
    return _stream(request, lambda progress: find_evidence(req.feeling, progress))


@router.post("/script", dependencies=[Depends(scout_script_guard)])
def do_script(req: ScriptRequest, request: Request):
    def job(progress):
        evidence = [e.model_dump() for e in req.evidence]
        if req.angle and req.angle.contradiction.strip():
            angle = req.angle.model_dump()
        else:
            progress("Looking for what doesn\u2019t add up\u2026")
            angle = writer.pick_angle(req.feeling, evidence, [a[:600] for a in req.avoid]).model_dump()
        progress("Writing\u2026")
        return {"angle": angle, **writer.draft(req.feeling, angle, evidence, progress, req.house_style)}
    return _stream(request, job)


@router.post("/revise", dependencies=[Depends(scout_revise_guard)])
def do_revise(req: ReviseRequest, request: Request):
    def job(progress):
        progress("Rewriting\u2026")
        return writer.revise(req.before, req.passage, req.after, req.instruction, req.angle.model_dump(),
                             req.feeling, [e.model_dump() for e in req.evidence], progress, req.house_style)
    return _stream(request, job)
