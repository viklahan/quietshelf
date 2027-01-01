"""Format endpoints: POST /api/format (returns .epub), GET /api/format/themes."""
from __future__ import annotations

import logging
import shutil
import tempfile
from pathlib import Path
from urllib.parse import urljoin, urlsplit

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from starlette.background import BackgroundTask

from app import config
from app.deps import aside_guard, small_guard
from app.ingest import UnsupportedFormat as UnreadableFile
from app.ingest import extract_text
from app.offload import run_ai, run_file
from app.services.format.converter import (
    EpubValidationError,
    UnsupportedFormat,
    convert_to_epub,
)
from app.services.format.cover import BadCover
from app.services.format.cover_suggestions import get_cover_suggestions
from app.services.format.models import Theme, ThemeInfo, ThemeList
from app.services.format.themes import THEMES, get_theme

logger = logging.getLogger("quietshelf.format")

router = APIRouter(prefix="/api/format", tags=["format"])

# --- Cover-image proxy hardening -------------------------------------------
# The proxy exists so the browser can embed a stock photo in an EPUB without
# CORS trouble. It must never become a way to fetch arbitrary URLs from the
# server, or to serve arbitrary content from our origin.
_COVER_HOSTS = (
    "images.unsplash.com",
    "plus.unsplash.com",
    "images.pexels.com",
    "cdn.pixabay.com",
    "pixabay.com",
)
_COVER_TYPES = {"image/jpeg", "image/png", "image/webp"}
COVER_IMAGE_MAX_BYTES = 15 * 1024 * 1024
_COVER_MAX_REDIRECTS = 3


def _trusted_cover_url(url: str) -> bool:
    """https, no credentials, no explicit port, hostname on the allowlist."""
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return False
    host = (parts.hostname or "").lower()
    if parts.scheme != "https" or parts.username or parts.password or port not in (None, 443):
        return False
    return any(host == h or host.endswith("." + h) for h in _COVER_HOSTS)


def _image_client() -> httpx.AsyncClient:
    # Redirects are followed by hand so every hop is re-checked against the
    # allowlist. Tests replace this factory with a mock transport.
    return httpx.AsyncClient(timeout=20.0, follow_redirects=False)


class _CoverFetchError(Exception):
    pass


async def _fetch_trusted_cover(url: str) -> tuple[bytes, str]:
    async with _image_client() as client:
        for _ in range(_COVER_MAX_REDIRECTS + 1):
            if not _trusted_cover_url(url):
                raise _CoverFetchError(f"untrusted hop {url[:80]}")
            async with client.stream("GET", url) as resp:
                if resp.is_redirect:
                    url = urljoin(url, resp.headers.get("location", ""))
                    continue
                if resp.status_code != 200:
                    raise _CoverFetchError(f"status {resp.status_code}")
                ct = resp.headers.get("content-type", "").split(";")[0].strip().lower()
                if ct not in _COVER_TYPES:
                    raise _CoverFetchError(f"content-type {ct!r}")
                declared = resp.headers.get("content-length")
                if declared and declared.isdigit() and int(declared) > COVER_IMAGE_MAX_BYTES:
                    raise _CoverFetchError("too large (declared)")
                body = bytearray()
                async for chunk in resp.aiter_bytes():
                    body.extend(chunk)
                    if len(body) > COVER_IMAGE_MAX_BYTES:
                        raise _CoverFetchError("too large")
                return bytes(body), ct
        raise _CoverFetchError("too many redirects")


@router.get("/themes", response_model=ThemeList)
def list_themes() -> ThemeList:
    return ThemeList(
        themes=[
            ThemeInfo(id=spec.id, display_name=spec.display_name, description=spec.description)
            for spec in THEMES.values()
        ]
    )


@router.post("/cover-suggestions")
async def cover_suggestions(
    title: str = Form(...),
    passage: str = Form(""),
    n: int = Form(3),
    exact: bool = Form(False),
    page: int = Form(1),
    file: UploadFile | None = File(None),
    _: None = Depends(aside_guard),
):
    """Extract visual themes from the story and return n photo candidates
    from the image waterfall (Unsplash → Pexels → Pixabay). The writer
    picks one; the chosen photo URL is then passed back in the format call.
    Returns an empty list when no image APIs are configured — never 500.
    """
    n = max(1, min(12, n))
    if file is not None and not passage:  # Word and RTF can only be read here
        raw = await file.read()
        if len(raw) <= config.max_upload_mb() * 1024 * 1024:
            try:
                passage = (await run_file(extract_text, raw, Path(file.filename or "").suffix.lower()))[:6000]
            except UnreadableFile:
                passage = ""  # the title alone still finds something
    suggestions = await run_ai(
        get_cover_suggestions, title=title, passage=passage, n=n, exact=exact, page=max(1, min(20, page))
    )
    return {"suggestions": suggestions}


