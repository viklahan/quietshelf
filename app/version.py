"""What build is running - from facts, never from a hand-typed string.

  version  pyproject.toml [project].version (the one place to bump)
  commit   `git rev-parse --short=7 HEAD` at startup; QS_BUILD_COMMIT env as a
           fallback for checkouts without .git; otherwise "unknown"
  dirty    True when tracked files differ from that commit, None if unknowable
  label    "1.1.0+25d6b88" / "1.1.0+25d6b88-dirty" / "1.1.0+unknown"

Read once at import: the commit can't change under a running process, and
deploy.sh restarts the service after every checkout.
"""
from __future__ import annotations

import os
import subprocess
import tomllib
from pathlib import Path

_ROOT = Path(__file__).resolve().parent.parent
_cache: dict | None = None


def _pyproject_version() -> str:
    try:
        data = tomllib.loads((_ROOT / "pyproject.toml").read_text(encoding="utf-8"))
        return str(data["project"]["version"])
    except (OSError, KeyError, tomllib.TOMLDecodeError):
        return "0.0.0"


def _git(*args: str) -> str | None:
    try:
        out = subprocess.run(["git", *args], cwd=_ROOT, capture_output=True,
                             text=True, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return None
    return out.stdout.strip() if out.returncode == 0 else None


def build_info(refresh: bool = False) -> dict:
    global _cache
    if _cache is not None and not refresh:
        return _cache
    version = _pyproject_version()
    commit = _git("rev-parse", "--short=7", "HEAD")
    dirty: bool | None = None
    if commit:
        status = _git("status", "--porcelain", "--untracked-files=no")
        dirty = bool(status) if status is not None else None
    else:
        commit = os.getenv("QS_BUILD_COMMIT", "").strip() or "unknown"
    date = _git("log", "-1", "--format=%cI") if commit != "unknown" else None
    label = f"{version}+{commit}" + ("-dirty" if dirty else "")
    _cache = {"version": version, "commit": commit, "dirty": dirty,
              "commit_date": date, "label": label}
    return _cache
