# Story Map Revival Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The corkboard draws one readable, specifically-labelled string per pair of characters on an untangled board, and the model stops attaching third-party links.

**Architecture:** The model gains a short `label` per relationship. All board geometry moves out of `StoryMapPage.tsx` into a pure module `web/src/corkboard.ts` (threads, label choice, layout, anchors, label placement), tested under Node from pytest like `videoPlan.ts`. The page only renders what the module returns.

**Tech Stack:** FastAPI + Pydantic (Python), React + TypeScript (Vite), Node 24 type-stripping for TS tests, pytest.

**Spec:** `docs/superpowers/specs/2026-12-23-story-map-revival-design.md`

## Global Constraints

- Never fabricate: labels come from the text; blank is allowed; the board never shows the word "other".
- Layout is deterministic: same map in, same positions out. No `Math.random`.
- Positions the writer dragged and saved win over computed ones.
- Maps saved before this change (no `label`) must load and render.
- `web/dist` rebuilt with `python tools/web_build.py`; pytest refuses a stale build.
- Version: bump `pyproject.toml` to the next minor at the end (standing goal #6); never hardcode it elsewhere.
- Repo is public: no keys, IPs or infra in anything committed.

## Review Focus

- A one-character map (no threads) renders a centred card and no SVG errors — pinned in Task 3.
- A 12-character map fits the 1200×680 board with no overlapping cards — pinned in Task 3.
- A relationship whose `with` is an imagined-cast *name* (not an id on the board) is skipped, not drawn to (0,0) — pinned in Task 2.
- An old saved map with `positions` for only some characters places the missing ones without moving the saved ones — pinned in Task 3.
- A legacy over-long note-ish label ("the man she was once going to marry") is trimmed to 3 words on the board — pinned in Task 2.

---

### Task 0: Branch

- [ ] **Step 1:** Confirm with V that the uncommitted 1.5.0 work is committed first (V's call — it is his release). Then `git switch -c story-map-revival` from `main`.

### Task 1: `label` on relationships (backend)

**Files:**
- Modify: `app/services/storymap/models.py` (`Relationship`), `app/services/storymap/engine.py` (map prompt schema + INFERENCE RULES, imagine prompt schema, `_normalize`), `app/services/storymap/grounding.py` (cast-sheet line), `web/src/types.ts` (`CharacterRelationship`)
- Test: `tests/test_storymap.py`, `tests/test_grounding.py`

**Interfaces:**
- Produces: `Relationship.label: str = ""` on the wire; TS `CharacterRelationship.label?: string`.

- [ ] **Step 1: Write the failing tests**

```python
def test_relationship_label_defaults_blank():
    assert Relationship.model_validate({"with": "c2"}).label == ""

def test_map_story_trims_label_to_three_words(monkeypatch):
    # Character c1 with relationship {"with": "c2", "type": "lover",
    #   "label": "the man she once loved"}; c2 exists.
    # after map_story: label == "the man she"
    ...

def test_map_prompt_forbids_third_party_links():
    from app.services.storymap.engine import MAP_SYSTEM_PROMPT, _FAB_MAP_SHAPE
    assert "directly between" in MAP_SYSTEM_PROMPT
    assert '"label"' in MAP_SYSTEM_PROMPT and '"label"' in _FAB_MAP_SHAPE

def test_cast_sheet_includes_label():
    # relationship type="family", label="father", note="her father Elias"
    # rendered line == "  - with Elias (father): her father Elias"
    ...
```

- [ ] **Step 2:** `pytest tests/test_storymap.py tests/test_grounding.py -q` → the 4 new tests FAIL.
- [ ] **Step 3: Implement.**
  - `Relationship.label: str = ""`.
  - Map prompt schema line becomes `{ "with": "c2", "type": "...same enum...", "label": "what c2 is to this character, 1-3 words, in the story's own terms (father, once engaged, shipmate)", "note": "short basis from the text" }`. Same `label` field in the imagine schema.
  - Add to INFERENCE RULES: `- relationships: only those directly between the two characters, stated or clearly shown in the text. A link that exists only through a third character (A is affected by what B did to C) is NOT a relationship between A and B - omit it. "label" uses the text's own words; leave it "" rather than guess.`
  - `_normalize`: `rel.label = " ".join(rel.label.split()[:3])`.
  - Cast sheet: `({rel.label or rel.type or 'other'})`.
  - TS: `label?: string`.
- [ ] **Step 4:** Same pytest command → all PASS; full `pytest -q` green.
- [ ] **Step 5: Commit** `feat(storymap): short text-grounded label per relationship; forbid third-party links`

### Task 2: Threads and label choice (pure TS)

**Files:**
- Create: `web/src/corkboard.ts`
- Test: `tests/test_web_corkboard.py` (same `_node` harness as `tests/test_web_video_plan.py`, `MODULE` → `corkboard.ts`)

**Interfaces:**
- Consumes: `Character`, `CharacterRelationship` from `./types` (`import type` only — Node strips it).
- Produces:
  - `export interface ThreadSide { from: string; label: string; note: string; type: string }`
  - `export interface Thread { key: string; a: string; b: string; label: string; type: string; sides: ThreadSide[] }` — `key` = `"a|b"` with `a < b`; `label` = what the board shows.
  - `export function charId(c: Character, i: number): string` (moved from `qsCharId`)
  - `export function buildThreads(cast: Character[]): Thread[]`

Label rule: among the pair's sides, take the side whose `from` character is more central (higher `importance`; tie → role protagonist; tie → earlier in cast); board label = that side's `label`, else the other side's `label`, else that side's `type` unless it is `"other"`, else `""`. Trim to 3 words. `type` (for colour) = the chosen side's type.

- [ ] **Step 1: Write the failing tests**

```python
def test_one_thread_per_pair_even_when_types_differ():
    # Mara->Tobias sibling, Tobias->Mara family  => 1 thread, 2 sides

def test_label_comes_from_more_central_character():
    # Mara (5) -> Elias label "father"; Elias (4) -> Mara label "daughter"
    # => thread.label == "father"

def test_falls_back_to_other_side_then_type_never_other():
    # central side label "" ; other side label "niece" => "niece"
    # both blank, type "sibling" => "sibling"
    # both blank, type "other"   => ""

def test_relationship_to_name_not_on_board_is_skipped():
    # with: "Captain Ahab" (no such id) => no thread

def test_legacy_map_without_label_and_long_label_trimmed():
    # no label key at all => label from type; label "the man she was once going to marry" => "the man she"
```

- [ ] **Step 2:** `pytest tests/test_web_corkboard.py -q` → FAIL (module missing).
- [ ] **Step 3:** Implement `charId`, `buildThreads` in `web/src/corkboard.ts` per the rule above.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5: Commit** `feat(storymap): one thread per pair with a chosen, never-"other" label`

### Task 3: Layout, anchors, label placement (pure TS)

**Files:**
- Modify: `web/src/corkboard.ts`
- Test: `tests/test_web_corkboard.py`

**Interfaces:**
- Produces:
  - `export interface Box { w: number; h: number }` — board and card sizes.
  - `export function layoutCork(cast: Character[], threads: Thread[], board: Box, card: Box, saved?: Record<string, CorkPosition>): Record<string, CorkPosition>` — top-left corners.
  - `export function anchor(from: CorkPosition, to: CorkPosition, card: Box): { x: number; y: number }` — where the centre-to-centre line leaves `from`'s rectangle.
  - `export function placeLabels(mids: Array<{ x: number; y: number }>, minGap: number): Array<{ x: number; y: number }>` — same order, nudged along y until every pair is ≥ `minGap` apart.

Layout algorithm (deterministic):
1. Order cast by importance desc, protagonist first on ties, then cast order. First goes to board centre.
2. Others start on a ring around it in that order.
3. 300 iterations of force-directed: every pair repels (`k²/d`), every thread attracts (`d²/k`), `k = sqrt(area/n)`, step shrinks linearly to 0; the centre character stays fixed; clamp to board.
4. Overlap pass: while any two card rectangles (plus 16px margin) overlap, push them apart along the axis of smaller overlap; max 500 passes; clamp.
5. Any id in `saved` keeps its saved position; only missing ids are computed (computed ones still avoid saved ones in step 4).

- [ ] **Step 1: Write the failing tests**

```python
def test_layout_is_deterministic():  # two calls, identical output

@pytest.mark.parametrize("n", [1, 2, 6, 12])
def test_no_cards_overlap_and_all_inside_board(n):
    # board 1200x680, card 190x110; rectangles pairwise disjoint; all within bounds

def test_most_central_character_is_at_board_centre():

def test_saved_positions_win_and_missing_are_filled():
    # saved for 2 of 4 ids => those 2 unchanged; other 2 present and not overlapping them

def test_anchor_sits_on_card_border():
    # card at (0,0) 190x110, target far right => anchor.x == 190, 0<=y<=110

def test_labels_are_pushed_apart():
    # two identical midpoints, minGap 24 => distance >= 24
```

- [ ] **Step 2:** `pytest tests/test_web_corkboard.py -q` → new tests FAIL.
- [ ] **Step 3:** Implement `layoutCork`, `anchor`, `placeLabels`.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5: Commit** `feat(storymap): deterministic untangled corkboard layout`

### Task 4: Render the new board

**Files:**
- Modify: `web/src/pages/StoryMapPage.tsx` (delete `computeCorkLayout`, `buildThreads`, `qsCharId`; `CorkBoard` uses `corkboard.ts`), `web/src/styles/index.css` (string hit area, selected-string style, notes popover)
- Test: `tests/test_web_corkboard.py` already covers logic; this task is verified live.

**Interfaces:**
- Consumes: everything Task 2–3 produce. Card box = `{ w: QS_CARD_W, h: 110 }`; board = `{ w: QS_CORK_W, h: QS_CORK_H }`.

- [ ] **Step 1:** `CorkBoard` takes `positions = layoutCork(cast, threads, board, card, map.positions)`; each string is drawn from `anchor(a,b)` to `anchor(b,a)` with the existing gentle curve and `qsRelStroke(thread.type)`; labels at `placeLabels(midpoints, 24)`; empty label → no pill. The single top pin stays as decoration only.
- [ ] **Step 2:** Clicking a string (wide invisible hit path) selects it and shows a small popover with each side's note: `Mara: her father Elias · Elias: Mara's father`. Click elsewhere closes.
- [ ] **Step 3:** `npm --prefix web run typecheck` → no errors. `python tools/web_build.py` → `web/dist is current`.
- [ ] **Step 4: Live check** (server on 8090, Playwright): map the lighthouse story from the spec session and one of V's own stories (ask V which; the Chumpa story is the known one). Screenshot both. Pass = one string per pair, no "other" pills, no string crossing a card, no overlapping pills, no third-party link (e.g. Mara–Rhys "owed Elias a debt"), zero console errors. Drag a card, reload, it stays. Load a map saved before this change, it renders.
- [ ] **Step 5:** Full `pytest -q` green.
- [ ] **Step 6: Commit** `feat(storymap): render readable corkboard strings with notes on click`

### Task 5: Release

**Files:** `pyproject.toml` (version → next minor), `STATUS.md` (short "Story Map revived" section: what changed, what was verified live, known limits), `web/dist` (rebuilt)

- [ ] **Step 1:** Bump version; `python tools/web_build.py`; `pytest -q` green; health shows the new version.
- [ ] **Step 2: Commit** `X.Y.0: Story Map strings you can read`, tag `vX.Y.0` locally. Push and deploy are V's call.
