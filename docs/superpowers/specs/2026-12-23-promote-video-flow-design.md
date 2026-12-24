# Promote as a video maker — design

_2026-12-23. Decided with V in conversation; mockups in `.superpowers/brainstorm/` (local, gitignored)._

## Intent

Promote's job is now **making a finished video and putting it on YouTube**. Today the
page has no structure: up to eight controls in one row above a long column of scene
cards, and three "studios" (Thumbnail, Narrate, Make video) that each replace the page
with their own back button. Narrate and Make video each record the voice separately,
and a page reload loses the recording. The overhaul turns Promote into one guided path
with a consistent frame, so a writer always knows where they are and what to do next.

V's words: "the buttons are just everywhere, no structure to the pages"; "MP4 is the
point"; "we are in no hurry … want to have the best user experience."

## Goals

- One path: **Script → Scenes → Voice → Video**, with a step bar and one main button
  per step that moves forward.
- **Editor layout** (V picked option B): scene list on the left, the work for the
  selected scene on the right. Same frame on every step.
- Voice is recorded **once**, shared by every step, and **survives a page reload**.
- The finish line is **one-click upload to the writer's own YouTube channel**, with
  title/description/tags/thumbnail/visibility prefilled and editable. Download MP4 stays.
- The shot-list tools (`.md` / `.csv` export, Pixabay / Coverr / Mixkit links) move into
  one **"Other ways to use this"** drawer.

## Non-goals

- No change to the visual style (colors, fonts, the warm dark theme). This is structure.
- No change to the other tabs (Format, Blurb, Story Map, Scout) or the top nav.
- No server-side video work. Rendering stays in the browser (1.5.0 engines).
- No user accounts on Quiet Shelf. YouTube sign-in is Google's, held in the browser.

## Anti-goals (fails even if it "works")

- Ever saying "Published" when YouTube has the video locked as private. The UI states
  what YouTube actually did, read back from YouTube's response.
- Breaking today's Promote for real users while the new one is being built.
- Our server ever seeing a Google token or the video file.
- Silently throwing away a writer's voice recording or clip picks.

## Approaches considered

1. **Rebuild Promote in place.** Cleanest end state; `main` is torn up for the whole
   build and hotfixes to today's Promote land mid-rebuild.
2. **Build next to the old one, then swap. ← chosen.** New flow at a hidden route
   (`#make`); old Promote untouched until the new one is better everywhere, then it
   takes over the Promote tab and the old page is deleted. Costs temporary duplication.
3. **Reshape the current page in increments.** Small releases, but users see awkward
   in-between states and the in-between code is thrown away.

V chose 2: no hurry, real users on prod, two previous shares broke publicly.

## Phase 0 — YouTube upload spike (throwaway, first)

The biggest unknown, run before any UI work because it can change the Video step.

**Question:** can a browser page sign a user in with Google and upload an MP4 straight
to their channel, with no token or video passing through our server?

**Plan:** a single standalone HTML page (not part of the app, not committed to `web/`),
using Google Identity Services' token client for the `youtube.upload` scope and the
YouTube Data API resumable upload (`videos.insert`). Upload one small MP4 made by 1.5.0
to V's channel, visibility requested = unlisted.

**Record, as observed facts:** whether sign-in works from `localhost`; whether the
resumable upload works from the browser (CORS); what visibility YouTube actually
assigned (expected: private, per Google's docs for unverified projects created after
2020-07-28); the consent screen the user sees (expected: an "unverified app" warning);
upload speed for a ~20 MB file; whether `thumbnails.set` works the same way.

**Needs from V:** a Google Cloud project with the YouTube Data API v3 enabled, an OAuth
consent screen (External, testing mode, V as a test user), and an OAuth **Web** client
ID with `http://localhost:<port>` as an authorized JavaScript origin. Client ID only —
no secret is used or needed.

