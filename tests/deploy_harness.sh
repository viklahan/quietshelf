#!/bin/bash
# Exercise deploy.sh against a throwaway clone with fake systemctl/curl/journalctl.
# Not part of pytest (it clones the repo and takes ~a minute). Run by hand
# after touching deploy.sh:
#   bash tests/deploy_harness.sh <fresh-empty-dir>
# Read each scenario's "->" line: exit code, HEAD before -> after, restarts.
REPO="$(cd "$(dirname "$0")/.." && pwd)"
H="$1"
[ -n "$H" ] && [ -d "$H" ] && [ -z "$(ls -A "$H")" ] || { echo "usage: $0 <fresh-empty-dir>"; exit 2; }
PY="${QS_PY:-}"
for cand in "$REPO/.venv/Scripts/python.exe" "$REPO/.venv/bin/python" "$REPO/venv/bin/python"; do
  [ -z "$PY" ] && [ -x "$cand" ] && PY="$cand"
done
BRANCH=$(git -C "$REPO" rev-parse --abbrev-ref HEAD)

mkdir -p "$H/bin"
git clone -q "$REPO" "$H/live"
cd "$H/live" || exit 1
git config user.email t@t; git config user.name t

printf '#!/bin/bash\necho "systemctl $*" >> "$SHIMLOG"; exit 0\n' > "$H/bin/systemctl"
printf '#!/bin/bash\n[ -f "$SHIMDIR/healthy" ] && exit 0 || exit 7\n' > "$H/bin/curl"
printf '#!/bin/bash\necho "(fake journal)"\n' > "$H/bin/journalctl"
chmod +x "$H/bin/"*

git checkout -q -b bad-import fd00575 && echo "this is not python(" >> app/main.py && git commit -qam "break import"
BADIMP=$(git rev-parse HEAD)
git checkout -q -b bad-reqs fd00575 && echo "leftpad==9.9" >> requirements.txt && git commit -qam "new dep"
BADREQ=$(git rev-parse HEAD)

# React-UI targets, cut from this checkout's branch. If its HEAD has no
# committed build (or build tool) yet, borrow the working copy's.
git checkout -q -b ui-good "origin/$BRANCH"
if [ ! -f web/dist/.source-hash ] || [ ! -f tools/web_build.py ]; then
  cp -r "$REPO/web/dist" web/ && mkdir -p tools && cp "$REPO/tools/web_build.py" tools/ \
    && git add -f web/dist tools/web_build.py && git commit -qm "stamped build"
fi
UIGOOD=$(git rev-parse HEAD)
git checkout -q -b ui-stale "$UIGOOD" && echo "// edited after the build" >> web/src/main.tsx && git commit -qam "edit src, no rebuild"
UISTALE=$(git rev-parse HEAD)
git checkout -q -b ui-nodist "$UIGOOD" && git rm -rq web/dist && git commit -qm "lose the build"
UINODIST=$(git rev-parse HEAD)
git checkout -q -b ui-halfdist "$UIGOOD" && git rm -q web/dist/assets/index-*.js && git commit -qm "commit index.html but not its bundle"
UIHALF=$(git rev-parse HEAD)
git checkout -q --detach fd00575

run() {
  echo; echo "########## $1"
  : > "$H/shim.log"; [ -f "$H/healthy" ] && mv "$H/healthy" "$H/healthy.off"
  [ "$3" = up ] && touch "$H/healthy"
  local before; before=$(git -C "$H/live" rev-parse --short HEAD)
  PATH="$H/bin:$PATH" SHIMLOG="$H/shim.log" SHIMDIR="$H" QS_DIR="$H/live" \
    QS_PY="$PY" QS_WAIT=2 bash "$REPO/deploy.sh" "$2" 2>&1 | grep -v "LF will"
  echo "  -> exit=${PIPESTATUS[0]}  HEAD $before -> $(git -C "$H/live" rev-parse --short HEAD)  restarts=$(grep -c restart "$H/shim.log")"
}

run "A: the 12-20 outage commit (Node app)"  b105ed8 up
run "B: broken import"                       "$BADIMP" up
run "C: new requirement"                     "$BADREQ" up
run "D: good commit, health comes up"        origin/main up
git -C "$H/live" checkout -q --detach fd00575
run "E: good commit, health never up"        origin/main down
run "F: already on target"                   fd00575 up
run "H: web/src edited after the build"      "$UISTALE" up
run "I: web/src present, web/dist missing"   "$UINODIST" up
run "K: index.html without its JS bundle"    "$UIHALF" up
run "J: React UI with a current build"       "$UIGOOD" up
git -C "$H/live" checkout -q --detach fd00575

# --- G: health tied to the live commit: only the OLD one is healthy -> rollback must rescue
printf '#!/bin/bash\n[ "$(git -C "$QS_DIR" rev-parse --short HEAD)" = "$(cat "$SHIMDIR/good_head")" ] && exit 0 || exit 7\n' > "$H/bin/curl"
echo fd00575 > "$H/good_head"
run "G: new commit starts but unhealthy, old one healthy" origin/main any

# --- C1/C2: requirements change; the install file survives the abort, then QS_DEPS_OK=1 proceeds
git rev-parse --short "$BADREQ" > "$H/good_head"
git -C "$H/live" checkout -q --detach fd00575
echo; echo "########## C1 again: file to install from survives the abort"
PATH="$H/bin:$PATH" SHIMLOG="$H/shim.log" SHIMDIR="$H" QS_DIR="$H/live" QS_PY="$PY" QS_WAIT=2 bash "$REPO/deploy.sh" "$BADREQ" 2>&1 \
  | grep -oE "pip install -r [^ ]+" | while read -r _ _ _ f; do
      echo "  install file: $f  exists=$( [ -f "$f" ] && echo yes || echo NO )  has_new_dep=$(grep -c leftpad "$f")"; done
: > "$H/shim.log"
echo; echo "########## C2: QS_DEPS_OK=1 after install"
PATH="$H/bin:$PATH" SHIMLOG="$H/shim.log" SHIMDIR="$H" QS_DIR="$H/live" QS_PY="$PY" QS_WAIT=2 QS_DEPS_OK=1 bash "$REPO/deploy.sh" "$BADREQ" 2>&1 | grep -v "LF will"
echo "  -> HEAD now $(git -C "$H/live" rev-parse --short HEAD)  restarts=$(grep -c restart "$H/shim.log")"