@router.post("/fetch-cover-image")
async def fetch_cover_image(
    url: str = Form(...),
    _: None = Depends(small_guard),
):
    """Download a chosen photo from a trusted image host and return it as
    bytes so the EPUB compiler can embed it without CORS issues.
    Only https Unsplash, Pexels, and Pixabay URLs are accepted, every redirect
    hop is re-checked, and only JPEG/PNG/WebP up to COVER_IMAGE_MAX_BYTES
    comes back - served as that image type with nosniff.
    """
    if not _trusted_cover_url(url):
        raise HTTPException(status_code=422, detail="Image URL is not from a trusted source.")
    try:
        content, ct = await _fetch_trusted_cover(url)
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="Image fetch timed out.")
    except _CoverFetchError as exc:
        logger.warning("cover_image_refused url=%s reason=%s", url[:80], exc)
        raise HTTPException(status_code=502, detail="Could not fetch the image.")
    except Exception:  # noqa: BLE001
        logger.exception("cover_image_fetch_failed url=%s", url[:80])
        raise HTTPException(status_code=502, detail="Could not fetch the image.")
    return Response(content=content, media_type=ct,
                    headers={"X-Content-Type-Options": "nosniff"})


def _safe_stem(title: str) -> str:
    keep = "".join(c if c.isalnum() or c in " -_" else "" for c in title).strip()
    return (keep or "book").replace(" ", "_")[:60]


def _cleanup(workdir: Path) -> None:
    shutil.rmtree(workdir, ignore_errors=True)


@router.post("")
async def format_manuscript(
    request: Request,
    file: UploadFile = File(...),
    title: str = Form(...),
    # Default instead of required: FastAPI turns an empty form value for a
    # required field into a 422; an empty author should fall back, not fail.
    author: str = Form(""),
    subtitle: str = Form(""),
    auto_typography: bool = Form(False),
    # True for a suggested photo, which has no words on it yet; an uploaded cover has its own.
    cover_title: bool = Form(False),
    theme: Theme = Form(...),
    cover_image: UploadFile | None = File(None),
    # Generated-cover look; plain strings on purpose - unknown values fall
    # back to quiet + ink inside cover.py, never a 422.
    cover_style: str | None = Form(None),
    cover_accent: str | None = Form(None),
    _: None = Depends(small_guard),
):
    get_theme(theme)  # validates enum membership
    author = author.strip() or "Unknown Author"

    raw = await file.read()
    max_bytes = config.max_upload_mb() * 1024 * 1024
    if len(raw) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File is larger than the {config.max_upload_mb()} MB limit.",
        )

    suffix = Path(file.filename or "upload").suffix.lower()
    workdir = Path(tempfile.mkdtemp(prefix="quietshelf_req_"))
    src = workdir / f"source{suffix}"
    src.write_bytes(raw)

    cover_bytes = await cover_image.read() if cover_image is not None else None
    if cover_bytes and len(cover_bytes) > COVER_IMAGE_MAX_BYTES:
        _cleanup(workdir)
        raise HTTPException(status_code=413, detail="That cover picture is larger than 15 MB.")
    out = workdir / f"{_safe_stem(title)}.epub"

    try:
        await run_file(
            convert_to_epub,
            source=src, out_path=out, title=title, author=author,
            theme=theme, cover_image=cover_bytes,
            cover_style=cover_style, cover_accent=cover_accent,
            subtitle=subtitle, auto_typography=auto_typography, cover_title=cover_title,
        )
    except UnsupportedFormat as exc:
        _cleanup(workdir)
        return JSONResponse(status_code=415, content={"error": "unsupported_format", "message": str(exc)})
    except BadCover as exc:
        _cleanup(workdir)
        return JSONResponse(status_code=415, content={"error": "bad_cover", "message": str(exc)})
    except EpubValidationError:
        _cleanup(workdir)
        logger.error("epub_validation_failed theme=%s", theme.value)
        return JSONResponse(
            status_code=502,
            content={
                "error": "conversion_failed",
                "message": "We couldn't build a valid EPUB from that file. Try a DOCX export.",
            },
        )
    except Exception:
        # pandoc/Pillow/IO failures - clean up and stay friendly, never a raw trace.
        _cleanup(workdir)
        logger.exception("format_failed theme=%s", theme.value)
        return JSONResponse(
            status_code=502,
            content={
                "error": "conversion_failed",
                "message": "Something went wrong converting that file. Try a DOCX export.",
            },
        )

    logger.info("format_complete theme=%s size_bytes=%d", theme.value, out.stat().st_size)

    # Stream the file, then clean up the whole request workdir.
    return FileResponse(
        out,
        media_type="application/epub+zip",
        filename=out.name,
        background=BackgroundTask(_cleanup, workdir),
    )
