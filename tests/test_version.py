"""Build version: know what's running at a glance, and never guess it.

The number comes from pyproject.toml (one source of truth), the commit from
git at startup. When the commit can't be determined it is reported as
"unknown" - never invented.
"""
from __future__ import annotations

import re
import subprocess
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _pyproject_version() -> str:
    return tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))["project"]["version"]


def test_version_comes_from_pyproject():
    from app import version
    assert version.build_info()["version"] == _pyproject_version()


def test_fastapi_app_version_is_not_a_second_copy():
    from app.main import app
    assert app.version == _pyproject_version()


def test_commit_matches_git_head():
    from app import version
    head = subprocess.run(["git", "rev-parse", "--short=7", "HEAD"], cwd=ROOT,
                          capture_output=True, text=True, check=True).stdout.strip()
    assert version.build_info()["commit"] == head


def test_no_git_and_no_env_reports_unknown(monkeypatch):
    from app import version

    def boom(*a, **kw):
        raise FileNotFoundError("git not installed")

    monkeypatch.setattr(version.subprocess, "run", boom)
    monkeypatch.delenv("QS_BUILD_COMMIT", raising=False)
    info = version.build_info(refresh=True)
    assert info["commit"] == "unknown"
    assert info["dirty"] is None
    assert info["label"] == f"{_pyproject_version()}+unknown"
    version.build_info(refresh=True)  # restore the real value for later tests


def test_env_commit_used_when_git_unavailable(monkeypatch):
    from app import version

    def boom(*a, **kw):
        raise FileNotFoundError

    monkeypatch.setattr(version.subprocess, "run", boom)
    monkeypatch.setenv("QS_BUILD_COMMIT", "abc1234")
    assert version.build_info(refresh=True)["commit"] == "abc1234"
    monkeypatch.undo()
    version.build_info(refresh=True)


def test_label_shape():
    from app import version
    info = version.build_info()
    assert re.fullmatch(r"\d+\.\d+\.\d+\+([0-9a-f]{7}(-dirty)?|unknown)", info["label"]), info["label"]
    assert info["label"].endswith("-dirty") == bool(info["dirty"])


def test_health_reports_version(client):
    from app import version
    body = client.get("/api/health").json()
    info = version.build_info()
    assert body["version"] == info["version"]
    assert body["commit"] == info["commit"]
    assert body["build"] == info["label"]


def test_every_response_carries_version_header(client):
    from app import version
    for path in ("/api/health", "/api/format/themes", "/"):
        r = client.get(path)
        assert r.headers["x-qs-version"] == version.build_info()["label"], path
