# Promote video flow (`#make`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A four-step video maker at `#make` (Script → Scenes → Voice → Video) built beside the old Promote page, with clips that arrive with the scenes, a 1,000-word cap, and Download MP4. The YouTube upload panel is **not** in this plan: it waits on the Phase 0 spike, which needs V's Google OAuth client ID.

**Architecture:** The server gets one cap and one new stream event (`clips`). The browser gets a pure, tested flow-state module (reducer + persistence + button logic), a footage cache shared by prefetch and `FootagePicks`, and a `pages/make/` page that reuses the 1.5.0 engines (`narration`, `videoPlan`, `videoDraw`, `videoExport`) rather than rewriting them.

**Tech Stack:** FastAPI + pytest; React 18 + TypeScript + Vite; Node 24 type-stripping for TS unit tests (the `_node` harness in `tests/test_web_video_plan.py`).

**Spec:** `docs/superpowers/specs/2026-12-23-promote-video-flow-design.md`

## Global Constraints

- Branch `promote-video-flow`, stacked on `story-map-revival` (both rebuild committed `web/dist`).
- Scripts are capped at **1,000 words** for the whole flow; `/api/promote` and `/api/promote/stream` enforce it server-side. The shared `config.MAX_WORDS` (used by Story Map and the CLI) is **not** changed — a new `config.PROMOTE_MAX_WORDS = 1000`.
- The new flow uses its own localStorage keys (`qs.make.*`); the only shared key is `qs.promote.castings`.
- Audio lives in IndexedDB, never localStorage.
- Copy: "Find my scenes", "Next: Voice →", "Next: Video →", "N of M scenes have a clip", "Next: Voice — N scenes without a clip". No "Map", no "Found it" checkbox.
- `#make` is reachable by URL only — not in the nav — until the swap.
- After any `web/src` change: `python tools/web_build.py` (pytest and `deploy.sh` refuse a stale build).
- Repo is public: sweep every commit; never stage `brag-output/` or `.env*`.
- Version: this lands as **1.7.0** in `pyproject.toml` only.

## Review Focus

