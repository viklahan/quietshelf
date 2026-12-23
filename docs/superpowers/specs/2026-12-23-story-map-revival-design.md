# Story Map revival — short design

_2026-12-23. V: "it shows mangled corkboard links and then half-assed relationships …
I think we can bin it if needed, unless we can really make it work." Decision: revive._

## What's wrong (reproduced on a 6-character story, 2026-12-23)

1. **Duplicate strings.** `buildThreads` (`web/src/pages/StoryMapPage.tsx`) de-dupes by
   pair **+ type**, and each relationship is stored from both sides, so Mara→Tobias
   "sibling" and Tobias→Mara "family" draw two strings. 11 strings for 6 people.
2. **Vague labels.** Strings show the coarse `type` ("other" ×5, "family") while the
   specific text-grounded `note` ("once engaged to Elias") is never on the board.
3. **Tangled layout.** Cards sit on a ring with hash jitter; every string leaves from
   one pin at the card's top, so strings bundle, cross cards, and labels collide.
4. **Indirect links (model).** Mara→Rhys came back as "Rhys owed Elias a debt" — a
   Rhys–Elias fact attached to Mara. The prompt does not forbid third-party links.

The data is otherwise good: notes are specific and grounded.

## Approaches

- **Fix in place (chosen).** Keep the cards V likes; fix data shape, prompt and drawing.
- Rebuild on React Flow: new dependency and a restyle of cards that already work;
  the defects are in our de-dupe, labels and layout, which a library wouldn't fix.
- Bin it: V's own note — it is wired into Blurb, Promote and castings; more work
  than the fix, and loses the grounding that is the app's differentiator.

## Design

**Model output** (`app/services/storymap/engine.py`, `models.py`):
- `Relationship` gains `label: str = ""` — what the other character is to this one,
  1–3 words, in the story's own terms ("father", "once engaged", "shipmate", "uncle").
- Prompt rules added: label must come from the text, never inferred; only relationships
  **directly between the two characters** — a link that exists only through a third
  character is not a relationship; omit rather than guess.
- `sanitize`/engine post-pass: trim label to 3 words; blank label is allowed.

**Pairs** (frontend, pure function, tested Python-side like `videoPlan`):
- One string per unordered pair, whatever the types. Merge both sides' label + note.
- Board label = the more central character's label for the other (importance, then
  protagonist), shown as e.g. "father" near Elias's end of the Mara–Elias string.
  Falls back to the other side's label, then `type`, then nothing (never "other").
- Click a string → both sides' notes ("Mara: her father Elias · Elias: Mara's father").
- String colour keeps the existing type palette (`qsRelStroke`).

**Layout** (pure function, deterministic — same map, same board every time):
- Protagonist (or highest importance) in the centre; others placed by a small
  force-directed pass (repel cards, pull connected pairs) with fixed seed order,
  then a collision pass so no two cards overlap.
- Strings attach where the line between card centres meets each card's border, not a
  shared pin; label sits on the string's midpoint, nudged apart when two collide.
- Positions the writer dragged and saved still win over the computed layout.

**Compat:** maps saved before this change have no `label` — they still render (type
fallback) and de-dupe correctly. `grounding.py` includes the label in the cast sheet
when present.

## Not in scope

Imagine mode changes, the List view, "Your story" background mapping (that's the
site-wide project), the 3,000-word copy fix (folds into "Your story").

## Done when

On the lighthouse story and one of V's own: one string per pair, no "other" labels
where the text says more, no string crossing a card, no overlapping labels, no
third-party links; 6-character board readable at a glance. Tests for pairing, label
choice and layout non-overlap; existing tests green.
