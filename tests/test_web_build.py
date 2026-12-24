"""The committed web/dist must be built from the committed web/ source.

Prod has no Node: it serves whatever web/dist was committed. If someone edits
web/src and forgets to rebuild, these tests (and deploy.sh) catch it.
"""
import shutil
from pathlib import Path

from tools.web_build import main, source_hash

ROOT = Path(__file__).resolve().parents[1]


def _tree(root: Path, files: dict[str, bytes]) -> Path:
    for rel, data in files.items():
        p = root / "web" / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)
    return root


def test_hash_ignores_line_endings(tmp_path):
    lf = _tree(tmp_path / "lf", {"src/x.tsx": b"a\nb\n", "index.html": b"<p>\n"})
    crlf = _tree(tmp_path / "crlf", {"src/x.tsx": b"a\r\nb\r\n", "index.html": b"<p>\r\n"})
    assert source_hash(lf) == source_hash(crlf)


def test_hash_keeps_binary_bytes(tmp_path):
    a = _tree(tmp_path / "a", {"public/i.png": b"\x89PNG\r\n"})
    b = _tree(tmp_path / "b", {"public/i.png": b"\x89PNG\n"})
    assert source_hash(a) != source_hash(b)


def test_hash_changes_with_content(tmp_path):
    root = _tree(tmp_path, {"src/x.tsx": b"const a = 1;\n"})
    before = source_hash(root)
    (root / "web" / "src" / "x.tsx").write_bytes(b"const a = 2;\n")
    assert source_hash(root) != before


def test_hash_changes_with_rename(tmp_path):
    a = _tree(tmp_path / "a", {"src/x.tsx": b"same\n"})
    b = _tree(tmp_path / "b", {"src/y.tsx": b"same\n"})
    assert source_hash(a) != source_hash(b)


def test_hash_ignores_dist_and_node_modules(tmp_path):
    root = _tree(tmp_path, {"src/x.tsx": b"x\n"})
    before = source_hash(root)
    _tree(root, {"dist/index.html": b"built\n", "node_modules/m/i.js": b"dep\n"})
    assert source_hash(root) == before


def test_check_reports_missing_stamp(tmp_path, capsys):
    root = _tree(tmp_path, {"src/x.tsx": b"x\n"})
    assert main(["--check", "--root", str(root)]) == 1
    assert "missing" in capsys.readouterr().out.lower()


def test_check_reports_stale_stamp(tmp_path, capsys):
    root = _tree(tmp_path, {"src/x.tsx": b"x\n", "dist/.source-hash": b"0" * 64 + b"\n"})
    assert main(["--check", "--root", str(root)]) == 1
    assert "stale" in capsys.readouterr().out.lower()


def test_check_accepts_current_stamp(tmp_path):
    root = _tree(tmp_path, {"src/x.tsx": b"x\n"})
    _tree(root, {"dist/.source-hash": (source_hash(root) + "\n").encode()})
    assert main(["--check", "--root", str(root)]) == 0


def test_committed_dist_is_current():
    # Fails when web/ source changed and `python tools/web_build.py` wasn't rerun.
    assert main(["--check"]) == 0


def test_check_refuses_index_pointing_at_missing_bundle(tmp_path, capsys):
    # A half-committed build: new index.html + stamp, old bundles. The stamp
    # alone says "current" and / would serve a blank page.
    root = _tree(tmp_path, {
        "src/x.tsx": b"x\n",
        "dist/index.html": b'<script type="module" src="/assets/index-NEW.js"></script>'
                           b'<link rel="stylesheet" href="/assets/index-NEW.css">',
        "dist/assets/index-NEW.css": b"body{}",
    })
    _tree(root, {"dist/.source-hash": (source_hash(root) + "\n").encode()})
    assert main(["--check", "--root", str(root)]) == 1
    assert "index-NEW.js" in capsys.readouterr().out


def test_check_accepts_index_whose_bundles_exist(tmp_path):
    root = _tree(tmp_path, {
        "src/x.tsx": b"x\n",
        "dist/index.html": b'<script type="module" src="/assets/index-NEW.js"></script>',
        "dist/assets/index-NEW.js": b"1",
    })
    _tree(root, {"dist/.source-hash": (source_hash(root) + "\n").encode()})
    assert main(["--check", "--root", str(root)]) == 0
