"""Build the React UI and stamp the build with a hash of its source.

Prod has no Node, so web/dist is built on the Legion and committed. The stamp
(web/dist/.source-hash) lets pytest and deploy.sh prove the committed build
came from the committed source.

  python tools/web_build.py           # npm run build, then write the stamp
  python tools/web_build.py --check   # exit 0 if the stamp is current, else 1

Text files are hashed with CRLF folded to LF: the Legion checks out CRLF
(core.autocrlf=true), the server LF, and both must agree.
"""
from __future__ import annotations

import argparse
import hashlib
import re
import shutil
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
STAMP = Path("dist") / ".source-hash"
INPUT_DIRS = ["src", "public"]
INPUT_FILES = ["index.html", "package.json", "package-lock.json", "vite.config.ts", "tsconfig.json"]
TEXT_SUFFIXES = {".ts", ".tsx", ".css", ".html", ".json", ".svg", ".md"}


def _inputs(web: Path) -> list[Path]:
    files = [web / f for f in INPUT_FILES if (web / f).is_file()]
    for d in INPUT_DIRS:
        if (web / d).is_dir():
            files += [p for p in (web / d).rglob("*") if p.is_file()]
    return sorted(files, key=lambda p: p.relative_to(web).as_posix())


def source_hash(root: Path) -> str:
    web = Path(root) / "web"
    h = hashlib.sha256()
    for p in _inputs(web):
        data = p.read_bytes()
        if p.suffix.lower() in TEXT_SUFFIXES:
            data = data.replace(b"\r\n", b"\n")
        rel = p.relative_to(web).as_posix().encode()
        # Length-prefix path and content so no two trees can collide by
        # shifting bytes between a name and its neighbour's content.
        h.update(len(rel).to_bytes(8, "big") + rel)
        h.update(len(data).to_bytes(8, "big") + data)
    return h.hexdigest()


def _check(root: Path) -> int:
    stamp = root / "web" / STAMP
    if not stamp.is_file():
        print(f"web build stamp missing ({stamp}) - run: python tools/web_build.py")
        return 1
    want = source_hash(root)
    have = stamp.read_text(encoding="utf-8").strip()
    if have != want:
        print("web/dist is stale: web/ source changed since the last build - run: python tools/web_build.py")
        return 1
    # The stamp proves the source; this proves the build is whole. Every build
    # renames its bundles, so a half-committed dist (new index.html, old
    # assets) would pass the stamp and serve a blank page.
    index = root / "web" / "dist" / "index.html"
    if index.is_file():
        refs = re.findall(r'(?:src|href)="/(assets/[^"?#]+)"', index.read_text(encoding="utf-8"))
        missing = [r for r in refs if not (root / "web" / "dist" / r).is_file()]
        if missing:
            print("web/dist is incomplete: index.html references missing " + ", ".join(missing)
                  + " - run: python tools/web_build.py and commit all of web/dist")
            return 1
    print(f"web/dist is current ({want[:12]})")
    return 0


def _build(root: Path) -> int:
    npm = shutil.which("npm")
    if not npm:
        print("npm not found - the UI is built on a dev machine with Node, never on prod")
        return 1
    done = subprocess.run([npm, "--prefix", str(root / "web"), "run", "build"])
    if done.returncode != 0:
        return done.returncode
    digest = source_hash(root)
    (root / "web" / STAMP).write_text(digest + "\n", encoding="utf-8", newline="\n")
    print(f"stamped web/dist with {digest[:12]}")
    return 0


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--check", action="store_true", help="verify the stamp instead of building")
    ap.add_argument("--root", default=str(REPO), help="repo root (default: this checkout)")
    args = ap.parse_args(argv)
    root = Path(args.root)
    return _check(root) if args.check else _build(root)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
