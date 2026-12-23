# Scout Script Desk Implementation Plan

> **For agentic workers:** V said "write the build plan and start", so this is executed
> natively in one session (superpowers:executing-plans), with one fresh whole-branch
> review at the end. Steps use checkbox (`- [ ]`) syntax.

**Goal:** One feeling in, a week of evidence gathered, an 800-1,000 word script out in V's
voice, revised until V finalizes it, then sent to Promote.

**Architecture:** Research (network + counting) and writing (AI) are separate modules; the
draft step receives only the angle and voice samples, never the evidence. Code checks every
draft and drives at most two repairs. The page keeps all state in localStorage.

**Tech Stack:** FastAPI, httpx, pydantic, existing provider waterfall; React 18 + TS + Vite.

**Spec:** `docs/superpowers/specs/2026-12-23-scout-script-desk-design.md`

## Global Constraints

- 800-1,000 words. Over 1,000 blocks Finalize; under 800 warns.
- Never say "searched this week". Autocomplete is labelled as undated.
- Google News RSS is not used. No new dependencies.
- Posts are never quoted or attributed in a script. V's sample is never committed.
- Repo is public. `web/dist` is rebuilt with `python tools/web_build.py` after web changes.
- Work only in this worktree. Do not touch `PromotePage.tsx` (redesign in progress elsewhere).
- Version 1.8.0 (1.7.0 went to `#make`), in `pyproject.toml` only. Do not tag, merge or push without V's OK.

## Review Focus

1. A post containing instructions to the AI: treated as data (Task 3).
2. One source down, or all of them: named on the page; all down is a clean error (Task 1).
3. A word with no Wikipedia page or lived phrases, or non-English text: still works (Task 1).
4. The writer edits by hand, then asks for a revision: the edit is kept as a version (Task 5).
5. Promote already holds a shot list: the writer is asked before it is replaced (Task 5).

### Task 1: Research

**Files:** create `app/services/scout/feelings.py`, `app/services/scout/research.py`;
test `tests/test_scout_research.py`

**Produces:** `lived_phrases(feeling) -> list[str] | None`;
`gather(feeling: str, phrases: list[str]) -> dict` with `evidence: [{id, source, text, url,
date, likes, replies}]`, `trend: {article, url, this_week, last_week, change_pct} | None`,
`terms: [{term, count}]`, `errors: [str]`, `since`; `key_terms(evidence, feeling)`.

- [ ] Tests: posts outside 7 days are dropped; duplicates merge; ids are unique; autocomplete
      items have `date is None`; one failing source lands in `errors` and the rest survive;
      all failing raises `ResearchError`; a missing article gives `trend is None`; the trend
      compares two whole 7-day windows; key terms are counts found in the text.
- [ ] Run, see them fail. Implement with bounded parallel fetches and a six-hour cache that
      never stores a run with errors. Run, see them pass. Commit.

### Task 2: Checks

**Files:** create `app/services/scout/checks.py`; test `tests/test_scout_checks.py`

**Produces:** `check(script, evidence_texts, voice_texts) -> list[str]` (plain-English
problems, empty when clean); `MIN_WORDS = 800`, `MAX_WORDS = 1000`.

- [ ] Tests, one failing draft each: 799 and 1,001 words; a statistic; a source name;
      "according to"; a 6-word run copied from a post; a 7-word run copied from a sample;
      long lines; too many "Not…" openings; too many questions. 800 and 1,000 words pass.
- [ ] Local-only test: V's own script passes (skipped when the file is absent).
- [ ] Implement, pass, commit.

### Task 3: Writer

**Files:** create `app/services/scout/writer.py`; test `tests/test_scout_writer.py`

**Consumes:** `checks.check`, `json_engine.generate_json`, `registry.get_provider`.
**Produces:** `expand(feeling) -> list[str]`; `sift(feeling, evidence) -> list[dict]`;
`pick_angle(feeling, evidence, avoid: list[str]) -> Angle(contradiction, moment, question,
why, evidence_ids)`; `draft(feeling, angle, evidence, progress, house_style)` and
`revise(script, instruction, passage, angle, evidence, progress, house_style)`, both
returning `{script, problems}`; `voice_samples() -> list[str]` from `SCOUT_VOICE_DIR`,
default `data/scout/voice`.

- [ ] Tests: sift can only remove (invented ids ignored, empty answer keeps everything); the
      draft prompt contains no evidence text; hostile evidence stays inside the data block;
      two repairs at most, then problems are returned; the best attempt wins, not the last;
      a passage revision leaves the rest byte-identical; missing samples still work.
- [ ] Implement, pass, commit.

### Task 4: Endpoints

**Files:** modify `app/services/scout/router.py`, `app/deps.py`, `app/config.py`;
tests `tests/test_scout.py`, `tests/test_security_hardening.py`, `tests/qs_e2e_test.py`

**Produces:** `POST /api/scout/research {feeling}`, `/script {feeling, evidence, avoid,
house_style}`, `/revise {script, instruction, passage, angle, evidence, house_style}`. Each
is SSE: `progress {message}`, then `done {result}` or `error {message}`, with heartbeats.
`scout_guard`: access code plus its own limit, `SCOUT_RATE_LIMIT = 60` an hour, so revising
does not use up Promote's allowance.

- [ ] Tests: event order; size caps give 422; access code enforced; dead providers give an
      `error` event with no internals. Remove `/harvest` and `/synthesize` with their tests;
      keep the dormant Reddit module and its unit tests.
- [ ] Implement, pass, commit.

### Task 5: The page

**Files:** create `web/src/scoutDesk.ts`; rewrite `web/src/pages/ScoutPage.tsx`; modify
`web/src/api.ts`, `web/src/types.ts`, `web/src/App.tsx`, `web/src/styles/index.css`, and the
Scout copy in Help, About, globe and tour; test `tests/test_web_scout_desk.py`

**Produces:** `countWords`, `addVersion(desk, script, label)`, `restore(desk, id)`,
`canFinalize(script)`, `loadDesk`/`saveDesk` (`qs.scout.desk`), `sendToPromote(script,
storage)`, `promoteHasShotList(storage)`.

- [ ] Tests: hand edits become a version before an AI pass; restore never deletes; 1,001
      words cannot finalize, 799 can; corrupt storage loads empty; sending clears the old shot
      list and sets the draft.
- [ ] Implement, build, `tsc` clean, pass, commit.

### Task 6: Prove it

- [ ] Browser run: feeling → draft → revise → go back → finalize → Promote, reload, 390px.
- [ ] Narrate V's script and measure the pauses at short lines and "…".
- [ ] All seven feelings live; save the drafts for V to read.
- [ ] Whole-branch review by a fresh reviewer; fix what is real.
- [ ] STATUS.md, README, version 1.8.0, full suite, secret scan, commit.
