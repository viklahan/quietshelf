"""Turn a plain-text manuscript into pandoc's blocks, word for word.

Plain text is not markdown: read that way, an indented paragraph becomes code, "1986. That was the
year." a list, and a line of a poem runs into the next. Only a few marks mean anything here: chapter
headings, *italics* and **bold**, simple tags like <i>, and a line of its own such as *** or ---.
"""
from __future__ import annotations

import re
from bisect import bisect_right
from typing import Any

_ONES = "one|two|three|four|five|six|seven|eight|nine"
_TEENS = "ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen"
_TENS = "twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety"
_ORDINAL = "first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|final"
_ROMAN = r"(?=[ivxlc])(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})|c{1,2}"
_NUMBER = rf"(?:\d{{1,4}}|(?:{_TENS})(?:[\s-](?:{_ONES}))?|{_TEENS}|{_ONES}|{_ROMAN})"
# A number must follow, so "Part of me wanted to leave." stays a sentence. After the number comes
# nothing, a mark and a title, or a title that starts with a capital or a quote.
_CHAPTER = re.compile(
    rf"(?i:(?:chapter|ch\.?|part|book)\s+(?:the\s+(?:{_ORDINAL})|{_NUMBER}))(?P<rest>\s*[:.\u2013\u2014-]\s*.*|\s+[A-Z0-9\"'\u201c\u2018].*)?"
    r"|(?i:prologue|epilogue|introduction|preface|afterword|interlude|coda|foreword"
    r"|acknowledge?ments?|dedication)(?:\s*:.*|\.)?"
)
_BREAK = re.compile(r"(?:[*\u2042]\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,}|\u2042")


def is_chapter(line: str) -> bool:
    line = line.strip()
    found = _CHAPTER.fullmatch(line) if 0 < len(line) <= 100 else None
    if not found:
        return False
    rest = (found.group("rest") or "").strip()
    # "Part One Was the hard part, she thought." is prose; "Chapter 4. Sky" is not.
    return not (rest and rest[0] not in ":.-\u2013\u2014" and rest[-1] in ".,;")


_TAGS = {"i": "Emph", "em": "Emph", "b": "Strong", "strong": "Strong", "u": "Underline", "s": "Strikeout",
         "sub": "Subscript", "sup": "Superscript"}
_TOKEN = re.compile(r"\*+|_|<(/?)(i|em|b|strong|u|s|sub|sup)>|<br[ \t]*/?>")


def _words(text: str) -> list[Any]:
    out: list[Any] = []
    for piece in re.split(r"(\n|[ \t]+)", text):
        if piece == "\n":
            out.append({"t": "LineBreak"})
        elif piece and not piece.strip(" \t"):
            out.append({"t": "Space"})
        elif piece:
            out.append({"t": "Str", "c": piece})
    return out


def _mark(text: str, m: re.Match[str]) -> tuple[str, bool, bool]:
    """A token as (kind, can open, can close)."""
    token = m[0]
    if token[0] == "<":
        return (m[2], not m[1], bool(m[1])) if m[2] else ("br", True, True)
    before, after = text[m.start() - 1 : m.start()], text[m.end() : m.end() + 1]
    if len(token) > 3 or before == "_" == token or after == "_" == token:
        return token, False, False
    word_before, word_after = (bool(re.match(r"\w", c)) for c in (before, after))
    return token, not word_before and bool(after.strip()), not word_after and bool(before.strip())


