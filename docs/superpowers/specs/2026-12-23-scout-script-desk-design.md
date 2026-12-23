# Scout as a script desk — design

_2026-12-23. Approved by V._

## Intent

One feeling in (TRUST, LOSS, FAITH, HOPE, SADNESS, JOY, ANGER, or the writer's own).
Scout researches how people are living with it **this week**, picks an angle, and writes
an **800-1,000 word** script in V's voice. The writer revises until it is right, finalizes
it, and sends it to Promote to become a video.

## Goals

- One button from feeling to first draft. The AI picks the angle and says why.
- Revise as many times as needed. **Nothing is final until the writer finalizes it.**
- The research is visible: evidence with dates and links, key terms, what is rising or
  falling.
- The script reads like V's own: one person, one moment, no visible research.

## Non-goals

- No subreddit sources until Reddit approves API access (code stays dormant).
- No change to Promote itself. That is a separate redesign, in progress.
- No accounts, no server-side storage of drafts.

## Anti-goals (fails even if it "works")

- Calling something "searched this week" when the source cannot show that.
- A number, quote, study or person in the script that is not in the evidence.
- Quoting or naming a private person's post.
- Losing a draft, or overwriting the writer's own edits without a way back.

## Approaches

- **A. One button, then revise. ← chosen (V).** Fast. A weak angle is fixed in revision.
- **B. Research, pick one of three angles, then draft.** More control, one more step.
  Its best part survives in A as the "Different angle" button.

## The bar: V's own script

"When Nothing Feels as Big as It Should", written by hand after hours of research. Kept
locally in the git-ignored `data/scout/voice/`, never committed. Measured:

- 828 words over 146 lines, averaging 5.7 words a line; the longest line is 15.
- 67 "you" words, one "we", no "I". No numbers, sources, names or headlines.
- Plain vocabulary. The hardest words are ones like "indifferent" and "expectation".
- One question in the whole piece, 82% of the way through. Everything turns on it.

Its shape: a moment that should feel big → it fades → you blame yourself → it repeats →
it spreads to how you treat other people → the one question → a new way to see it. It
ends without advice.

So the research **chooses the truth and then disappears**. Scout writes toward this shape
and rhythm without copying lines. One sample teaches one shape, so more samples are
needed or every script will come out as this one.

Known risk: 15 lines open with "Not", "No" or "Nothing". It works here, but an AI will
overdo it, so the check caps it.

## The page

**1. Feeling.** Seven chips plus a text field. Main button: "Research and write".

**2. The desk.** Script on the left, research on the right.

- Script: directly editable, live word count, the angle in one line above it.
- Revise bar: a free-text instruction ("colder, less about the holidays") plus
  Different angle / Shorter / Longer / Plainer. Select a passage first to revise only
  that passage.
- Versions: every AI pass and every finalize is kept. Click one to go back.
- Research: evidence grouped by source with date and link, key terms, and the reader
  trend. Any item can be removed so later passes stop using it.

**3. Finalize.** Locks the version and unlocks **Send to Promote**, Copy and Download.
Editing again unlocks it. Finalize is blocked over 1,000 words, because Promote and
Narrate refuse those; under 800 warns but allows.

Drafts live in the writer's browser and survive a reload.

## Research

| Source | What it honestly shows | Status on 2026-12-23 |
|---|---|---|
| Bluesky search | Public posts, dated, with likes and replies | Works, no key |
| Wikipedia pageviews | Readers per day, this week against last | Works, no key |
| Search autocomplete | What people type. No dates, no volume | Works, already built |
| GDELT news | Dated news coverage | Terms allow it with a citation; API failed 3 of 3 tries (two 429s, one timeout) |
| Guardian API | Dated articles | Needs a free key, non-commercial use only |
| Google Trends API | Real search interest | Invite-only alpha; V to apply |
| YouTube Data API | Videos published this week | Needs a key; not tested |

**Not used: Google News RSS.** The feed's terms limit it to personal, non-commercial
feed readers.

Launch needs only the three working sources. News is added if GDELT proves reliable
or V supplies a Guardian key. A source that fails is named on the page.

Bare words return junk (JOY gives Joy Behar; TRUST gives trust banks), so each feeling
expands into lived phrases ("lost my trust", "hard to trust again"). The seven chips use
a hand-written list; other words are expanded by the AI. An AI pass then drops
off-topic items by id. It can only remove items, never add or reword them.

Key terms and trends are **counted by code**, never written by the AI.

## Writing

1. **Sift**: keep relevant evidence by id.
2. **Angle**: one lived contradiction, the everyday moment that shows it, and the evidence
   ids behind it.
3. **Draft**: from the angle and the voice samples only. The draft step never sees the
   headlines or posts, so it cannot recite them.
4. **Check, by code**: length is 800-1,000 words; no source names, statistics or
   quoted people; no private post is reproduced; no line lifted from a voice sample; line
   length and "Not…" openings stay near the samples.
5. **Fix**: at most two repair passes. If it still fails, show the draft with the
   problem marked. Never hide it.

Revisions go through steps 4 and 5 as well. The code check cannot catch every
unsupported claim, so the page says to read before finalizing.

The old prompt box becomes an optional "House style" setting, closed by default. A saved
prompt is offered there, not applied silently: it was written to produce findings, not a
script.

**Model:** start on the current AI. Its one-prompt trial returned 1,371 words and read
like a roundup. Before release, V reads drafts from the current AI and a stronger
paid model blind, against V's own script. V decides whether to pay.

## Server

- `POST /api/scout/research`, `/script`, `/revise`: same access code and rate limit as
  today, with streamed progress for the slow ones.
- Feeling, instructions, script and evidence all have size caps.
- Source text is untrusted: it is passed to the AI as data, never as instructions.
- Research is cached per feeling for six hours.
- `/harvest` and `/synthesize` are removed once the new page replaces the old one.

## Working alongside the Promote redesign

- Built in a separate worktree and branch, because another session is using this folder.
- Handoff is one small shared function that puts the script in Promote's text box. It
  targets today's Promote, and moves to the new Script step at the swap.

## Tests

- Source parsing, date windows, one source failing, all sources failing.
- Length, number and quotation checks, including drafts that must fail.
- Hostile text inside a post does not change the instructions.
- Narration: listen to V's script in Narrate and confirm the short lines and "…" are
  heard as pauses. Not checked yet.
- Browser run: feeling → draft → revise → go back → finalize → Promote, plus a reload.
- All seven feelings, live, read by V before release.

## Builder's calls (V can overrule)

Seven chips; six-hour cache; two repair passes; under 800 warns rather than blocks;
posts are paraphrased, never quoted; versions kept in the browser only.
