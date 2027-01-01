"""EPUB conversion pipeline. Pandoc (bundled via pypandoc_binary) does the
heavy lifting; we add theme CSS, embedded fonts, metadata, cover, copyright
page, and a structural validity check. Temp files are always cleaned up.

Word, RTF and Markdown are read by pandoc. Plain text is not markdown, so plain.py
builds its paragraphs itself, word for word. Logs carry counts/theme only, never
manuscript content.
"""
from __future__ import annotations

import datetime
import logging
import re
import shutil
import tempfile
import uuid
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

import pypandoc

from app.services.format import plain
from app.services.format.cover import generate_cover, own_cover, photo_cover
from app.services.format.models import Theme
from app.services.format.themes import get_theme
from app.services.format.untrusted import read_manuscript
from app.textfile import decode

logger = logging.getLogger("quietshelf.format")

SUPPORTED = {".docx", ".rtf", ".txt", ".md", ".markdown"}
# Without "-smart" pandoc curls quotes and turns -- into a dash whether or not the writer asked.
AS_TYPED = "markdown-smart"


class UnsupportedFormat(Exception):
    """The uploaded file is not a DOCX, RTF, TXT or Markdown."""


class EpubValidationError(Exception):
    """The produced file is not a well-formed EPUB."""


def _normalise_chapters(text: str) -> str:
    """Promote chapter headings to markdown H1 so Pandoc splits on them.

    Patterns handled:
    - CHAPTER ONE / Chapter 7 / chapter i / Ch. 3 (with optional subtitle)
    - Part I / PART TWO
    - Prologue / Epilogue / Introduction / Preface / Afterword etc.
    - ## H2 or ### H3 headings promoted to H1
    - Existing # H1 headings passed through unchanged

    Each detected heading gets a blank line before and after so Pandoc
    never runs heading text into adjacent prose. Consecutive blank lines
    are collapsed to one.
    """
    lines = text.splitlines()
    out: list[str] = []

    def ensure_blank_before() -> None:
        if out and out[-1] != '':
            out.append('')

    for raw in lines:
        stripped = raw.strip()

        # Already H1 — keep exactly, but ensure blank lines around it
        if re.match(r'^#\s+', stripped):
            ensure_blank_before()
            out.append(stripped)
            out.append('')
            continue

        # H2 / H3 — extract the heading text, promote to H1
        m = re.match(r'^#{2,3}\s+(.+)', stripped)
        if m:
            ensure_blank_before()
            out.append(f'# {m.group(1).strip()}')
            out.append('')
            continue

        # Plain-text chapter heading
        if plain.is_chapter(stripped):
            ensure_blank_before()
            out.append(f'# {stripped}')
            out.append('')
            continue

        # Blank line — collapse consecutive blanks to one
        if stripped == '':
            if out and out[-1] != '':
                out.append('')
            continue

        out.append(raw)

    while out and out[-1] == '':
        out.pop()
    return '\n'.join(out) + '\n'


def _read(source: Path, workdir: Path) -> tuple[Path | list, str]:
    """(what to read, how): a file for pandoc, or the blocks of a plain-text book, already built."""
    ext = source.suffix.lower()
    if ext == ".docx":
        return source, "docx"
    text = decode(source.read_bytes())
    if ext == ".txt":
        return plain.blocks(_normalise_chapters(text)), "plain"
    clean = workdir / f"source{ext}"
    if ext == ".rtf":
        # RTF is ASCII by rule; a raw letter above that is spelled out so pandoc can read it.
        clean.write_text("".join(c if ord(c) < 128 else "".join(f"\\u{u}?" for u in _utf16(c)) for c in text), encoding="ascii")
        return clean, "rtf"
    clean.write_text(text, encoding="utf-8")
    return clean, AS_TYPED


def _utf16(char: str) -> list[int]:
    raw = char.encode("utf-16-le")
    return [int.from_bytes(raw[i : i + 2], "little", signed=True) for i in range(0, len(raw), 2)]


