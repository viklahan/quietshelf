"""Quiet Shelf: one FastAPI app mounting five independent services, plus a
health check and the React UI (web/dist)."""
from __future__ import annotations

import logging
import datetime
import json
import sqlite3
import threading
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator, Literal

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app import allowance, config, visits
from app.version import build_info
from app.deps import client_ip, require_access, require_owner, small_guard, visit_guard, your_allowance
from app.providers import validate_startup
from app.services.blurb.router import router as blurb_router
from app.services.format.router import router as format_router
from app.services.promote.router import router as promote_router
from app.services.storymap import practice
from app.services.storymap.router import router as storymap_router
from app.services.scout import library, nightly, topics
from app.services.scout.router import ready_router, library_router, router as scout_router, topics_router

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
# httpx logs every request URL at INFO: search terms drawn from manuscripts,
# and Pixabay's API key, which travels in the query string.
logging.getLogger("httpx").setLevel(logging.WARNING)
logger = logging.getLogger("quietshelf.api")

# The React UI, built on a dev machine and committed (prod has no Node).
WEB_DIST = Path(__file__).resolve().parent.parent / "web" / "dist"


class RevalidateStaticFiles(StaticFiles):
    """StaticFiles that asks browsers to revalidate every asset.

    The frontend is hand-edited .jsx/.css served by filename (no content
    hashing), so a browser that heuristically caches an old copy will silently
    serve stale UI after an update. `no-cache` keeps conditional requests
    (ETag/Last-Modified) — unchanged files still return a cheap 304 — while
    guaranteeing edits are picked up immediately.
    """

    async def get_response(self, path: str, scope):  # type: ignore[override]
        response = await super().get_response(path, scope)
        response.headers["Cache-Control"] = "no-cache"
        return response


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    provider = validate_startup()
    allowance.load()
    logger.info("startup build=%s provider=%s model=%s", build_info()["label"], provider.name, config.model_name())
    nightly.start()
    topics.start()
    library.start()
    yield
    nightly.stop()
    topics.stop()
    library.stop()


app = FastAPI(title="Quiet Shelf", version=build_info()["version"], docs_url=None, redoc_url=None, lifespan=lifespan)


@app.middleware("http")
async def stamp_version(request, call_next):
    # `curl -s -D- -o /dev/null https://<site>/ | grep -i x-qs-version` answers "what's live?"
    response = await call_next(request)
    response.headers["X-QS-Version"] = build_info()["label"]
    return response

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.allowed_origins(),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-Access-Code"],
)

app.include_router(format_router)
app.include_router(blurb_router)
app.include_router(promote_router)
app.include_router(storymap_router)
app.include_router(scout_router)
app.include_router(topics_router)
app.include_router(library_router)
app.include_router(ready_router)


@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "provider": config.provider_name(),
        "services": ["format", "blurb", "promote", "storymap", "scout"],
        "version": build_info()["version"],
        "commit": build_info()["commit"],
        "build": build_info()["label"],
        "commit_date": build_info()["commit_date"],
        "text_goes_to": config.writing_services(),
        "counts_visits": bool(config.owner_code()),
    }


@app.get("/api/clear-cache")
def clear_cache() -> JSONResponse:
    """The Update button: drop this site's downloaded files. Only ever "cache":
    "storage" would erase the drafts and recordings people keep in their browser."""
    return JSONResponse({"ok": True}, headers={"Clear-Site-Data": '"cache"', "Cache-Control": "no-store"})


@app.get("/api/allowance")
def allowance_left(request: Request, _: None = Depends(require_access)) -> dict:
    """Calls left, from what the services last told us. Makes no call itself."""
    return {**allowance.snapshot(), "yours": your_allowance(request)}


class VisitIn(BaseModel):
    tab: Literal["home", "format", "blurb", "promote", "make", "storymap", "scout", "help", "about"]
    source: str = Field("", max_length=300)  # the host they came from, nothing more
    still_here: bool = False


@app.post("/api/visit", status_code=204)
def visit(body: VisitIn, request: Request, _: None = Depends(visit_guard)) -> None:
    """Counts nothing unless OWNER_CODE is set, and never the owner."""
    if not config.owner_code() or visits.is_owner(request.headers.get("x-owner-code")):
        return
    try:
        visits.record(client_ip(request), request.headers.get("user-agent", ""), body.tab, body.source, body.still_here)
    except (OSError, sqlite3.Error):
        logger.exception("visit_not_counted")  # never the visitor's problem


@app.get("/api/visits")
def visits_seen(_: None = Depends(require_owner)) -> JSONResponse:
    return JSONResponse({**visits.summary(), "picks": library.picks()}, headers={"Cache-Control": "no-store"})


FEEDBACK_FILE = Path(__file__).resolve().parent.parent / "feedback.jsonl"
_feedback_lock = threading.Lock()  # two messages at once must not write over each other


class FeedbackIn(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)


@app.post("/api/feedback")
def submit_feedback(body: FeedbackIn, _: None = Depends(small_guard)) -> dict:
    """Append a suggestion/bug report to a local file. No email involved at
    all — nothing to expose, nothing to configure, just a file the person
    running the server reads. Same access guard as the four tools."""
    entry = {"ts": datetime.datetime.utcnow().isoformat() + "Z", "message": body.message.strip()}
    try:
        with _feedback_lock, FEEDBACK_FILE.open("a", encoding="utf-8") as f:
            f.write(json.dumps(entry) + "\n")
    except OSError:
        logger.exception("feedback_write_failed")
        raise HTTPException(status_code=500, detail="Couldn't save that just now.")
    return {"ok": True}


@app.get("/api/practice")
def practice_seen(_: None = Depends(require_owner)) -> JSONResponse:
    """What the nightly practice openings keep getting wrong, for the owner's part of About."""
    return JSONResponse(practice.seen(), headers={"Cache-Control": "no-store"})


@app.get("/api/feedback")
def read_feedback(_: None = Depends(require_owner)) -> JSONResponse:
    """The latest messages, newest first, for the owner's part of About."""
    found = []
    try:
        lines = FEEDBACK_FILE.read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        lines = []
    for line in reversed(lines):
        try:
            entry = json.loads(line)
            found.append({"ts": str(entry["ts"]), "message": str(entry["message"])})
        except (ValueError, KeyError, TypeError):
            continue  # one bad line must not hide the rest
        if len(found) == 200:
            break
    return JSONResponse({"feedback": found}, headers={"Cache-Control": "no-store"})


if (WEB_DIST / "assets").is_dir():
    app.mount("/assets", RevalidateStaticFiles(directory=WEB_DIST / "assets"), name="assets")


@app.get("/", include_in_schema=False, response_model=None)
def index() -> FileResponse | JSONResponse:
    react_index = WEB_DIST / "index.html"
    if react_index.is_file():
        return FileResponse(react_index, headers={"Cache-Control": "no-cache"})
    # deploy.sh refuses a tree like this, so reaching here means a hand-made
    # checkout. Say what is wrong instead of a blank page; the API still works.
    logger.error("web/dist missing - no UI to serve")
    return JSONResponse(
        {"status": "no-ui", "message": "The UI isn't built. Run: python tools/web_build.py - the API is up, see /api/health"},
        status_code=503,
    )


@app.get("/classic", include_in_schema=False)
def classic() -> RedirectResponse:
    """The classic UI retired in 1.3.1; old bookmarks land on the app."""
    return RedirectResponse("/", status_code=307)
