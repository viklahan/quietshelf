"""The painted scenes: every one named is there, ours, and small."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
FILES = {f.stem: f for f in (WEB / "public" / "assets" / "scenes").glob("*.webp")}


def test_every_scene_named_is_there_and_every_one_there_is_used():
    css = (WEB / "src" / "styles" / "index.css").read_text(encoding="utf-8")
    assert set(re.findall(r"assets/scenes/([\w-]+)\.webp", css)) == set(FILES)
    assert {n.removesuffix("-day") for n in FILES} == {n for n in FILES if not n.endswith("-day")}
    assert sum(f.stat().st_size for f in FILES.values()) < 400_000
    used = set(re.findall(r"\['(\w+)', /", (WEB / "src" / "scenes.ts").read_text(encoding="utf-8")))
    for page in (WEB / "src" / "pages").rglob("*.tsx"):
        used |= set(re.findall(r"qs-scene--(\w+)", page.read_text(encoding="utf-8")))
    assert used == {n for n in FILES if not n.endswith("-day")}


@pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")
def test_scenes_match_the_mood():
    want = {"Trust": "mist", "Loss": "rain", "Faith": "dawn", "Hope": "dawn", "Sadness": "rain", "Joy": "warm", "Anger": "storm",
            "Tired": "mist", "Hopeful": "dawn", "Grateful": "warm", "Lonely": "window", "Missing someone": "rain", "Habits": "window", "": "window"}
    script = (f"import {{ sceneFor }} from {json.dumps((WEB / 'src' / 'scenes.ts').as_uri())};\n"
              f"console.log(JSON.stringify({json.dumps(list(want))}.map(sceneFor)));")
    out = subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    assert dict(zip(want, json.loads(out.stdout))) == want
