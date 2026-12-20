# React UI on the Python API — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the AI Studio React frontend (branch `ai-studio-app`) as Quiet Shelf's UI, served by the existing FastAPI app and backed by the real provider waterfall, with every offline/template "AI" path and all Firebase tracking removed.

**Architecture:** The React source moves into `web/`. It is built on the Legion with Vite, and the built `web/dist/` is committed, so prod stays Python-only and `deploy.sh` keeps working. FastAPI serves `web/dist` at `/`. For one release the classic UI is kept at `/classic` as an instant fallback; a final, human-gated task deletes it.

**Tech Stack:** FastAPI (unchanged API), React 18 + TypeScript + Vite 6, three.js (globe), epubjs/jszip (book preview). Node 24 on the Legion only.

**Spec:** No separate spec doc. The decisions below were made by V on 2026-12-20 in-session, after an audit of `ai-studio-app` found zero LLM calls (all "AI" was regex/templates in `server/offlineAi.ts`) and Firestore usage tracking on every request.

## Decisions (from V, 2026-12-20)

- The new React design is the future UI; the Python API is the engine. (Option 1 of 3.)
- `server.ts`, `server/` (offlineAi, manuscriptEngine, formatService, ingest, analytics, geoLookup) are **not** brought over.
- `tests/hetznerlogs/server-tail.log` stays as is. Do not touch or raise it.

## Global Constraints

