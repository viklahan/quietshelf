"""Help, the Tour, the tooltips and About must keep up with the pages they describe.

Facts they quote are checked against the code. Wording can't be, so a page whose words changed
fails here until somebody has read its guides (see tools/guide_check.py).
"""
import json
import re
import sys
from pathlib import Path

import pytest

from app.services.format.themes import THEMES

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web" / "src"
sys.path.insert(0, str(ROOT / "tools"))
import guide_check  # noqa: E402

STUDIOS = {"format", "blurb", "scout", "promote", "storymap"}


def read(name):
    return (WEB / name).read_text(encoding="utf-8")


HELP = read("pages/HelpPage.tsx")
GUIDES = HELP.split("const STUDIO_GUIDES", 1)[1].split("const API_EXAMPLES", 1)[0]
TOUR = read("components/SpotlightTour.tsx").split("const TOUR_STEPS", 1)[1].split("\n];", 1)[0]


def guide(studio):
    return re.search(rf"id: '{studio}',\n.*?\n  \}},", GUIDES, re.S).group(0)


def tour(studio):
    return re.search(rf"id: '{studio}',\n.*?\n  \}},", TOUR, re.S).group(0)


def test_nobody_changed_a_page_without_reading_its_guides():
    assert not guide_check.changes(), "\n" + guide_check.report()


def test_the_check_notices_new_and_lost_words(tmp_path, monkeypatch):
    import json

    kept = {page: guide_check.words(page) for page in guide_check.PAGES}
    lost = kept["scout"].pop()
    kept["scout"].append("A button that is gone")
    monkeypatch.setattr(guide_check, "REVIEWED", tmp_path / "reviewed.json")
    guide_check.REVIEWED.write_text(json.dumps(kept), encoding="utf-8")
    assert guide_check.changes() == {"scout": ([lost], ["A button that is gone"])}
    assert guide_check.main(["--reviewed", "scout"]) == 0 and guide_check.changes() == {}


def test_every_studio_is_in_help_the_tour_about_and_home():
    assert set(re.findall(r"^    id: '(\w+)',", GUIDES, re.M)) == STUDIOS
    assert STUDIOS <= set(re.findall(r"^    tab: '(\w+)',", TOUR, re.M))
    assert set(re.findall(r"\{ tab: '(\w+)', icon", read("pages/AboutPage.tsx"))) == STUDIOS
    assert set(re.findall(r"'(\w+)'", " ".join(re.findall(r"ids: \[([^\]]+)\]", read("pages/HomePage.tsx"))))) == STUDIOS


def test_every_help_picture_exists_and_is_used():
    used = re.findall(r"shot: '([\w-]+)'", GUIDES)
    there = {p.stem for p in (ROOT / "web" / "public" / "assets" / "help").glob("*.webp")}
    assert len(used) == len(set(used)) and set(used) == there


def test_format_guides_name_every_feeling():
    for spec in THEMES.values():
        assert spec.display_name.replace("'", "’") in guide("format").replace("'", "’")
    number = {4: "four", 8: "eight", 9: "nine", 10: "ten", 12: "twelve"}[len(THEMES)]
    assert f"one of {number} feelings" in tour("format")


def test_scout_guides_quote_the_real_limits():
    flow, page = read("make/flowState.ts"), read("pages/ScoutPage.tsx")
    feelings = re.findall(r"'(\w+)'", re.search(r"const FEELINGS = \[([^\]]+)\]", page).group(1))
    assert len(feelings) == 7 and "one of seven feelings" in guide("scout")
    low = re.search(r"MAKE_MIN_WORDS = (\d+)", flow).group(1)
    assert f"Create video takes {low} to 1,000 words" in page and f"{low} to about 1,000 words" in guide("promote")
    desk = "".join(p.read_text(encoding="utf-8") for p in WEB.rglob("*.ts*"))
    versions = re.search(r"MAX_VERSIONS = (\d+)", desk).group(1)
    assert f"your last {versions}" in guide("scout")


def test_promote_guides_quote_the_real_choices():
    lengths = re.findall(r"label: '(0–\d+) sec'", read("videoOptions.ts"))
    assert lengths and f"{', '.join(lengths[:-1])} or {lengths[-1]} seconds" in guide("promote")
    voices = re.findall(r"label: '(\w+) — ", read("narration.ts"))
    assert voices and all(v in guide("promote") for v in voices)
    for step in ("Script", "Scenes", "Voice", "Video"):
        assert f"'{step}: " in guide("promote") and step in tour("promote")


# A control a guide tells people to press -> the page files it must be found in.
CONTROLS = {
    "format": ["Begin"],
    "blurb": ["Find my words", "Download all"],
    "scout": ["Write about this", "Create video", "Versions", "Copy", "Download"],
    "promote": ["Find my scenes", "Hear it", "Download MP4", "Other ways to use this"],
    "storymap": ["Or use a sample story", "Save as picture", "Save map", "Add picture", "Add someone", "List"],
}


@pytest.mark.parametrize("studio", sorted(CONTROLS))
def test_controls_named_in_help_are_on_the_page(studio):
    files = [f for pattern in guide_check.PAGES[studio] for f in WEB.glob(pattern)]
    files.append(WEB / "components" / "SharedUi.tsx")
    page = "".join(f.read_text(encoding="utf-8") for f in files)
    for name in CONTROLS[studio]:
        assert name in guide(studio), f"Help no longer mentions {name}"
        assert name in page, f"Help mentions {name}, which is not on the page"


def test_help_api_examples_are_real_addresses():
    from app.main import app

    real = set(app.openapi()["paths"])
    assert set(re.findall(r"path: '([^']+)'", HELP)) <= real


def test_tooltips_say_something():
    for file in WEB.rglob("*.tsx"):
        for text in re.findall(r"<Tooltip\s+text=\"([^\"]*)\"", file.read_text(encoding="utf-8")):
            assert len(text) > 20 and text.strip().endswith((".", "!", "?")), f"{file.name}: {text!r}"


def test_a_sentence_with_a_semicolon_is_still_read():
    kept = json.loads((Path(__file__).parent / "guide_reviewed.json").read_text(encoding="utf-8"))
    assert any("split it into scenes; you pick" in w for w in kept["promote"])


@pytest.mark.parametrize("page", guide_check.PAGES)
def test_every_tooltip_is_read(page):
    found = set(guide_check.words(page))
    for pattern in guide_check.PAGES[page]:
        for file in guide_check.WEB.glob(pattern):
            for plain, built in re.findall(r'<Tooltip[^>]*?text=(?:"([^"]+)"|\{`([^`]+)`\})', file.read_text(encoding="utf-8")):
                assert re.sub(r"\s+", " ", plain or built) in found, file.name
