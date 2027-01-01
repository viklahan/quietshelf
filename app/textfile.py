"""Read a text file's bytes without losing a letter.

Windows still saves .txt as cp1252 or UTF-16 in places. Reading those as UTF-8 and skipping what
doesn't fit silently drops every curly quote, dash and accent.
"""
from __future__ import annotations

import codecs


def _as_windows(err: UnicodeError) -> tuple[str, int]:
    if not isinstance(err, UnicodeDecodeError):
        raise err
    bad = err.object[err.start : err.end]
    return "".join(bytes([b]).decode("cp1252", errors="replace") for b in bad), err.end


codecs.register_error("qs_windows", _as_windows)


def decode(data: bytes) -> str:
    """UTF-8 where it is UTF-8, UTF-16 where it is that, and Windows letters for the rest."""
    if data.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        return data.decode("utf-16", errors="replace")
    head = data[:2000]
    if len(head) >= 4 and head.count(0) > len(head) * 0.3:  # UTF-16 without its marker
        return data.decode("utf-16-le" if head[1::2].count(0) > head[0::2].count(0) else "utf-16-be", errors="replace")
    return data.removeprefix(codecs.BOM_UTF8).decode("utf-8", errors="qs_windows").replace("\x00", "")
