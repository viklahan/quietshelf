"""Did a page change without its guides being looked at?

Help, the Tour, the tooltips and About describe the pages in words, and nothing breaks when a page
moves on without them. So the words a visitor sees on each page are kept in
tests/guide_reviewed.json. When they change, the tests fail until somebody has read the guides.

    python tools/guide_check.py                    what changed
    python tools/guide_check.py --reviewed scout   the guides for Scout are right; keep its words
    python tools/guide_check.py --reviewed all
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web" / "src"
REVIEWED = ROOT / "tests" / "guide_reviewed.json"
PAGES = {
    "home": ["pages/HomePage.tsx", "components/ServiceGlobe.tsx"],
    "format": ["pages/FormatPage.tsx"],
    "blurb": ["pages/BlurbPage.tsx"],
    "scout": ["pages/ScoutPage.tsx", "components/TopicsOfTheWeek.tsx", "components/MoodNow.tsx", "components/ScriptDrop.tsx"],
    "promote": ["pages/make/*.tsx", "pages/ThumbnailStudio.tsx", "components/VoicePicker.tsx", "components/FootagePicks.tsx",
                "components/VideoPreview.tsx", "components/ScriptDrop.tsx", "make/flowState.ts", "videoOptions.ts"],
    "storymap": ["pages/StoryMapPage.tsx", "components/ImaginedOpening.tsx"],
    "about": ["pages/AboutPage.tsx", "components/AllowanceMeter.tsx", "components/VisitorPanel.tsx", "components/PracticeNotes.tsx"],
}
_BETWEEN_TAGS = re.compile(r"(?<![=\-])>([^<>{}]+)<")
_NAMED = re.compile(r"\b(?:aria-label|placeholder|title|label|text|name|note|line|alt|tip)(?:=|: )(?:\{?`([^`]+)`|\"([^\"]+)\"|'((?:[^'\\]|\\.)+)')")
_EITHER = re.compile(r"[?:] '((?:[^'\\\n]|\\.)*[A-Z](?:[^'\\\n]|\\.)*)'")  # {busy ? 'Stop' : 'Play'}
_CODE = re.compile(r"=>|&&|\|\||===|[^a-z’.];\s|\w\.\w+;\s|\bconst\b|\breturn\b|\? ?\(|^[):;(]|^[a-z]+(?:-[a-z]+)+$")


def words(page: str) -> list[str]:
    """What a visitor can read or hear on the page. Not perfect, and it need not be: only steady."""
    found: set[str] = set()
    for pattern in PAGES[page]:
        for file in sorted(WEB.glob(pattern)):
            # Not the one in "image/*", which opens nothing.
            text = re.sub(r"(?<!\w)/\*.*?\*/", "", file.read_text(encoding="utf-8"), flags=re.S)
            for m in [*_BETWEEN_TAGS.finditer(text), *_NAMED.finditer(text), *_EITHER.finditer(text)]:
                said = re.sub(r"\s+", " ", next(g for g in m.groups() if g)).strip()
                if re.search(r"[A-Za-z]{2}", said) and not _CODE.search(said):
                    found.add(said)
    return sorted(found)


def changes() -> dict[str, tuple[list[str], list[str]]]:
    """Page -> (new words, words that went), for pages that differ from the last review."""
    kept = json.loads(REVIEWED.read_text(encoding="utf-8")) if REVIEWED.exists() else {}
    out = {}
    for page in PAGES:
        now, then = set(words(page)), set(kept.get(page, []))
        if now != then:
            out[page] = (sorted(now - then), sorted(then - now))
    return out


def report() -> str:
    lines = []
    for page, (new, gone) in changes().items():
        lines.append(f"{page} changed:")
        lines += [f"  + {w}" for w in new] + [f"  - {w}" for w in gone]
        lines.append(f"  Read what Help (and its pictures), the Tour, the tooltips and About say about {page}, and fix what is no longer true.")
        lines.append(f"  Then: python tools/guide_check.py --reviewed {page}")
    return "\n".join(lines)


def main(args: list[str]) -> int:
    if args[:1] == ["--reviewed"] and len(args) == 2 and (args[1] == "all" or args[1] in PAGES):
        kept = json.loads(REVIEWED.read_text(encoding="utf-8")) if REVIEWED.exists() else {}
        for page in PAGES if args[1] == "all" else [args[1]]:
            kept[page] = words(page)
        REVIEWED.write_text(json.dumps(kept, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
        return 0
    if args:
        print(__doc__)
        return 2
    sys.stdout.reconfigure(encoding="utf-8")
    print(report() or "Every page has the words its guides were last read against.")
    return 1 if changes() else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