1. A script pasted with Windows line endings, a title line and `[music]` tags — the word count shown in Step 1 must match the server's cap check (both count `split()` words of the raw text), so the button never says OK and the server then refuses.
2. Reloading the page in the middle of Step 3 — scenes, picks and step restore from localStorage; the recording restores from IndexedDB only when its key (scene texts + voice) still matches, otherwise the Voice step says it needs recording.
3. Pexels down or the site budget spent during "Find my scenes" — the scenes still stream and the flow still works; each scene falls back to loading clips on select.
4. Switching scenes fast in Step 2 — a late clip answer for scene 3 never lands on scene 4 (FootagePicks' request-id guard must survive the cache path).
5. Editing the script in Step 1 after scenes exist — a confirm first, then scenes, picks and voice are cleared together, never partly.

---

### Task 1: Server — 1,000-word cap and clips streamed with scenes

**Files:**
- Modify: `app/config.py` (add `PROMOTE_MAX_WORDS = 1000`)
- Modify: `app/services/promote/router.py` (`promote`, `promote_stream`, its `event_stream`)
- Modify: `app/services/promote/footage.py` (add `budget_left() -> int`)
- Modify: `app/ratelimit.py` (add `RateLimiter.remaining(key) -> int`)
- Test: `tests/test_promote.py`

**Interfaces:**
- Produces: SSE event `{"type": "clips", "segment_id": int, "term": str, "clips": [FootageClip...], "has_more": bool}` sent after the `chunk` event that carries that segment. Never sent for a segment whose search failed or was skipped.
- Produces: 422 `"Scripts are limited to 1,000 words for now - this one has N."` from both endpoints when `len(script.split()) > 1000`.

- [ ] **Step 1: Write the failing tests** in `tests/test_promote.py`:
  - `test_promote_refuses_over_1000_words` and `test_promote_stream_refuses_over_1000_words`: 1,001 words → 422, detail contains `"1,000 words"` and `"1001"`; 1,000 words passes the cap check (monkeypatch the mapper as existing tests do).
  - `test_stream_sends_clips_after_each_scene`: monkeypatch `footage.search_clips` to return `{"clips":[{"id":1,...}], "has_more": True}`; parse the SSE body; every `chunk` segment id has exactly one `clips` event with that `segment_id`, appearing after its chunk event, `term == segment.search_terms[0]`.
  - `test_stream_survives_footage_failure`: `search_clips` raises `FootageUnavailable` → stream still ends with `done`, zero `clips` events, no `error` event.
  - `test_stream_skips_clips_when_budget_low`: monkeypatch `footage.budget_left` → `5` with 6 segments → zero `clips` events, `search_clips` never called.
- [ ] **Step 2: Run** `pytest tests/test_promote.py -q -k "1000 or clips or footage_failure or budget"` — Expected: 5 FAIL.
- [ ] **Step 3: Implement.** `RateLimiter.remaining(key)` = limit minus hits inside the window. `footage.budget_left()` = `_site_limiter.remaining("pexels")`. In `event_stream`, after yielding a chunk: if `budget_left() > len(segments) + 20` (20 kept back for writers browsing), submit `search_clips(seg["search_terms"][0], orientation="", page=1)` per segment to a module-level `ThreadPoolExecutor(max_workers=4)`; yield finished futures' `clips` events in the same poll loop that emits heartbeats (do not block the next chunk on them); before `done`, drain the outstanding futures with a 15s total ceiling, dropping any not done. Catch `FootageUnavailable` and any `Exception` per future (log `footage_prefetch_failed`).
- [ ] **Step 4: Run** `pytest tests/test_promote.py -q` — Expected: all pass.
- [ ] **Step 5: Commit** `feat(promote): 1,000-word cap; stream each scene's first clips with it`

### Task 2: Flow state (pure)

**Files:**
- Create: `web/src/make/flowState.ts`
- Test: `tests/test_web_make_flow.py` (node harness copied from `tests/test_web_video_plan.py`)

**Interfaces:**
- Produces:
  - `type Step = 'script' | 'scenes' | 'voice' | 'video'`
  - `interface FlowState { script: string; shape: 'horizontal'|'vertical'|'square'; grounded: boolean; title: string; scenes: ShotListCard[]; mapping: boolean; voice: string; voiceKey: string; step: Step; selected: number }`
  - `type FlowAction = {type:'script', text} | {type:'shape', shape} | {type:'grounded', on} | {type:'mapStart'} | {type:'scenes', cards: ShotListCard[]} | {type:'mapDone', title} | {type:'pick', index, clip: FootageClip|null} | {type:'durations', durs: Array<{index:number;seconds:number}>} | {type:'voice', id} | {type:'voiced', key} | {type:'step', step} | {type:'select', index} | {type:'reset'}`
  - `flowReducer(s: FlowState, a: FlowAction): FlowState`; `initialFlow(): FlowState`
  - `loadFlow(raw: string | null): FlowState`; `saveFlow(s): string` — key `qs.make.flow`, `version: 1`; bad JSON / wrong version → `initialFlow()`.
  - `countWords(text: string): number` (same `split(/\s+/)` rule as the server's `split()`), `MAKE_MAX_WORDS = 1000`
  - `mainButton(s: FlowState): { label: string; to: Step | 'map' | null; disabled: boolean; why: string }`
  - `sceneVoiceKey(scenes, voice): string`
- [ ] **Step 1: Write the failing tests:**
  - `test_script_edit_after_scenes_clears_scenes_picks_and_voice` — `script` action when `scenes.length > 0` → `scenes == []`, `voiceKey == ''`, `step == 'script'`.
  - `test_pick_keeps_voice` — `pick` leaves `voiceKey` unchanged.
  - `test_voice_change_clears_voice_key`.
  - `test_main_button_labels`: empty script → `disabled`, `why` mentions 100 words; 1,001 words → disabled, `why == "Scripts are limited to 1,000 words for now - this one has 1001."`; 300 words, no scenes → `"Find my scenes"`, `to:'map'`; scenes with 2 unpicked on step scenes → `"Next: Voice — 2 scenes without a clip"`; all picked → `"Next: Voice →"`; on voice with `voiceKey !== sceneVoiceKey(...)` → disabled, `why` "Record the voice first"; recorded → `"Next: Video →"`; on video → `label:"Download MP4"`, `to:null`.
  - `test_count_words_matches_server_split` — `"a\r\nb  [music]\tc"` → 4.
  - `test_load_flow_survives_garbage` — `null`, `"{"`, `{"version":0}` → equal to `initialFlow()`; round-trip `loadFlow(saveFlow(s))` equals `s` with `mapping` forced `false`.
  - `test_durations_rewrite_scene_times` — reuse the expectation `applyRealDurations` gives today (copy its logic from `PromotePage.tsx:630` into the reducer).
- [ ] **Step 2: Run** `pytest tests/test_web_make_flow.py -q` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `web/src/make/flowState.ts`. `toCard` moves out of `PromotePage.tsx` into `web/src/make/cards.ts` (exported, `PromotePage` imports it) so both pages map segments identically.
- [ ] **Step 4: Run** — Expected: PASS; `npm --prefix web run typecheck` clean.
- [ ] **Step 5: Commit** `feat(make): flow state with persistence and one main button`

### Task 3: Footage cache, prefetch and shimmer

**Files:**
- Create: `web/src/make/footageCache.ts`
- Modify: `web/src/components/FootagePicks.tsx` (read/write the cache; shimmer while `busy && !clips.length`)
- Modify: `web/src/styles/index.css` (`.qs-clipshimmer`)
- Test: `tests/test_web_make_flow.py` (same file, new tests)

**Interfaces:**
- Produces: `cacheKey(term, orientation, page): string`; `putClips(key, res)`, `getClips(key): {clips, has_more} | undefined` (in-memory `Map`, max 200 entries, oldest evicted); `prefetch(term, orientation, fetcher): Promise<void>` — no-op when cached or in flight (dedupes concurrent calls by key).
- Consumes (Task 1): `clips` SSE events → `putClips(cacheKey(term, orientation='', 1), {clips, has_more})`.
- [ ] **Step 1: Write failing tests:** `test_prefetch_dedupes_in_flight` (two calls, fetcher called once); `test_cache_evicts_oldest_past_200`; `test_cache_key_normalises_term_spacing_and_case` (matches the server's `" ".join(term.split()).lower()`).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement**, then in `FootagePicks.load(1, [])` check `getClips` first and skip the network on a hit; keep the `requestRef` id guard on both paths. Shimmer: three clip-shaped boxes with the `qs-clipshimmer` animation, `aria-busy="true"`.
- [ ] **Step 4: Run** tests + typecheck — Expected: PASS.
- [ ] **Step 5: Commit** `feat(make): clip cache with prefetch; shimmer instead of empty boxes`

### Task 4: `#make` frame, Step 1 Script, Step 2 Scenes

**Files:**
- Create: `web/src/pages/make/MakePage.tsx` (frame: step bar, main button, scene list, drawer), `web/src/pages/make/ScriptStep.tsx`, `web/src/pages/make/ScenesStep.tsx`
- Modify: `web/src/App.tsx` (`'make'` in `QS_VALID_TABS`, route to `MakePage`; **not** added to the nav)
- Modify: `web/src/styles/index.css` (`.qs-make*`)
- Modify: `web/src/api.ts` (`PromoteStreamHandlers.onClips?: (evt) => void`, dispatched for `type === 'clips'`)

**Interfaces:**
- Consumes: Task 2 `flowReducer`/`mainButton`/`loadFlow`/`saveFlow`; Task 3 `putClips`/`prefetch`; `promoteStream`, `promoteExtract`; `FootagePicks`.
- Castings: read/write `qs.promote.castings` with the same shape the old page uses (`Record<name, {url}>`); a pick on a scene whose `cast` is non-empty records `{url: clip.url}` for each name not already cast; a later scene naming a cast character shows "You used this clip for <name>" with a one-click "Use it" (picks the remembered clip if its URL passes `safeHttpUrl`).
- [ ] **Step 1:** Write `test_app_routes_make_but_nav_does_not_list_it` in `tests/test_web_make_flow.py` as a source check (App.tsx contains `'make'` in `QS_VALID_TABS`; the nav list does not) — run, Expected FAIL.
- [ ] **Step 2:** Build the frame and the two steps per the spec's "Frame", "Step 1" and "Step 2" sections. Step 1 shows live `countWords`, read time, shape, Story Map grounding opt-in, file drop via `promoteExtract`, "New piece" behind a `confirm`-free inline "Clear everything? Yes / Keep" (no browser dialogs). Step 2: on select, `prefetch` the next two scenes' first term; "Remap" shows only on scenes with `needsRemap` (same call the old page makes).
- [ ] **Step 3:** typecheck, `python tools/web_build.py`, `pytest -q` — Expected: all pass.
- [ ] **Step 4: Live check** on 8090 with the lighthouse story and a 1,000-word stranger-shaped script (pasted with a title line and blank-line paragraphs): record seconds from "Find my scenes" to every scene showing clips — before (old `#promote`, scrolling each scene into view) and after (`#make`). Both numbers go in the commit message.
- [ ] **Step 5: Commit** `feat(make): script and scenes steps at #make`

### Task 5: Step 3 Voice

**Files:**
- Create: `web/src/make/audioStore.ts` (IndexedDB `qs-make`, store `voice`, key = `sceneVoiceKey`), `web/src/pages/make/VoiceStep.tsx`
- Modify: `web/src/narration.ts` — add `narrateOne(segment: Speakable, voice): Promise<NarratedSegment>` (extracted from the `narrate` loop; `narrate` calls it)

**Interfaces:**
- Produces: `saveVoice(key, n: Narration): Promise<void>`, `loadVoice(key): Promise<Narration | null>` (null on any IndexedDB error — never throws to the page).
- Consumes: Task 2 `voice`/`voiced`/`durations` actions.
- [ ] **Step 1:** `test_narrate_one_is_used_by_narrate` source check (narration.ts `narrate` calls `narrateOne`) — FAIL, then refactor, then PASS. Existing narration tests must still pass.
- [ ] **Step 2:** Build per spec "Step 3": voice picker; record all; per-scene "Redo this scene" (replaces one segment, re-saves, re-dispatches `durations`); read-along highlight reused from `NarrateStudio`; changing voice says "This re-records every scene" inline before doing it; on mount, `loadVoice(sceneVoiceKey)` restores silently.
- [ ] **Step 3:** typecheck, build, `pytest -q` — PASS. Live: record, reload mid-step, voice restored; redo scene 2 only.
- [ ] **Step 4: Commit** `feat(make): voice step with per-scene redo, kept across reloads`

### Task 6: Step 4 Video, drawer, 1.7.0

**Files:**
- Create: `web/src/pages/make/VideoStep.tsx`, `web/src/pages/make/ExtrasDrawer.tsx`
- Modify: `pyproject.toml` (1.7.0), `STATUS.md`

**Interfaces:**
- Consumes: `buildPlan`, `buildCaptions`, `drawFrame`, `exportVideo(job: ExportJob)`, `stitch`, `floatToWavBlob`.
- [ ] **Step 1:** Build per spec "Step 4" minus the YouTube panel: preview with captions, Fade (Cut / Short / Long), captions on/off, Download MP4 as the main button with real progress and Cancel. In its place a quiet line: "Upload to YouTube is coming." Drawer (all steps, closed by default): shot list text copy, WAV download, per-clip links, thumbnail tool.
- [ ] **Step 2:** Bump to 1.7.0; STATUS.md section "1.7.0: Make a video at #make (beside Promote)".
- [ ] **Step 3:** typecheck, build, `pytest -q` — PASS. Restart 8090 (kill the reload worker tree); health shows `1.7.0+<commit>`. Live end to end on a stranger-shaped 1,000-word script: map → pick → voice → MP4 plays in a browser.
- [ ] **Step 4: Commit** `1.7.0: make a video at #make`; tag `v1.7.0` locally. No push, no deploy.