- The Python API's routes and response shapes do not change in this plan. Contract drift is fixed on the React side.
- No Firebase, Firestore, Google sign-in, analytics, geo lookup, session IDs (`X-QS-Session`) or any third-party tracking in `web/`.
- No template or offline text generation anywhere in `web/`. Every AI result comes from the Python API, or the UI shows the API's error.
- Prod gets no Node. `web/dist/` is built on the Legion and committed.
- Built output must match its source: a source hash stamped into `web/dist/.source-hash` is checked by pytest and by `deploy.sh` preflight. The hash uses LF-normalized text (`core.autocrlf=true` on the Legion, LF on the server).
- Versioning habit (CLAUDE.md standing goal #6): the React UI shows `v{version} · {commit}` from `/api/health`, adds `· modified` for dirty builds, and shows nothing if health fails.
- The repo is **public**: sweep each commit for keys and host details. `web/node_modules/` is gitignored; `firebase-applet-config.json`, `firebase-blueprint.json` and `firestore.rules*` are never copied in.
- Format inspect/cleaning (`/api/format/inspect`, the manuscript report, the clean-markdown download) is **out of scope**. Its report describes cleaning that Python's Format does not perform, so shipping it alone would misreport the EPUB. It gets its own plan later.

## Review Focus

Items 1 and 2 are pinned by observed browser checks in Task 5, not automated tests: they need real provider runs, and the Python unit suite mocks providers.

1. **Uploaded file + saved Story Map:** React calls `mapFitsText(gmap, file ? '' : text)`, so an uploaded manuscript can never ground. Expected: grounding is decided from the file's extracted text, the same as for pasted text. Test owned by Task 5.
2. **Provider failure mid-run (Groq 429/5xx during Promote stream):** expected: the segments already received stay, the failed ones show `needs_remap` with a working Remap button, and no template text is filled in. Test owned by Task 5.
3. **Built UI older than its source** (someone edits `web/src` and forgets to rebuild): expected: pytest fails locally and `deploy.sh` refuses. Owned by Task 3.
4. **CRLF checkout vs LF server:** expected: the same commit produces the same source hash on both. Owned by Task 3.
5. **`web/dist` missing or broken on a deploy target:** expected: `/` falls back to the classic UI with a logged warning, never a 500 or a blank page; `deploy.sh` preflight refuses before that can happen. Owned by Tasks 3 and 4.

---

### Task 1: Bring the React source into `web/`, stripped to UI-only

**Files:**
- Create: `web/package.json`, `web/package-lock.json`, `web/vite.config.ts`, `web/tsconfig.json`, `web/index.html`, `web/src/**`, `web/public/**`, all copied from `origin/ai-studio-app` (`git show origin/ai-studio-app:<path>`), then edited as below
- Delete after copy: `web/src/firebase.ts`, `web/src/pages/InsightsPage.tsx`
- Modify: `.gitignore` (add `web/node_modules/`)
- Test: `tests/test_web_source.py`

**Interfaces:**
- Produces: `web/` that builds with `npm --prefix web run build` into `web/dist/`; `TabId` without `'insights'`.

- [ ] **Step 1: Write the failing guard test** `tests/test_web_source.py`:
  - `test_no_tracking_or_offline_ai_in_web_source`: for every file under `web/src`, `web/index.html` and `web/package.json`, assert none of these substrings appear: `firebase`, `recordCloudUsageEvent`, `X-QS-Session`, `getSessionId`, `/api/analytics`, `offline-art`, `offlineAi`, `signInWithGoogle`. (`/api/format/inspect` is banned in Task 2, where its last caller goes; `api.ts` keeps `inspectManuscript` until then so Task 1 builds.)
  - `test_web_package_has_no_server_deps`: `json.load(web/package.json)["dependencies"]` contains none of `express`, `multer`, `tsx`, `firebase`; `devDependencies` contains none of `@types/express`, `@types/multer`.
  - `test_no_firebase_config_files`: none of `firebase-applet-config.json`, `firebase-blueprint.json`, `firestore.rules`, `firestore.rules.test.ts` exist at the repo root or under `web/`.
- [ ] **Step 2: Run:** `.venv/Scripts/python.exe -m pytest tests/test_web_source.py -q`. Expected: FAIL (`web/` does not exist).
- [ ] **Step 3: Copy and strip.**
  - `api.ts`: replace `trackedFetch` with a plain `fetch` wrapper that keeps `friendlyError` handling. Delete the analytics fetch and every `recordCloudUsageEvent` call.
  - `App.tsx` and `SpotlightTour.tsx`: drop the usage-event calls. Remove the Insights tab and route.
  - `package.json`: scripts become `dev: vite`, `build: vite build`, `typecheck: tsc --noEmit`. Remove the server deps listed above.
  - `vite.config.ts`: `server.proxy = { '/api': 'http://127.0.0.1:8090' }`, `build.outDir = 'dist'`, `base = '/'`.
  - Then run `npm --prefix web install`.
- [ ] **Step 4: Run:** `npm --prefix web run typecheck && npm --prefix web run build`. Expected: both exit 0. Then rerun Step 2's pytest. Expected: PASS.
- [ ] **Step 5: Commit** `web/` (without `node_modules`, without `dist`) and `.gitignore`.

### Task 2: Format page without inspect

**Files:**
- Modify: `web/src/pages/FormatPage.tsx`
- Test: `tests/test_web_source.py` (add one test)

**Interfaces:**
- Consumes: `api.formatBook`, `api.getCoverSuggestions`, `api.fetchCoverImage` from Task 1's `api.ts` (signatures unchanged from the branch).

- [ ] **Step 1: Failing test** `test_format_page_has_no_inspect_flow`: `FormatPage.tsx` contains none of `inspectManuscript`, `ManuscriptInspectResult`, `cleanMarkdown`, `Inspect structure`, and nothing under `web/src` contains `/api/format/inspect`.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3:** Delete `inspectManuscript` from `api.ts`. Picking a file no longer calls inspect. Title, subtitle and author are typed by the writer, as in the classic UI. Remove the report panel and the "download clean markdown" button. The cover-photo passage comes from the first 600 words of pasted text, or is empty for an uploaded file (Python's `cover-suggestions` accepts `passage=""`). Remove the now-unused `Manuscript*` types from `types.ts`.
- [ ] **Step 4: Run** typecheck, build and pytest. Expected: all pass.
- [ ] **Step 5: Commit.**

### Task 3: Build stamp — built output is provably current

**Files:**
- Create: `tools/web_build.py`
- Modify: `deploy.sh` (preflight)
- Create: `tests/deploy_harness.sh` (moved from the session scratchpad so it survives; derives the repo path from its own location and takes a fresh empty dir as `$1`)
- Create: `web/dist/**` (first committed build)
- Test: `tests/test_web_build.py`

**Interfaces:**
- Produces: `source_hash(root: Path) -> str` and `main(argv: list[str]) -> int` in `tools/web_build.py`.
  - CLI: `python tools/web_build.py` runs `npm --prefix web run build`, then writes `web/dist/.source-hash`.
  - CLI: `python tools/web_build.py --check` exits 0 if the stamp equals `source_hash`, 1 with a message if it is stale or missing.
  - Hash inputs, sorted by POSIX relative path: `web/src/**`, `web/public/**`, `web/index.html`, `web/package.json`, `web/package-lock.json`, `web/vite.config.ts`, `web/tsconfig.json`. Text files (`.ts .tsx .css .html .json .svg .md`) are hashed with `\r\n` replaced by `\n`; everything else as raw bytes.

- [ ] **Step 1: Failing tests** in `tests/test_web_build.py`:
  - `test_hash_ignores_line_endings`: in `tmp_path`, write the same file once with `\n` and once with `\r\n`, as two separate trees. Assert the hashes are equal.
  - `test_hash_changes_with_content`: change one character in `web/src/x.tsx` in a tmp tree. Assert the hash changes.
  - `test_hash_changes_with_rename`: same content at a different path gives a different hash.
  - `test_committed_dist_is_current`: `main(["--check"]) == 0` against the real repo. This is the guard that fails when someone edits `web/src` and forgets to rebuild.
  - `test_check_reports_missing_stamp`: a tmp tree without `dist/.source-hash` returns 1.
- [ ] **Step 2: Run.** Expected: FAIL (no module).
- [ ] **Step 3: Implement** `tools/web_build.py`, then run `python tools/web_build.py`.
- [ ] **Step 4: `deploy.sh` preflight.** After the `app/main.py` check, add: if `$PRE/web/dist/index.html` exists, run `(cd "$PRE" && "$PY" tools/web_build.py --check)`, and die with "built UI is stale - run python tools/web_build.py on the Legion and commit" on failure. A target without `web/dist` is allowed, because Task 4 falls back to classic. Commit the harness as `tests/deploy_harness.sh`, run `bash tests/deploy_harness.sh <fresh-empty-dir>`, and add scenario H: a target whose `web/src` was edited after the stamp. Expected: refused, live HEAD unchanged, 0 restarts.
- [ ] **Step 5: Run** the full pytest suite and the harness. Expected: all pass, H refused.
- [ ] **Step 6: Commit** `tools/web_build.py`, the test, `deploy.sh`, `tests/deploy_harness.sh` and `web/dist/` (including `.source-hash`).

### Task 4: FastAPI serves the React build, classic kept at `/classic`

**Files:**
- Modify: `app/main.py`
- Test: `tests/test_web_serving.py`

**Interfaces:**
- Consumes: `web/dist/index.html`, `web/dist/assets/*` (Task 3).
- Produces: `GET /` serves React, `GET /assets/*` serves the build assets, `GET /classic` serves the old `static/index.html`, and `/static/*` is unchanged (classic needs it).

- [ ] **Step 1: Failing tests:**
  - `test_root_serves_react_build`: `GET /` returns 200, contains `id="root"` and `/assets/`, and its body equals `web/dist/index.html`.
  - `test_assets_served`: the first `/assets/…js` path parsed out of the index returns 200 with a JavaScript content-type.
  - `test_classic_still_reachable`: `GET /classic` returns 200 and contains `/static/app.jsx`.
  - `test_root_falls_back_to_classic_when_dist_missing`: monkeypatch the dist directory constant to a nonexistent path. `GET /` returns 200 with the classic index, and a warning is logged.
  - `test_version_header_on_react_routes`: `X-QS-Version` is present on `/` and `/assets/…`.
  - `test_api_routes_not_shadowed`: `GET /api/health` still returns JSON.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Add a module constant `WEB_DIST = ROOT / "web" / "dist"`. Mount `/assets` only when it exists. `/` returns `WEB_DIST/index.html` if present, else the classic index with `logger.warning("web/dist missing - serving classic UI")`. `/classic` always returns the classic index.
- [ ] **Step 4: Run** the full suite. Expected: all pass.
- [ ] **Step 5: Commit.**

### Task 5: Behavior parity with the classic UI (the 55 fixes)

**Files:**
- Modify: whichever `web/src/pages/*.tsx` the audit shows wrong
- Create: `docs/web-parity.md` (checklist with observed results)
- Test: `tests/qs_e2e_test.py` style Playwright checks, run against a local uvicorn on 8093 with the real waterfall (small, deliberate quota spend)

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Write `docs/web-parity.md`.** One row per behavior, each with its source commit. At minimum:
  - grounding only when a cast name appears in the text, including **uploaded files** (2de1f59; Review Focus 1)
  - Imagined maps default OFF and stay stamped
  - Save/Load map and castings round-trip
  - Promote slots laid out up front (003a75e), progress tied to chunks (87d834b), no "incomplete" while still running (9f082e6), honest word count (d7a71f4), 5,000-word limit (a9fb2e2)
  - `needs_remap` badge and a Remap that finishes (7f904b8, d7a71f4; Review Focus 2)
  - kept blurbs and the New piece button (75c709d), back button between tabs (d71fa51), empty author goes to "Unknown Author" (0aaf28b)
  - Narrate warm-up race (2de1f59): React's NarrateStudio uses a different engine; record what it actually does
  - the Thumbnail hook font scoped to the hook field (2de1f59)
- [ ] **Step 2: Observe each row** in the browser on 8093 and record PASS/FAIL with what was seen. For Review Focus 2, force a provider failure with `WATERFALL_ORDER=` set to a provider whose key is invalid on a second local instance, then confirm `needs_remap` and no template text.
- [ ] **Step 3: Fix each FAIL** in `web/src`, rebuild (`python tools/web_build.py`), and re-observe. Review Focus 1's fix: decide grounding from the extracted file text (`/api/promote/extract` for Promote; for Blurb, extract the same way before deciding).
- [ ] **Step 4: Run** pytest (including `test_committed_dist_is_current`) and typecheck. Expected: all pass. Every parity row is PASS, or is an explicit V-approved difference written in the doc.
- [ ] **Step 5: Commit.**

### Task 6: Version footer in the React UI

**Files:**
- Modify: `web/src/App.tsx`, `web/src/api.ts` (health type gains `version`, `commit`, `build`, `commit_date`), `web/src/styles/index.css`

**Interfaces:**
- Consumes: the `/api/health` shape from `app/main.py` (`f91dcb1`).

- [ ] **Step 1:** Add a test to `tests/test_web_source.py`, `test_react_footer_reads_health_build`: `App.tsx` contains `qs-build` and reads `.build` from the health response. (A static guard; the behavior is observed in Step 3.)
- [ ] **Step 2:** Implement the footer, matching the classic: `v{version} · {commit}`, `· modified` when `build` ends in `-dirty`, a hover title with the commit date, and render nothing when health fails. Rebuild.
- [ ] **Step 3:** Observe on 8093: the footer shows on every tab, with 0 console errors. Run pytest. Commit.

### Task 7: Ship 1.2.0, then retire classic (human-gated)

**Files:**
- Modify: `pyproject.toml` (`1.2.0`), `STATUS.md`
- Later, after V signs off: delete `static/` (except anything `web/` still needs; expected none), remove the `/classic` route and its test, bump to `1.2.1`

- [ ] **Step 1:** Bump to 1.2.0 and update STATUS.md (new UI, how to build: `python tools/web_build.py`). Full pytest, harness, sweep. Commit and tag `v1.2.0` **locally**.
- [ ] **Step 2: STOP.** V pushes or approves the push, then runs `bash deploy.sh`. Verify live: the footer shows `v1.2.0 · <sha>`, every tab renders, `/classic` works, and 0 console errors.
- [ ] **Step 3: STOP.** V uses it with real work and says "retire classic". Then delete classic, bump to 1.2.1, run pytest, commit, tag locally, and stop for the push again.
