"""Timing of the assembled video: web/src/videoPlan.ts run under Node."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

MODULE = (Path(__file__).resolve().parents[1] / "web" / "src" / "videoPlan.ts").as_uri()

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")


def _node(body: str):
    script = f"import * as m from {json.dumps(MODULE)};\nconst r = (() => {{{body}}})();\nconsole.log(JSON.stringify(r));"
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, timeout=30, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


SEGS = "[{index:1,seconds:4},{index:2,seconds:3},{index:3,seconds:5}]"


def test_narration_times_do_not_move_when_the_fade_changes():
    r = _node(f"return [0,0.5,1].map(f => m.buildPlan({SEGS}, 0.35, f)"
              ".scenes.map(s => [s.start, s.end].map(x => +x.toFixed(3))))")
    assert r[0] == r[1] == r[2] == [[0, 4], [4.35, 7.35], [7.7, 12.7]]


@pytest.mark.parametrize("fade", [0, 0.5, 1, 2])
def test_screen_is_never_empty_and_never_shows_three_scenes(fade):
    # Includes a 0.2s scene, shorter than every fade.
    r = _node(f"const p = m.buildPlan([{{index:1,seconds:4}},{{index:2,seconds:0.2}},{{index:3,seconds:5}}], 0.35, {fade});"
              "const n = []; for (let k = 0; k < Math.floor(p.duration*30); k++) {"
              " const l = m.layersAt(p, k/30); n.push([l.length, l.length ? l[0].alpha : -1]); } return n")
    assert {n for n, _ in r} <= {1, 2}
    assert _node(f"const p = m.buildPlan({SEGS}, 0.35, {fade}); return p.scenes.at(-1).to === p.duration")


def test_crossfade_rises_from_0_to_1():
    r = _node(f"const p = m.buildPlan({SEGS}, 0.35, 1); const s = p.scenes[1], e = p.scenes[0].to;"
              "return [s.from, (s.from+e)/2, e - 1e-9].map(t => +m.layersAt(p, t).at(-1).alpha.toFixed(2))")
    assert r == [0, 0.5, 1]


def test_opens_and_closes_on_black():
    assert _node(f"const p = m.buildPlan({SEGS}, 0.35, 1);"
                 "return [0, 0.5, 5, p.duration].map(t => m.blackAt(p, t))") == [1, 0.5, 0, 1]
    assert _node(f"const p = m.buildPlan({SEGS}, 0.35, 0); return [m.blackAt(p,0), m.blackAt(p,p.duration)]") == [0, 0]


def test_frame_ranges_agree_with_layers():
    # The export opens one frame iterator per scene; a mismatch would
    # leave a scene short of frames or show another scene's.
    assert _node(f"""
      for (const fade of [0, 0.5, 1]) {{
        const p = m.buildPlan([{{index:1,seconds:3.217}},{{index:2,seconds:0.41}},{{index:3,seconds:2.9}}], 0.35, fade);
        const total = Math.floor(p.duration * 30);
        for (let k = 0; k < total; k++) {{
          const a = m.layersAt(p, k/30).map(l => l.scene.index).join();
          const b = p.scenes.filter(s => {{ const [x, y] = m.frameRange(s, 30); return k >= x && k < y; }}).map(s => s.index).join();
          if (a !== b) return [fade, k, a, b];
        }}
      }}
      return 'ok'""") == "ok"


def test_short_clip_loops():
    assert _node(f"const p = m.buildPlan({SEGS}, 0.35, 0); return [0, 1.5, 2.5].map(t => m.clipTimeAt(p.scenes[0], t, 2))") == [0, 1.5, 0.5]


def test_captions_keep_every_word_and_break_at_sentences():
    r = _node("""const text = 'She sat by the window and listened to the rain until the lights came on. Then she left. Quietly';
      const words = text.split(' ').map((word, i) => ({word, start: i, end: i + 1, segment: i < 18 ? 1 : 2}));
      return [text, m.buildCaptions(words)]""")
    text, caps = r
    assert " ".join(c["text"] for c in caps) == text
    assert all(len(c["text"]) <= 42 for c in caps)
    assert "Then she left." in [c["text"] for c in caps]
    assert all(a["end"] <= b["start"] for a, b in zip(caps, caps[1:]))


def test_empty_plan():
    assert _node("const p = m.buildPlan([], 0.35, 1); return [p.duration, m.layersAt(p, 0), m.blackAt(p, 0)]") == [0, [], 0]
