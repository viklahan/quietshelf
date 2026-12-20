# React UI parity with the classic UI

Each behavior the classic UI earned through fixes, observed in the React UI
(`web/`) running on the Python API. Observed 2026-12-20 on a local uvicorn
(`:8093`, real provider waterfall) in Playwright's Chromium. A second instance
(`:8094`, `WATERFALL_ORDER=groq` with an invalid key) forced provider failure.

PASS = seen working. FIXED = seen failing, fixed in `web/src`, re-observed passing.

| # | Behavior | Source | Result | What was seen |
|---|----------|--------|--------|---------------|
| 1 | Grounding only when a cast name appears in the text, **including uploaded files** | 2de1f59 | FIXED | Blurb passed `''` for an uploaded file, and empty text "fits" every map, so any saved map grounded any uploaded book. Then the name match itself matched the word "old" (from "Old Bess") in a self-help book. Now: Blurb extracts the file via `/api/promote/extract` and judges that text (`grounding.ts`), and a name word must appear capitalised. Re-observed: self-help `.txt` shows no map toggle; the fiction `.txt` shows "Ground with your Story Map · 4 characters", and the real run is stamped "Grounded by your story map · 4 characters". Same check on Promote. |
| 2 | Imagined maps default OFF and stay stamped | 2de1f59 | PASS | Loading `imagined_seed.json`: Story Map shows "Imagined" / "03 characters imagined"; Blurb's toggle shows `aria-pressed=false`. |
| 3 | Save / Load map, castings round-trip | | PASS | Kept a clip link for Mara, saved the map, wiped castings, reloaded the file: castings restored. A typed `javascript:` link is not kept (storage `{}`), and a crafted map's `javascript:` casting is dropped on import (`safeUrl.ts`). |
| 4 | Promote slots laid out up front | 003a75e | PASS | 1.5s into a 5-chunk run: 1 card + 4 pending slots. |
| 5 | Progress tied to chunks | 87d834b | PASS | "mapping segment 1 of 5…" while running. |
| 6 | No "incomplete" while still running | 9f082e6 | PASS | Mid-run line read "58 of 630 words covered" with no ⚠️; final "630 of 630 words covered ✓". |
| 7 | Honest word count | d7a71f4 | PASS | Counts words actually covered by returned segments (630 of 630). |
| 8 | 5,000-word limit | a9fb2e2 | PASS (superseded) | Classic later removed the cap (`QS_MAX_WORDS = 999999`); React has no cap either. Parity holds. |
| 9 | `needs_remap` badge and a Remap that finishes | 7f904b8, d7a71f4 | PASS | On `:8094` every chunk failed: 19 segments, all flagged, "Remap 19 unmapped", each card keeps the writer's own text with a neutral mood, no invented copy. That result moved to `:8093`: Remap went 19 → 1 → 0 with real moods (quiet, reflective, melancholy). |
| 10 | Kept blurbs and the New piece button | 75c709d | PASS | Keep → `qs.blurb.kept` written, "Kept blurbs" listed and survives a reload; New piece clears the file and result. |
| 11 | Back button between tabs | d71fa51 | PASS | Home → Format → Blurb, Back → Format (nav marks Format current), Back → Home. |
| 12 | Empty author goes to "Unknown Author" | 0aaf28b | PASS | Format with no author typed: the EPUB's OPF has `dc:creator` = "Unknown Author". |
| 13 | Narrate: real speech, warm-up race fixed | 2de1f59 | FIXED | The AI Studio port rendered **sine-wave tones** sized to the word count ("offline cadence studio") and offered them as narration. Ported the classic Kokoro-82M worker (in-browser TTS, one shared model load, a call resolves only on its own reply type). Observed: model downloaded, engine "webgpu · fp32", 10 clips + full track with speech-length durations (23.4s, 22.1s, 6.9s, …), the worker's silent-audio check passed. The 2 console "errors" are onnxruntime node-placement warnings the library logs at error level, same as classic. |
| 14 | Thumbnail hook font scoped to the hook field | 2de1f59 | PASS | `.qs-thumbrow .qs-input--hook` carries Anton; plain `.qs-thumbrow .qs-input` does not, so Scout's inputs are unaffected. |
| 15 | About lists five tools including Scout | 2de1f59 | PASS | Five rows, Scout included. |
| 16 | Honest engine copy | | FIXED | About said "Runs completely offline with zero external API keys" and "without sending your manuscript to external APIs", which is false on the Python engine. Restored classic's copy. Help's health row no longer says "offline engine mode". |
| 17 | Help API examples work against Python | | FIXED | curl examples pointed at the Express dev server (`localhost:3000`) and sent Blurb `length=standard` (Python 422s; it takes short/medium/full) with the file in `text`. Now `localhost:8000`, `length=medium`, `file=@…`. |
| 18 | Every tab renders | | PASS | home, format, blurb, promote, storymap, scout, help, about: 0 console errors, no failed requests. |

Not observed here: Scout harvest and synthesize with real sources (Reddit needs
credentials this machine lacks; the React page calls the same two endpoints
with the same shapes as classic).