def inlines(text: str) -> list[Any]:
    """Pairs each opening mark with the next closing one. Closers are looked up, never searched
    for again from every opener, so a file full of stray marks costs no more than any other."""
    marks = [(m.start(), m.end(), *_mark(text, m)) for m in _TOKEN.finditer(text)]
    closers: dict[str, list[int]] = {}
    ends: dict[int, int] = {}
    for start, end, kind, _opens, closes in marks:
        ends[start] = end
        if closes or kind == "_":  # _ never reaches past the next _
            closers.setdefault(kind, []).append(start)
    shuts = {start for start, _end, _kind, _opens, closes in marks if closes}
    out: list[Any] = []
    at = 0
    for start, end, kind, opens, _closes in marks:
        if start < at or not opens:
            continue
        if kind == "br":
            out += [*_words(text[at:start]), {"t": "LineBreak"}]
            at = end
            continue
        found = closers.get(kind, [])
        k = bisect_right(found, end)
        if k == len(found) or found[k] not in shuts:
            continue
        inner = inlines(text[end : found[k]])
        out += _words(text[at:start])
        at = ends[found[k]]
        if kind[0] == "*":
            if len(kind) > 1:
                inner = [{"t": "Strong", "c": inner}]
            out += [{"t": "Emph", "c": inner}] if len(kind) != 2 else inner
        else:
            out.append({"t": _TAGS.get(kind, "Emph"), "c": inner})
    return out + _words(text[at:])


def _paragraphs(lines: list[str]) -> list[str]:
    """One run of lines with no gap between them: one paragraph, several, or a verse?"""
    bare = [line.strip() for line in lines]
    if len(lines) == 1:
        return bare
    indented = [line[:1] in " \t\u3000" for line in lines]
    if any(indented[1:]) and not all(indented):  # each indent starts a paragraph
        out = [[bare[0]]]
        for text, new in zip(bare[1:], indented[1:]):
            if new:
                out.append([text])
            else:
                out[-1].append(text)
        return [" ".join(part) for part in out]
    sizes = [len(text) for text in bare]
    if max(sizes) > 100:  # nobody wraps that wide by hand: a line is a paragraph
        return bare
    # Wrapped to a width, as old editors do: long lines that break mid-sentence.
    if min(sizes[:-1]) >= 40 and sum(text[:1].islower() for text in bare[1:]) * 3 >= len(bare) - 1:
        return [" ".join(bare)]
    return ["\n".join(bare)]  # a verse, a letter, an address: the lines are meant


def blocks(text: str) -> list[Any]:
    """`text` with its headings already marked "# " (see converter._normalise_chapters)."""
    out: list[Any] = []
    run: list[str] = []

    def flush() -> None:
        if run:
            out.extend({"t": "Para", "c": inlines(p)} for p in _paragraphs(run))
            run.clear()

    for line in text.splitlines():
        bare = line.strip()
        if not bare:
            flush()
        elif bare.startswith("# "):
            flush()
            out.append(heading(inlines(bare[2:].strip()), len(out)))
        elif _BREAK.fullmatch(bare):
            flush()
            out.append({"t": "HorizontalRule"})
        else:
            run.append(line)
    flush()
    return out


def heading(content: list[Any], n: int) -> dict[str, Any]:
    return {"t": "Header", "c": [1, [f"part-{n}", [], []], content]}


def _plain(node: Any) -> str:
    if isinstance(node, list):
        return "".join(_plain(x) for x in node)
    if not isinstance(node, dict):
        return ""
    kind = node.get("t")
    if kind == "Str":
        return node["c"]
    return " " if kind in ("Space", "SoftBreak", "LineBreak") else _plain(node.get("c"))


def mark_chapters(found: list[Any]) -> list[Any]:
    """A Word or RTF book whose chapters were only typed, never styled as headings."""
    if any(b.get("t") == "Header" for b in found):
        return found
    return [heading(b["c"], n) if b.get("t") == "Para" and is_chapter(_plain(b["c"])) else b for n, b in enumerate(found)]


def lift_headings(found: list[Any]) -> list[Any]:
    """Books start a new page at the top level, so the highest heading used becomes the top one."""
    levels = [b["c"][0] for b in found if b.get("t") == "Header"]
    for b in found:
        if b.get("t") == "Header":
            b["c"][0] -= min(levels) - 1
    return found
