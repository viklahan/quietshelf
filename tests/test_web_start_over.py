"""Every tab that takes a writer's work can be cleared, and none of them clears it without asking."""
from pathlib import Path

import pytest

SRC = Path(__file__).resolve().parents[1] / "web" / "src"


def read(name: str) -> str:
    return (SRC / name).read_text(encoding="utf-8")


@pytest.mark.parametrize("page", ["pages/FormatPage.tsx", "pages/BlurbPage.tsx", "pages/StoryMapPage.tsx", "pages/make/MakePage.tsx"])
def test_every_tab_has_start_over(page):
    assert "<StartOver" in read(page)


def test_it_asks_first():
    button = read("components/SharedUi.tsx").split("export function StartOver")[1].split("export function")[0]
    assert button.count("onYes()") == 1 and "Yes, start over" in button and "onClick={() => setAsking(true)}" in button
    assert button.index("onYes()") < button.index("Yes, start over")


def test_scout_keeps_what_was_written_when_a_new_script_starts():
    assert "startOwn(d)" in read("pages/ScoutPage.tsx") and "New script" in read("pages/ScoutPage.tsx")
    assert "switchFeeling(keepEdits(d)" in read("scoutDesk.ts")
