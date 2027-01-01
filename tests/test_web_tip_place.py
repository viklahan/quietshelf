"""A tooltip must never open under the top menu or off the screen. Runs web/src/tipPlace.ts under Node."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
MODULE = (ROOT / "web" / "src" / "tipPlace.ts").as_uri()

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")
TIP, MENU = {"width": 240, "height": 180}, 64


@pytest.mark.parametrize("width,height", [(1200, 750), (390, 844)])
def test_it_is_always_clear_of_the_menu_and_on_screen(width, height):
    marks = [{"left": x, "top": y, "width": 15, "height": 15}
             for x in (0, 12, width // 2, width - 15) for y in range(MENU, height - 15, 9)]
    script = (f"import {{ tipPlace }} from {json.dumps(MODULE)};\n"
              f"console.log(JSON.stringify({json.dumps(marks)}.map((m) => "
              f"tipPlace(m, {json.dumps(TIP)}, {{ width: {width}, height: {height} }}, {MENU}))));")
    out = subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    for mark, at in zip(marks, json.loads(out.stdout)):
        bottom = at["top"] + TIP["height"]
        assert at["top"] > MENU and bottom <= height, mark
        assert at["left"] >= 0 and at["left"] + TIP["width"] <= width, mark
        assert bottom <= mark["top"] or at["top"] >= mark["top"] + mark["height"], f"covers its own mark: {mark}"


def test_the_page_uses_it():
    shared = (ROOT / "web" / "src" / "components" / "SharedUi.tsx").read_text(encoding="utf-8")
    assert "tipPlace(" in shared and "popover: 'manual'" in shared
