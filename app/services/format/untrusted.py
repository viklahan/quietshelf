"""Read an uploaded manuscript without letting it reach the server's files.

Pandoc's EPUB writer opens every image and stylesheet a document names, so the
upload is handled in two steps: pandoc parses it with --sandbox (no file or
network access), then the parsed book is cleaned here, so the writer only ever
sees pictures that came out of the uploaded DOCX itself.
"""
from __future__ import annotations

import json
import re
import zipfile
from pathlib import Path
from typing import Any

import pypandoc

from app.services.format import plain, typography

# The only metadata a manuscript may set. Pandoc also takes stylesheets, cover
# and font paths from metadata, so everything else is dropped.
_META_KEYS = ("title", "subtitle", "author", "date", "abstract")
# Raw HTML that carries no attributes and therefore no paths.
_PLAIN_TAG = re.compile(r"</?(?:i|b|em|strong|u|s|sub|sup|small|br|hr)\s*/?>", re.IGNORECASE)
_IMAGE_TYPES = {
    ".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".bmp", ".tif", ".tiff", ".emf", ".wmf",
}
MAX_PICTURE_BYTES = 200 * 1024 * 1024


class _Pictures:
    """Copies pictures out of the uploaded DOCX under names we choose."""

    def __init__(self, source: Path, workdir: Path, enabled: bool) -> None:
        self._source = source
        self._dir = workdir / "pictures"
        self._enabled = enabled
        self._done: dict[str, str | None] = {}
        self._bytes = 0

    def path_for(self, target: str) -> str | None:
        if not self._enabled:
            return None
        if target not in self._done:
            self._done[target] = self._extract(target)
        return self._done[target]

    def _extract(self, target: str) -> str | None:
        ext = Path(target).suffix.lower()
        if not target.startswith("media/") or ext not in _IMAGE_TYPES:
            return None
        with zipfile.ZipFile(self._source) as zf:
            try:
                info = zf.getinfo(f"word/{target}")
            except KeyError:
                return None
            self._bytes += info.file_size
            if self._bytes > MAX_PICTURE_BYTES:
                raise ValueError("pictures in the manuscript are too large")
            data = zf.read(info)
        self._dir.mkdir(exist_ok=True)
        out = self._dir / f"picture{len(self._done)}{ext}"
        out.write_bytes(data)
        return out.as_posix()


def _clean(node: Any, pictures: _Pictures) -> Any:
    if isinstance(node, dict):
        return {k: _clean(v, pictures) for k, v in node.items()}
    if not isinstance(node, list):
        return node
    out: list[Any] = []
    for item in node:
        kind = item.get("t") if isinstance(item, dict) else None
        if kind in ("RawInline", "RawBlock"):
            fmt, raw = item["c"]
            if fmt.startswith("html") and _PLAIN_TAG.fullmatch(raw.strip()):
                out.append(item)
        elif kind == "Image":
            attr, alt, (target, title) = item["c"]
            alt = _clean(alt, pictures)
            path = pictures.path_for(target)
            if path:
                out.append({"t": "Image", "c": [attr, alt, [path, title]]})
            else:
                out.extend(alt)  # keep the words, drop the reference
        else:
            out.append(_clean(item, pictures))
    return out


def read_manuscript(
    source: Path | list, pandoc_format: str, workdir: Path, defaults: dict[str, str], auto_typography: bool = False
) -> Path:
    """Parse `source` safely; return a pandoc JSON file for the EPUB writer.

    `defaults` (what the writer typed) is stored as plain text, never parsed as
    markdown or YAML. It wins over a title set in the manuscript, because it is
    what the page shows and what the cover says.
    """
    if isinstance(source, list):
        parsed = {**json.loads(pypandoc.convert_text("", to="json", format="markdown")), "blocks": source}
    else:
        parsed = json.loads(
            pypandoc.convert_file(str(source), to="json", format=pandoc_format, extra_args=["--sandbox"])
        )
    pictures = _Pictures(source if isinstance(source, Path) else workdir, workdir, enabled=pandoc_format == "docx")
    found = parsed.get("meta", {})
    meta: dict[str, Any] = {k: _clean(found[k], pictures) for k in _META_KEYS if k in found}
    meta.update({k: {"t": "MetaString", "c": " ".join(v.split())} for k, v in defaults.items()})
    parsed["meta"] = meta
    parsed["blocks"] = plain.lift_headings(plain.mark_chapters(_clean(parsed["blocks"], pictures)))
    if auto_typography:
        typography.apply(parsed["blocks"])
    out = workdir / "book.json"
    out.write_text(json.dumps(parsed), encoding="utf-8")
    return out
