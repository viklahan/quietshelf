#!/bin/bash
# Quiet Shelf safe deploy - replaces the bare `git pull && systemctl restart`.
#
# Run from inside the server's checkout:
#   bash deploy.sh             # deploy origin/main
#   bash deploy.sh <commit>    # deploy (or roll back to) a specific commit
# First time, before this file exists on the server:
#   git fetch && bash <(git show origin/main:deploy.sh)
#
# 1. PREFLIGHT  the target is checked out in a throwaway worktree and imported
#               with prod's own Python. A tree that can't start never reaches
#               the live checkout (2026-12-20: a Node app landed on main, the
#               pull deleted app/, and the site 502'd all evening).
# 2. SWITCH     live checkout moves to the target (detached - deploys are
#               commits, not branches), then the service restarts.
# 3. VERIFY     /api/health is polled; if it doesn't come back, the previous
#               commit is restored and restarted automatically.
#
# .env, feedback.jsonl and the venv are untracked, so no step touches them.
# Overrides: QS_DIR, QS_SERVICE, QS_HEALTH, QS_PY, QS_WAIT (seconds).
# QS_DEPS_OK=1 acknowledges a requirements.txt change you've already installed.
set -uo pipefail

DIR="${QS_DIR:-$PWD}"
SVC="${QS_SERVICE:-quietshelf}"
HEALTH="${QS_HEALTH:-http://127.0.0.1:8000/api/health}"
WAIT="${QS_WAIT:-30}"
TARGET="${1:-origin/main}"

say()  { echo "[deploy] $*"; }
die()  { echo "[deploy] ABORT: $*" >&2; exit 1; }

cd "$DIR" || die "no checkout at $DIR"
[ -d .git ] && [ -d app ] || die "run this from inside the Quiet Shelf checkout (or set QS_DIR)"

# Prod's interpreter: explicit override, a venv in the checkout, or the one
# the systemd unit actually runs.
PY="${QS_PY:-}"
for cand in "$DIR/venv/bin/python" "$DIR/.venv/bin/python"; do
  [ -z "$PY" ] && [ -x "$cand" ] && PY="$cand"
done
if [ -z "$PY" ] && command -v systemctl >/dev/null; then
  exe=$(systemctl show -p ExecStart --value "$SVC" 2>/dev/null | grep -oE 'path=[^ ;]+' | head -1 | cut -d= -f2)
  [ -n "$exe" ] && [ -x "$(dirname "$exe")/python" ] && PY="$(dirname "$exe")/python"
fi
[ -n "$PY" ] || die "can't find prod's python - rerun with QS_PY=/path/to/venv/bin/python"

git fetch --quiet origin || die "git fetch failed"
NEW=$(git rev-parse --verify --quiet "$TARGET^{commit}") || die "unknown commit: $TARGET"
PREV=$(git rev-parse HEAD)

if [ "$NEW" = "$PREV" ]; then
  say "already on $(git log -1 --format='%h %s' "$NEW") - nothing to do"
  exit 0
fi
say "live:   $(git log -1 --format='%h %s' "$PREV")"
say "target: $(git log -1 --format='%h %s' "$NEW")"

# ---- 1. PREFLIGHT -----------------------------------------------------------
PRE=$(mktemp -d "${TMPDIR:-/tmp}/qs-preflight.XXXXXX")
cleanup() { git worktree remove --force "$PRE" >/dev/null 2>&1; rm -rf "$PRE"; }
trap cleanup EXIT
git worktree add --quiet --detach "$PRE" "$NEW" || die "could not stage $NEW"

[ -f "$PRE/app/main.py" ] || die "target has no app/main.py - not the Python app. Live site untouched."
# The React UI is built on a dev machine and committed (prod has no Node), so
# the build must provably match its source. Trees from before web/ existed
# (rollbacks) carry neither and are fine.
if [ -d "$PRE/web/src" ]; then
  [ -f "$PRE/tools/web_build.py" ] || die "target has web/src but no tools/web_build.py to verify its build. Live site untouched."
  [ -f "$PRE/web/dist/index.html" ] || die "target has web/src but no built web/dist - run python tools/web_build.py on the Legion and commit. Live site untouched."
  (cd "$PRE" && "$PY" tools/web_build.py --check) >&2 \
    || die "built UI failed its check (above) - run python tools/web_build.py on the Legion and commit all of web/dist. Live site untouched."
fi
if ! git diff --quiet "$PREV" "$NEW" -- requirements.txt && [ "${QS_DEPS_OK:-}" != 1 ]; then
  git diff "$PREV" "$NEW" -- requirements.txt | grep -E '^[+-][^+-]' >&2
  # mktemp: random name, O_EXCL, 0600 - this runs as root, so never a predictable /tmp path.
  REQ=$(mktemp "${TMPDIR:-/tmp}/qs-requirements-${NEW:0:7}.XXXXXX") || die "mktemp failed"
  git show "$NEW:requirements.txt" > "$REQ"
  die "requirements.txt changed (above). Install them: $PY -m pip install -r $REQ - then rerun as: QS_DEPS_OK=1 bash deploy.sh $TARGET. Live site untouched."
fi
LOG=$(mktemp "${TMPDIR:-/tmp}/qs-import.XXXXXX") || die "mktemp failed"
if ! (cd "$PRE" && "$PY" -c "import app.main" ) >"$LOG" 2>&1; then
  tail -15 "$LOG" >&2; rm -f "$LOG"
  die "target fails to import with prod's python (above). Live site untouched."
fi
rm -f "$LOG"
say "preflight passed: app imports cleanly"

# ---- 2. SWITCH --------------------------------------------------------------
healthy() {
  local i
  for ((i = 0; i < WAIT; i++)); do
    curl -fsS --max-time 3 "$HEALTH" >/dev/null 2>&1 && return 0
    sleep 1
  done
  return 1
}

git checkout --quiet --detach "$NEW" || die "checkout failed (local edits on the server?). Live site untouched."
systemctl restart "$SVC"

# ---- 3. VERIFY --------------------------------------------------------------
if healthy; then
  say "LIVE on $(git log -1 --format='%h %s' "$NEW")"
  build=$(curl -fsS --max-time 3 "$HEALTH" 2>/dev/null | grep -oE '"build" *: *"[^"]+"' | cut -d'"' -f4)
  say "running build: ${build:-not reported by /api/health}"
  say "rollback if ever needed: bash deploy.sh $(git rev-parse --short "$PREV")"
  exit 0
fi

echo "[deploy] health check failed after ${WAIT}s - rolling back to ${PREV:0:7}" >&2
journalctl -u "$SVC" -n 20 --no-pager >&2 2>/dev/null
git checkout --quiet --detach "$PREV"
systemctl restart "$SVC"
if healthy; then
  die "rolled back; site is up on $(git log -1 --format='%h' "$PREV"). $(git log -1 --format='%h' "$NEW") needs a look."
fi
die "ROLLBACK ALSO UNHEALTHY - site is down. Check: journalctl -u $SVC -n 50"