**Outcomes:** works → build the Video step as designed. Fails on CORS or tokens → stop
and bring options back to V (do not quietly add a server relay; that would break the
"server never sees the video" anti-goal and is V's call).

## The flow

All of it lives in a new `web/src/pages/make/` folder (builder's call on exact names),
reached at `#make`, not linked in the nav until the swap.

### Frame (every step)

- Step bar: four steps, each showing done / now / not yet. Clickable both directions.
- Top-right: exactly **one** main button ("Find my scenes →", "Next: Voice →",
  "Next: Video →", "Upload to YouTube").
- Left: scene list (number, time range, first words, a thumbnail of the picked clip or
  an empty dashed slot). Right: the selected scene's work area.
- Under the work area: the "Other ways to use this" drawer, closed by default.
- Narrow screens: the scene list folds above the work area.

### Step 1 — Script

Large text area (paste) plus file drop (.docx/.txt, same as today). Side panel: shape
(Wide 16:9 / Tall 9:16 / Square) and Story Map grounding (same opt-in as today). Word
count and read time. Main button "Find my scenes" (replaces the jargon "Map").
Same `/api/promote` call and streaming as today, including the progress line.

### Step 2 — Scenes

Left list; right = selected scene: its text, mood tag, a large preview of the picked
clip, three Pexels clips + "More clips" (reuse `FootagePicks`). Picking a clip is one
click; the "Found it" checkbox goes away (a picked clip *is* found). Header shows
"N of M scenes have a clip". Remap-unmapped stays, but only appears when needed.
Moving on with empty scenes is allowed (they render dark, as in 1.5.0); the button
says so ("Next: Voice — 2 scenes without a clip").

### Step 3 — Voice

Voice picker (the three Kokoro voices) above. Right = the selected scene's text with
the read-along highlight (from Narrate). Play, and **Redo this scene** (re-records one
scene, not all). Recording stored in **IndexedDB** keyed by the scene texts + voice, so
a reload restores it. Changing voice re-records everything and says so first. Real
durations flow back into the scene times (as `applyRealDurations` does now).

### Step 4 — Video

Left/main: preview with captions + clip/voice timeline (reuse `VideoStudio`'s preview
and `videoPlan`/`videoDraw`). "Download MP4" (reuse `videoExport`).
Right panel — YouTube:
- Title (prefilled from Story Map title or the detected title), description (prefilled
  from the last kept Blurb when there is one, else the opening lines), tags, thumbnail
  (default a frame from scene 1; option to open the thumbnail tool), visibility
  (Public / Unlisted / Private, default Unlisted).
- "Sign in & upload to YouTube": Google sign-in popup → renders the MP4 if not already
  rendered → resumable upload with a real progress bar → result read back from YouTube:
  the video link, and the **actual** privacy status. If YouTube made it private, say so
  plainly with a link to YouTube Studio.
- Until Google's review is passed, a standing note: "Uploads land as private."

### Going back

Back to Scenes and swapping a clip keeps the voice. Editing the script in Step 1 after
scenes exist warns first, then starts over (scenes, picks and voice are tied to the text).

## State

One flow state object (script text, shape, grounding choice, scenes, picked clip per
scene, voice id, current step, selected scene), held in one place (`useReducer` or
similar — builder's call) and saved to localStorage on change. Audio lives in IndexedDB.
The old Promote's keys (`qs.promote.lastresult`, `qs.promote.castings`,
`qs.draft.promote`) are **not** shared during the side-by-side period — the new flow
uses its own keys so the two pages cannot corrupt each other. At swap time, migrate the
old last result once if present (builder's call).

## The swap (end of the build)

When the new flow beats the old page on every step (checked by V, on prod-shaped input,
including a stranger-shaped script per the testing blind spot): Promote tab points at
the new flow, old `PromotePage`/`NarrateStudio`/`VideoStudio` page code is deleted,
`#make` redirects to `#promote`. Version bump: the swap release is a minor (1.6.0 or
next free minor), per standing goal #6.

## Google's review (V's track, runs alongside)

To lift the private lock, the Google Cloud project needs the OAuth app verification
and the YouTube API Services compliance audit. That needs a public privacy policy page
and a demo video, and it takes real time. Until it passes: uploads are private, the
upload quota is the default, and sign-in shows Google's unverified-app warning. The UI
must stay honest about all three.

## Constraints

- Repo is public: no client IDs in committed code that shouldn't be there (an OAuth
  web client ID is public by design, but it goes in config, not hardcoded), no tokens.
- `web/dist` must be rebuilt and stamped (`tools/web_build.py`) — pytest and
  `deploy.sh` refuse a stale build.
- Pure logic gets Python-side tests the way `videoPlan` does (`tests/test_web_*`).
- 1.5.0 (Make video) is still uncommitted; the new flow builds on its engines.

## V's decisions after the builder check

- **Who sees the YouTube button before Google's review passes:** only allowed
  accounts. Everyone gets Download MP4. The upload button is shown when a server
  config flag says uploads are open, or when the writer has opted in as a known
  tester (builder's call on the mechanism — e.g. a config list of tester emails
  checked after Google sign-in, with a plain "this account isn't enabled for
  uploads yet" if Google blocks them). The swap does **not** wait for Google.
- **Scripts are capped at 1,000 words — for the whole flow, for now** (V, 2026-12-23,
  superseding an earlier "longer scripts get scenes only" answer). Reason: every script
  spends shared rate limits (LLM scene mapping, Pexels' site-wide hourly budget).
  Step 1 shows the live count and blocks "Find my scenes" over 1,000 with a plain
  sentence; `/api/promote` enforces the same cap server-side so the limit can't be
  bypassed (this also caps the old Promote page — intended). Longer scripts are a
  later, separately planned feature.

## Carried over from the old page (calls made after the builder check)

- **Castings** (the per-character clip memory) stays. It is Story Map's data too, so the
  new flow reads and writes the existing `qs.promote.castings` key — the one exception to
  "own keys". Picking a clip for a scene that names a character records the casting
  automatically (no checkbox, no link field); a later scene naming the same character
  shows "You used this clip for X" with one click to reuse it.
- **Fade** (Cut / Short / Long) and **captions on/off** stay, in the Video step.
- **WAV download** (voice only) and **per-clip download** move into the drawer.
- **New piece** (clear everything) lives in Step 1, behind a confirm.
- **Thumbnail tool** returns its image to the YouTube panel's thumbnail field.
- **YouTube client ID** comes from the server at runtime (a config value in `.env`,
  served to the page), never baked into the committed `web/dist`.
- **Quota exhausted:** when YouTube refuses for quota, the panel says uploads are full
  for today and offers Download MP4. Phase 0 records the real per-upload quota cost.

## Left to the builder

File and component names, the state container, exact copy beyond what is quoted above,
the IndexedDB wrapper, the thumbnail-frame picker details, and drawer styling.

## Clips that don't sit empty (V, 2026-12-23: "slow, scenes sit empty while clips load")

- **Clips arrive with the scenes.** As `/api/promote/stream` sends each chunk of scenes,
  the server searches Pexels for each scene's first search term (concurrently, through
  the existing 6h cache and site-wide budget) and streams a `clips` event right behind
  it, so a scene's first three clips are already there when the writer opens it.
- If the site-wide Pexels budget is nearly spent, the server skips the up-front search
  and the scene loads its clips on select, as today. A failed search never fails the
  stream.
- The Scenes step prefetches the next two scenes' clip pages ahead of the writer.
- While loading: clip-shaped shimmer placeholders, never a blank box.
- Cost, accepted: one Pexels call per scene up front (~10-25 for a 1,000-word script).
- Measure before/after: seconds from "Find my scenes" until every scene shows clips,
  on a 1,000-word script.