def validate_epub(path: Path) -> None:
    """Structural check: valid zip, correct stored mimetype, parseable
    container.xml and OPF. (Lightweight - not full epubcheck.)"""
    if not zipfile.is_zipfile(path):
        raise EpubValidationError("Output is not a valid EPUB (not a zip archive).")
    with zipfile.ZipFile(path) as zf:
        names = zf.namelist()
        if "mimetype" not in names or zf.read("mimetype") != b"application/epub+zip":
            raise EpubValidationError("EPUB mimetype entry is missing or wrong.")
        container = "META-INF/container.xml"
        if container not in names:
            raise EpubValidationError("EPUB is missing META-INF/container.xml.")
        try:
            root = ET.fromstring(zf.read(container))
        except ET.ParseError as exc:
            raise EpubValidationError("EPUB container.xml is not valid XML.") from exc
        ns = {"c": "urn:oasis:names:tc:opendocument:xmlns:container"}
        rootfile = root.find(".//c:rootfile", ns)
        if rootfile is None:
            raise EpubValidationError("EPUB container.xml has no rootfile.")
        opf_path = rootfile.get("full-path")
        if not opf_path or opf_path not in names:
            raise EpubValidationError("EPUB OPF file is missing.")
        try:
            ET.fromstring(zf.read(opf_path))
        except ET.ParseError as exc:
            raise EpubValidationError("EPUB OPF is not valid XML.") from exc


def convert_to_epub(
    *,
    source: Path,
    out_path: Path,
    title: str,
    author: str,
    theme: Theme,
    cover_image: bytes | None = None,
    cover_style: str | None = None,
    cover_accent: str | None = None,
    subtitle: str = "",
    cover_title: bool = False,
    auto_typography: bool = False,
) -> Path:
    """Convert a manuscript to a themed, validated EPUB at out_path."""
    if source.suffix.lower() not in SUPPORTED:
        raise UnsupportedFormat(
            f"Unsupported file type '{source.suffix}'. Upload a Word (.docx), RTF, plain text, or Markdown file."
        )
    spec = get_theme(theme)
    year = datetime.date.today().year
    workdir = Path(tempfile.mkdtemp(prefix="quietshelf_"))
    try:
        manuscript, pandoc_fmt = _read(source, workdir)

        # Cover: supplied bytes, else generated typographic PNG.
        if cover_image and cover_title:
            picture, kind = photo_cover(cover_image, title, author, theme), "jpg"
        elif cover_image:
            picture, kind = own_cover(cover_image)
        else:
            picture, kind = generate_cover(title, author, theme, style=cover_style, accent=cover_accent), "png"
        cover_path = workdir / f"cover.{kind}"
        cover_path.write_bytes(picture)

        # The upload is untrusted: see untrusted.py for what this keeps out.
        # A typed apostrophe becomes a typeset one on the title page.
        typed_title, typed_author, typed_subtitle = (
            re.sub(r"(?<=\w)'(?=\w)", "\u2019", v) for v in (title, author, subtitle.strip())
        )
        book = read_manuscript(manuscript, pandoc_fmt, workdir, {
            "title": typed_title,
            "author": typed_author,
            **({"subtitle": typed_subtitle} if typed_subtitle else {}),
            "lang": "en",
            "identifier": f"urn:uuid:{uuid.uuid4()}",
            "date": str(year),
            "rights": f"Copyright © {year} {typed_author}. All rights reserved.",
        }, auto_typography)

        # No injected copyright block: the rights metadata above puts the
        # copyright line on pandoc's title page. --include-before-body would
        # glue it into the first chapter file instead (mid-page chapter one,
        # duplicated rights, drop cap on the word "Copyright").
        extra_args = [
            "--standalone",
            "--toc",
            "--toc-depth=2",
            "--split-level=1",
            f"--css={spec.css_path}",
            f"--epub-cover-image={cover_path}",
        ]
        for font in spec.font_paths:
            extra_args.append(f"--epub-embed-font={font}")

        pypandoc.convert_file(
            str(book),
            to="epub",
            format="json",
            outputfile=str(out_path),
            extra_args=extra_args,
        )
        validate_epub(out_path)
        logger.info(
            "format_complete theme=%s source_ext=%s size_bytes=%d",
            theme.value, source.suffix.lower(), out_path.stat().st_size,
        )
        return out_path
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
