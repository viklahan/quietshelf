"""promoteStream must report every way a stream can end short of `done`.

A proxy timeout or a deploy restart mid-run cuts the connection after some
chunks; a stream can also close cleanly with no `done` event. Either way the
UI has to hear about it, or the run hangs on pending cards forever.

Runs web/src/api.ts under Node's type stripping with a fake fetch.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
MODULE = (ROOT / "web" / "src" / "api.ts").as_uri()

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")

META = {"type": "meta", "total_chunks": 3, "mappable_words": 300, "title": "T"}
CHUNK = {"type": "chunk", "segments": [{"id": 1}], "chunks_done": 1, "total_chunks": 3, "chunk_index": 0}
DONE = {"type": "done", "title": "T", "estimated_runtime_seconds": 60}


def _run(events, then):
    """then: 'close' (end cleanly) or 'reset' (connection drops)."""
    body = "".join(f"data: {json.dumps(e)}\n\n" for e in events)
    script = f"""
import {{ promoteStream }} from {json.dumps(MODULE)};
const body = {json.dumps(body)};
globalThis.fetch = async () => {{
  let sent = false;
  const stream = new ReadableStream({{
    pull(c) {{
      if (!sent) {{ sent = true; c.enqueue(new TextEncoder().encode(body)); return; }}
      if ({json.dumps(then)} === 'reset') c.error(new TypeError('network error'));
      else c.close();
    }},
  }});
  return new Response(stream, {{ status: 200 }});
}};
const seen = {{ chunks: 0, done: 0, errors: [] }};
await new Promise((resolve) => {{
  promoteStream('script', null, {{
    onChunk: () => {{ seen.chunks++; }},
    onDone: () => {{ seen.done++; resolve(); }},
    onError: (m) => {{ seen.errors.push(m); resolve(); }},
  }});
  setTimeout(resolve, 3000);
}});
console.log(JSON.stringify(seen));
"""
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_complete_stream_reports_done_and_no_error():
    seen = _run([META, CHUNK, DONE], "close")
    assert seen == {"chunks": 1, "done": 1, "errors": []}


def test_stream_closed_without_done_is_an_error():
    seen = _run([META, CHUNK], "close")
    assert seen["chunks"] == 1 and seen["done"] == 0
    assert len(seen["errors"]) == 1


def test_connection_dropped_mid_stream_is_an_error():
    seen = _run([META, CHUNK], "reset")
    assert seen["chunks"] == 1 and seen["done"] == 0
    assert len(seen["errors"]) == 1
