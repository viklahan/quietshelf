"""Auto-format typography: curled quotes, em-dashes and ellipses, only when the writer asks.

Works on the parsed book, so Word, RTF and text files are treated alike, and a quote keeps its
side across italics. Code is left alone.
"""
from __future__ import annotations

import re
from typing import Any

_FRESH = {"Para", "Plain", "Header"}
_GAPS = {"Space", "SoftBreak", "LineBreak"}
_LEAVE = {"Code", "CodeBlock", "Math", "RawInline", "RawBlock"}
# A word that has lost its start takes an apostrophe, not an opening quote.
_CLIPPED = re.compile(r"(?:\d|(?:tis|twas|til|em|cause|bout|round|nother)\b)", re.IGNORECASE)


def _text(text: str, before: str) -> str:
    text = re.sub(r"(?<!-)-{2,3}(?!-)", "\u2014", text)
    text = re.sub(r"(?<!\.)\.{3}(?!\.)", "\u2026", text)
    out: list[str] = []
    for i, ch in enumerate(text):
        if ch in "\"'":
            prev = out[-1] if out else before
            rest = text[i + 1:]
            opens = prev.isspace() or prev in "([{\u201c\u2018" or (prev in "\u2014\u2013-" and rest[:1].isalnum())
            if ch == '"':
                ch = "\u201c" if opens else "\u201d"
            else:
                ch = "\u2018" if opens and not _CLIPPED.match(rest) else "\u2019"
        out.append(ch)
    return "".join(out)


def apply(blocks: list[Any]) -> None:
    """Change the parsed blocks in place."""
    before = " "

    def visit(node: Any) -> None:
        nonlocal before
        if isinstance(node, list):
            for item in node:
                visit(item)
        elif isinstance(node, dict):
            kind = node.get("t")
            if kind in _LEAVE:
                before = "x"
            elif kind in _GAPS:
                before = " "
            elif kind == "Str":
                node["c"] = _text(node["c"], before)
                before = node["c"][-1:] or before
            else:
                if kind in _FRESH:
                    before = " "
                visit(node.get("c"))

    visit(blocks)
