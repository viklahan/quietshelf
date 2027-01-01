# Quiet Shelf — STATUS

_Continuity doc. Last updated 2026-12-31 (1.44.0). Read this first on any return._

## Where it stands: **LIVE IN PRODUCTION**

**https://quietshelf.studio** — real domain, real HTTPS, real users.
**Repo:** https://github.com/viklahan/quietshelf (public, MIT)

Five services work, are hardened, and are running in production. First real
user (a writer friend) has been testing since 07-12 and reports he'll "use it
all the time." Work is paused at a clean stopping point.

**Live risk as of 08-21: much reduced, and now measurable.** Groq is on the paid
Developer tier (250,000 tokens/min, verified) with `groq/compound` behind it as a
working fallback rung, and Gemini third. Cerebras is still 402 and its free tier
would be 5 req/min anyway — not worth chasing. The remaining single point of
failure is Groq itself. `python3 qs_limits.py` reports what every provider
actually grants, on either machine, in one command — run it FIRST when anything
looks slow or degraded, before reading any code.

**And check `.env` before suspecting code.** It is gitignored, so nothing ever
reviews it. Three of the four worst problems on 08-20 were stale `.env` values
that were correct when written and silently outlived their reason.

## 1.44.0: Start over on every tab (pushed 2026-12-31, not seen live yet)

- One button (`StartOver` in `web/src/components/SharedUi.tsx`) under the intro on Format, Blurb, Promote and Story Map. Greyed
  when there is nothing to clear, names what would go, and always asks. Replaces "New piece", which Blurb cleared without asking.
- Blurb's kept blurbs stay. Story Map's clears the pasted story too. Scout's New script does this job, saves to Versions, and
  now also shows when only a title or topic is open. Covers still arriving when Format is cleared are ignored.
- Format's picture is now `books`: four old hardbacks on a table with lamps behind (V chose it from three). Replaces 1.43.1's `book`.

## 1.43.1: a book on a table behind Format's box (pushed 2026-12-31, not seen live yet)

- `book` replaces `shelf` in `tools/paint_scenes.py`: face down, blurb and barcode up, drawn by us like the rest.
- The box's small line wraps so it clears the book on desktop. Worst text contrast 5.7 to 1 (phone, dark).

## 1.43.0: eight blurb sounds, pictures behind the writing, tooltips that fit (pushed 2026-12-31, not seen live yet)

- **Blurb sounds.** Tested on our sample story: the old four reached the AI as one bare word and came back nearly the same.
  Each now has written directions (`TONES` in `app/services/blurb/generator.py`), and there are eight: Warm, Literary, Punchy,
  Mysterious, Playful, Romantic, Hopeful, Dark. A test keeps the page's cards and the directions in step.
- **Groq's "Failed to generate JSON".** New wording the fallback did not know, so a blurb failed outright when it came up.
  Now recognised, and the first model gets one more try. `groq/compound`, the only fallback, answers 404 as of 2026-12-31.
- **Pictures.** Ten scenes, each with a daylight version, painted by `tools/paint_scenes.py` and served by us (256 KB in all),
  so no tab calls out for them. Behind Scout's mood and script (chosen by feeling, `web/src/scenes.ts`) and the writing and
  drop boxes on Format, Blurb, Promote and Story Map. Topic cards keep their footage. Replaces 1.42.0's soft colour.
  Worst-case text contrast measured at 4.9 to 1 or better in both themes.
- **Tooltips** sit in the browser's top layer and place themselves (`web/src/tipPlace.ts`): never under the menu or off screen.
- Format's feeling names and Blurb's sound names are in the title font, larger, gold when chosen.

## 1.42.0: the mood right now, and pictures behind Scout's cards (pushed 2026-12-31, not seen live yet)

- `app/services/scout/mood.py`: **Update now** at the top of Scout. It never searches for a feeling: it reads neutral
  openers ("today I"), a forum, blogs, Mastodon and search boxes, counts the feelings that turn up, and knows the time of
  year (`occasion()`). About ten seconds. Each step shows with its real count. One shared reading, 20 minutes apart, plus
  one every morning by itself. One to three small Groq calls each. Off without SCOUT_CONTACT.
- The five topics stay once a day, and say so: Wikipedia publishes its counts once a day.
- `Backdrop.tsx`: a faint still from footage chosen for the mood, behind the mood, the open topic and the script written
  from it. No footage: a soft colour for the feeling.

## 1.41.0: a practice opening every night (pushed 2026-12-31, not seen live yet)

- `app/services/storymap/practice.py`, run by the library after ten, Pacific, once a night. Seven casts of ours take turns.
  Groq writes the scene as a visitor would get it; Google's free writer marks it against seven fixed faults and writes its
  own from the same cast. A mark is kept only if its quote is really in the scene. Google calls count in the library's 12.
- The owner's part of About lists what keeps going wrong, with the last seven nights. Nothing changes by itself.
- Story maps have a size limit before they are used (Story Map's opening, Blurb, Promote), and a failed opening logs no text.

## 1.40.0: an opening for an imagined cast (pushed 2026-12-31, not seen live yet)

- Under an imagined cast, one button writes a first scene (300 to 500 words) from the people on the board. Stamped
  Imagined; Copy, Download, and a different one. `POST /api/storymap/opening`, one hourly run, refused for a map read
  from the writer's own text.
- Written as plain prose, then code looks for stock phrases and sends the scene back once. Groq writes it: decent, not
  great. The free Gemini writer may do better, but visitors' casts would go to Google's free plan, so that is V's call.
- The opening is part of the map: kept in the browser, in Save map and in the Notion text. Changing the cast says so.

## 1.39.1: Promote says what it does (pushed 2026-12-31, not seen live yet)

- One line at the top of the Script step, in the same style as the other pages. Gone once you move to Scenes.
- Story Map's Imagine door, its three choices and its nudge box have tooltips.
- `guide_check.py` skipped any sentence with a semicolon, and half of Story Map. It reads both now, and a test covers every tooltip.

## 1.39.0: eight feelings, and every page does what it says (pushed 2026-12-31, not seen live yet)

- Format has four more feelings: Romantic, Dark and Tense, Poetic, Epic. Same fonts as before; a cover look each.
- The Quiet Shelf logo sits very faintly behind every card (`--card-mark`, end of `index.css`).
- **Format used to lose or change words.** Text not saved as UTF-8 lost its quotes and accents, plain text was read as
  Markdown, prose opening "Part of me" became a chapter, and RTF paragraphs ran together. `plain.py` and
  `app/textfile.py` read files now; `tests/test_manuscript_words_kept.py` holds every case.
- Auto-format typography and the subtitle were sent and ignored. Both work. A suggested cover photo gets the title and name.
- Promote kept quiet about dropped words: bracketed words, a line opening with a time, and a poem's first line taken as
  the title. Kept now, and the page says what it took as a title. An error part-way keeps the scenes already recorded.
- Format, reading a file and feedback used up the hourly AI runs. They have their own allowance (`SMALL_RATE_LIMIT`, 60
  an hour). Cover ideas and Story Map's first look do call AI, so theirs is as many an hour as runs (`aside_guard`).
- Story Map takes 3,000 words from a file too (the page always said so; files had no limit). Names it can't find in the
  text are pointed out. Ask me questions knows who is already on the map.
- About says where search words go, that AI can slip, and that feedback is kept.
- **Guards.** `tests/test_web_guides.py` fails when a page's words change until Help, Tour, tooltips and About have been
  reread: then run `python tools/guide_check.py --reviewed <page>`. `tests/test_page_settings_reach_the_server.py`
  fails when a page sends something the server ignores. `tests/test_says_what_it_does.py` has one test per false claim.

## 1.38.0: a library of ideas, from the free calls that used to go to waste (pushed 2026-12-31, not seen live yet)

- `app/services/scout/library.py`: from 22:00 to midnight Pacific, what is left of Gemini's free day writes ways in
  for the topics that have fewest. At most 12 real requests and 20 topics a night, counted in `library.json` so a
  restart can't start again. All 135 in about two weeks, then a second and third way in each.
- **On a paid Gemini key it costs money.** Each topic looked at also costs one small Groq call, which is paid.
- The morning's five use the same step (`topics.way_in`) and are kept in the library too.
- The same Gemini call names three clip searches; Pexels gives the first new clip for each. No extra AI call.
- Scout has a search over every topic that has an idea. **Write about this** sits right under the idea, and what
  people ask and say is folded on a phone.
- Presses of **Write about this** are counted as totals in `picked.json`, shown to the owner on About. Like visits:
  only with `OWNER_CODE` set, never the owner, nothing about who.
- Posts that say what a person is (disability, diagnosis, sexuality) or name a prize are left out by code
  (`voices.TELLS`), not only by the AI: one got through on 2026-12-31. `SHAPE` is 4, so a deploy sorts again.

## 1.37.0: your map is kept, and everything can be saved (live 2026-12-31)

- The open Story Map is kept in the browser as it changes (`web/src/mapStore.ts`, IndexedDB), pictures and all.
  Only clearing it deletes it, and that asks first. If the browser refuses, the page says to use Save map.
- The edit form covers relationships, and people can be added (stamped Added by you) or removed (`web/src/cast.ts`).
  A tie has two ends: removing it clears both. After an edit the page stops saying "exactly as written" and "found".
- A loaded map file is tidied first (`tidyMap`): a broken one, once kept, would break every later visit.
- **Save as picture** draws the board as a 2400x1452 PNG (`web/src/boardPicture.ts`) from what is on the page, with
  the site's name at the foot and "Imagined on request" or "Sample story" where that is true.
- Scout shows at most two posts a topic (was four), best first and from two places when it can. Scripture, quoted or
  retold, and speech that began before the excerpt are left out. `SHAPE` is 3, so a deploy works the topics out again.
- Saving added where it was missing: Promote's script (Copy, Download), Blurb (Download all; the words on screen
  survive a change of tab), Story Map's Imagine questions (Copy, Download).
- Copy buttons said "Copied" even when the browser refused. They now say "Couldn't copy".
- Tooltips, Help and Tour updated to match.

## 1.36.0: pictures on the corkboard, and a fuller sample cast (live 2026-12-30)

- List has Add picture / Change picture / Remove on every character. The picture shows on the
  corkboard card, in List and in the side panel. `web/src/picture.ts` crops it to 256x320 in the
  browser (which also drops the camera's place and time); the file is never uploaded.
- Every List card has Edit: the same form as the board's side panel, opened in place.
- Pictures travel in the file Save map makes. They are left out of the last map kept for Blurb and
  Promote (`withoutPictures`), because those two send the map to the server.
- A loaded map file may only show picture data held inside it or the sample's own files
  (`safePicture`); a web address is dropped, since it would tell its owner who opened the map.
- The sample story is longer and all ten people have every detail filled in, each still quoted from
  the story, with ties told from both ends. Their portraits (from V) are in `web/public/assets/cast/`.
- Places and objects on the board carry an icon chosen from their own words (`web/src/pinIcons.ts`,
  a plain pin or box when nothing matches), in place of the small PLACE/OBJECT label.
- Help and Tour say all this. Story Map's Help pictures retaken with a new step for adding a picture,
  and Blurb's first and Format's last retaken because they quote the sample story.

## 1.35.0: What they say comes from more than Bluesky (live 2026-12-30)

- `app/services/scout/voices.py` adds personal blogs (WordPress.com's public tag API), three Lemmy communities for
  talking about your life, and Mastodon. None needs an account. At most 60 days old, always dated and linked.
- Lemmy's robots.txt asks for 60 seconds between requests, so it gets 6 a day, a minute apart (about 5 minutes).
- Long posts bury the feeling, so it quotes the passage where the writer says "I" and names what they felt.
- The AI chooses up to 8; code then takes one from each place before a second from any, four in all.
- The whole post and its title are checked for abuse, self-harm, sex and age, not only the excerpt shown.
- Left alone: posts by anyone who may be a child, mental health and venting communities, long quotations.
- Ask MetaFilter and Dreamwidth block automated visitors. Reddit needs an approved account, YouTube a free key.
- `SHAPE` in `topics.py`: raising it makes a deploy work the topics out again instead of waiting for morning.

## 1.34.0: a clearer home page, and where your words go (live 2026-12-29)

- Home has one main button, **Start with your manuscript** (opens Format), with a privacy line under it.
- The shelf is in two groups, While you're writing and When it's written, and each card says what you leave with.
- Point at a flag and its card lights up, and the other way round. The globe turns to a flag that is round the back.
- Faint text now measures 4.5 to 1 or better in both themes (it was 3.2 in dark, 4.1 in light).
- About has **Where your words go**. The AI names come from `/api/health` (`text_goes_to`), so it follows `WATERFALL_ORDER`.
- **Google's free plan lets it use what it is sent to improve products, and people may read it** (terms effective
  2026-03-23). Gemini is the backup for Blurb, Promote and Story Map. `WATERFALL_ORDER=groq` in the server's `.env`
  stops that; Scout's morning ideas call Gemini directly and carry on. V set it on the server 2026-12-29.
- Groq's refusals can quote the answer back, so scraps of a manuscript could reach the server's log. Now cut out.

## 1.33.0: each topic of the week comes with a way in (live 2026-12-29)

- `app/services/scout/starts.py`: after the morning's topics are up, Gemini's best writer gives each one a title,
  a contradiction, a moment to open on and a question to turn on. One result for everybody.
- Uses about 5 of that model's 20 free calls a day. A round ends when Google is busy and tries again in an hour,
  at most 3 rounds a topic a day; the count is in `topics.json`, so a restart can't spend them again.
- Nobody reads them before they go up, so code refuses links, numbers, sources, sensitive subjects and
  six words in a row from a post. A refused one is simply not shown.
- **Write about this** fills in the title and puts the rest beside the script. The script stays empty.
- Call Quotas counts these calls. Needs `SCOUT_CONTACT` and `GEMINI_API_KEY`, both already on the server.
- First real run (2026-12-29, the live site's five topics): all five kept, 6 requests, 2.5 minutes.

## 1.32.0: Scout shows five topics of the week, and you can write or import there (live 2026-12-28)

- Scout is research and the script; Promote makes the voice and video. Its button is now **Create video**.
- `app/services/scout/topics.py`: once a day, counts Wikipedia readers for the topics in `topic_list.txt`, this
  week against last. A rise is claimed only with 500+ readers, above chance, and up on 5 of 7 days.
  Then questions (Google, YouTube, Bing) and posts (Bluesky), sorted by one small AI call per topic.
- Saved in `data/scout/topics.json`. A failed run keeps the last one and tries again in an hour; hidden after 8 days.
- **Needs `SCOUT_CONTACT` in the server's `.env`.** Without it the topics don't show and the rest works.
- The script box is always open: write, paste or drop a file. Topic, title and versions stay in this browser.

## 1.31.1: Scout's Help tab goes on to the finished video (not deployed yet)

- After Make the video, it shows Scenes, Voice and Video, using Promote's own pictures.

## 1.31.0: Help shows each tool from start to finish (not deployed yet)

- Help's gallery was one fixed set of seven pictures whatever tab was picked. It is gone: each
  step in a tool's tab has its own picture (`web/public/assets/help/<tool>-<step>.webp`, 23 in
  all), and the larger view has Back and Next. A UI change to a tool means retaking its pictures.
- The pictures are of the real app. Blurb's text and Promote's scene list are stand-ins written
  by hand, so no AI was spent on them; the clips, the voice and the video are real.
- Story Map's profile panel opened mid-screen on wide windows: `.qs-page` kept its entrance
  transform, which pins `position: fixed` children to the page column. Now it lets go.
- Checked while taking them: six scenes recorded with Michael and exported to MP4 (56 s,
  1280x720, H.264, with sound) in Chrome on the Legion. First real run since 1.28.0.
- Parked by V: visitors' own ElevenLabs account, uploading a recording, a larger PC-only voice.

## 1.30.1: the candles survive a deploy (not deployed yet)

- `app/allowance.py` kept the quota numbers in memory only, so each deploy emptied Groq, Pexels
  and Gemini. Every change is now saved to `data/allowance.json` (git-ignored, counts and model
  names only) and read back at startup. The expiry rules are unchanged.
- The first deploy of this version still starts empty: nothing was saved before it.
- An unknown candle says "waiting for its next use", not "not used lately", which could be untrue.

## 1.30.0: About, cut and put in order (live 2026-12-28)

- New order: what it is, one line per tool (the five cards are gone), the promise as three
  short points, Call Quotas, feedback, visits, then the lantern and donate button last.
- Notes on this page use the muted text color, since the faint one was 3.2 to 1.
- The footer's Send feedback link is hidden on About, where the box already is.

## 1.29.0: Call Quotas, as candles (live 2026-12-28)

- About's "How much is left" is now **Call Quotas** (`AllowanceMeter.tsx`). Each limit is a candle:
  wax = share left, outline = full, red and unlit = used up, dashed outline with ? = the service
  doesn't tell us. The exact numbers are behind each ?.
- Gemini's models share one candle, which is used up only when all of them are.
  While `SHOW_RESEARCH` is off, models only Scout's research uses are left out.
- The long note about limits above it is gone; only the line for self-hosters stays.
- The API is unchanged (`GET /api/allowance`).

## 1.28.0: the four steps are Promote now (live 2026-12-28)

- The swap planned in `docs/superpowers/specs/2026-12-23-promote-video-flow-design.md` is done:
  the Promote tab is Script, Scenes, Voice, Video. Scout's Make the video goes there, and old
  `#make` links lead to it. `PromotePage`, `NarrateStudio` and `VideoStudio` are deleted.
- Carried over from the old page: links to Pixabay, Coverr and Mixkit, downloading one clip, the
  "imagined cast" label, and a note when words of the script are in no scene.
- Work left on the old page (its scenes with picks, or its text) opens in the new one, once.
- Help and the Tour have one Promote guide; the separate Video Maker entries from 1.27.0 are gone.

## 1.27.0: Help, Tour and tooltips match the pages (not deployed yet)

- The video maker has its own Help guide, picture and Tour step. A test checks that Help and
  the Tour cover every page and name nothing that was removed.
- Tooltips on the video maker, the voices and Scout; near a screen edge they slide into view.
- About no longer counts Scout scripts and revisions, which the page can't use now. The
  switch, `SHOW_RESEARCH`, moved to `scoutDesk.ts` and covers both.
- Promote's own video panel got the voice boxes with Hear it, which 1.26.0 missed.
- The Help pictures were retaken with made-up results: no AI calls.

## 1.26.0: hear a voice first, boxes, clip lengths (not deployed yet)

- Voice: each voice is a box with Hear it (`VoicePicker`, in the video maker and Narrate).
  The samples in `web/public/assets/voices` were made with the site's own engine, saying a
  line from the Loss script. A new voice needs a sample; a test checks.
- Installed apps drew a white scrollbar because the page never said it was dark. It does now
  (`color-scheme`), and every scrollbar is thin and in the site's colours.
- The video maker and Scout sit in boxes with even margins.
- Clip length: 0–5, 0–10, 0–20, 0–30 seconds (30 to start). Any length is gone; the server
  still accepts it from pages opened before the update.

## 1.25.0: no Finalize on Scout (pushed 2026-12-28)

- Make the video, Copy and Download are always under the script. Make the video saves that
  version as Final and opens the video maker with it; above 1,000 words it is off and says
  how many to cut. It still asks before replacing work the video maker holds.

## 1.24.1: no Revise on Scout (not deployed yet)

- The owner removed Revise, and the "What should change?" box that fed it: people change
  their copy by hand. `scoutStore.revise`, `wholeLines` and the server's `/revise` are still
  there, unused by the page.

## 1.24.0: a simpler Scout page (pushed 2026-12-28)

- The owner found the page confusing. Clicking a feeling now opens its locked script at
  once; the card and its button are gone, and so are Different angle, Shorter, Longer,
  Plainer and House style (a saved house style is no longer sent).
- Research and write is hidden, not removed: `SHOW_RESEARCH` in `ScoutPage.tsx`. The owner
  will say where it moves. The other angles and the week's reading are hidden with it.
- Help, Tour and About describe the new page. The Scout picture on Help is still the old page.

## 1.23.0: seven locked reference scripts (live since 2026-12-28)

- `app/services/scout/basics/`: all seven rewritten (Joy is the approved one, tidied; the
  other six by Claude, no AI service used). One truth each, no scenes; each passes every
  check, and a test keeps it that way.
- Locked: the reference is always the one offered, and the overnight run never writes over
  it. With all seven locked, `SCOUT_NIGHTLY` has nothing to do. Remove a feeling's file to
  hand it back to the night.
- Visitors open a copy, as often as they like, and may add or remove anything. Finalize
  refuses more than 1,000 words (it used to allow 1,120) and says how many to cut.

## 1.22.3: going back to a version brings its feeling (live since 2026-12-28)

- Restoring an older version kept the page on the current feeling and its research, so a
  Faith script was revised into a Trust one (the owner's desk, 2026-12-28). Versions now
  remember their feeling; older ones are read from their label where it says.

## 1.22.2: the Longer button goes deeper (live since 2026-12-28)

- It asked for "one more concrete situation", which pushed revisions back toward scenes.

## 1.22.0: Scout writes about the feeling, not a scene (1.22.1 live since 2026-12-28)

- Reader feedback on the live scripts: monotonous, the emotion is never revisited, and it
  feels like a movie scene instead of the core idea. It was the rules: they asked for one
  scene and told the writer to stay in it.
- `writer.py`: the idea leads, everyday moments are brief evidence, the feeling is named all
  the way through, sentences vary, no imagery standing in for the feeling. Titles name an
  inner experience, never an object or a chore. The reference is the script in the git-ignored
  `data/scout/private-original/` (our writer's; more are coming).
- `checks.py`: the offered feelings must be named in three fifths of the script and near the
  end (title words no longer count), and at most 42% of lines may open with You/He/She/It.
  The reference passes with no notes; six of the seven live scripts of 2026-12-28 fail.
- Tried on the best writer 2026-12-28 with real research: Joy ("Already Missing What Is
  Happening Right Now") is the bar the owner approved; Trust was good until it ended on
  advice. Both are in the git-ignored `data/scout/trials/`.
- 1.22.1: a script that ends on advice, uses three or more stock images, or talks about
  itself is sent back. A best writer that runs out of time is asked again with low thinking
  (it took over 119 s twice, then 19 s), so the overnight run doesn't lose that script.

## 1.21.1: Scout's scripts stop sharing one mold (not deployed yet)

- The first overnight run (2026-12-24, 11pm and 12:10am Pacific) wrote six scripts with the
  best writer. They were good one at a time, but several shared the same turns, because the
  "How it moves" steps in `writer.py` follow the outline of a single script.
- Two steps changed: the listener's own explanation is said, then shown not to fit; and the
  cost grows inside one exchange, instead of being announced. Not tried on a live writer yet.
- The owner will supply more scripts over the next days. Rewrite "How it moves" from what
  they have in common, in our own words. The scripts are private: never commit, publish or
  send them to an AI service.

## 1.21.0: an Update button (live since 2026-12-24)

- "Check for updates" at the foot of every page clears downloaded files, then asks the server
  what it is serving. If that is newer, a bar offers Update, which clears again and reloads.
- A page left open also checks when someone comes back to it and every 30 minutes. It never
  reloads by itself, and Update refuses while Scout is writing or a voice is recording.
- Newer = the page's script file or the build label differs (`web/src/update.ts`).
- `/api/clear-cache` sends `Clear-Site-Data: "cache"`. Never add "storage": drafts, scripts
  and recordings live there. There is still no service worker.
- V saw the backup picture instead of the globe on a Samsung phone. Reduced motion now gets the
  real globe, holding still; and a globe whose graphics memory the phone took back is rebuilt
  (before, it could never return). Only a device with no 3D keeps the picture.
- Pages opened before 1.21.0 have no button, so they need one ordinary reload first.

## 1.20.0: one scene, one metaphor, tighter lines (live 2026-12-24; 1.20.1 updates two starters)

- V's notes on the "strangers" draft, now Scout's rules: 5 to 7 words a line, one scene and
  one metaphor, no idea said twice, no hedging, an ending that echoes the opening.
- 800 to 1,000 words again (this replaces 900 to 1,100 in Scout; the video maker still
  takes up to 1,100). An average line over 7.5 words is sent back.
- The emotion, not a thesis about it: one specific friction between two people, felt before
  it is explained. `writer.PULLS` gives each of the seven feelings its own inner conflict.
- Overnight, each script is told what the others on the shelf are about, so the seven don't
  share one idea. Worn props (second mug, empty chair) are ruled out in the angle prompt.
- `app/services/scout/basics/`: seven starter scripts V supplied and asked to seed, one a
  feeling, words unchanged. A fresh overnight script takes a starter's place, and the starter
  returns when that one ages out. They run 341 to 848 words, under Scout's own 800 for six.
- Landing page: the globe's controls sit in a strip under it, cities show on hover or focus,
  labels step apart, narrow screens fit the whole globe. The quick-switch row is gone (the
  cards are the index); keys 1 to 5 still work.
- A second metaphor can't be checked for; only the writer's instructions hold it.

## 1.19.0: Scout says when it's done (live 2026-12-24)

- A green note when a run, a revision or Finalize is done, and a tick on the Scout
  tab if you were on another page.
- Length: aim for about 1,000 words, 900 to 1,100 is fine (V). Promote, Narrate and the
  video maker accept 1,120, which leaves room for the title.
- V: after a situation, come back to the subject and elaborate. The writer is told to, at
  least three times, going further each time; `checks.keeps_returning` sends back a draft
  whose middle stays in its scenes. NOT yet seen from the best writer (no calls left).
- `writer.lay_out`: a draft with a gap after every line (V's "Loss of hope", 105 gaps in
  106 lines) is brought to the look V liked ("Sadness", 6 in 110). Drafts with turns of
  their own are left alone. Words never change. The font was the same in both.

## 1.18.1: the logos stand beside the globe (pushed 2026-12-24)

- V: too far out, and gone when the window shrinks. They now sit just outside the page
  (`--half` in `index.css`), shrink with the gap, and on Home belong to the globe:
  beside its box from 980px, inside it from 700px, none on phones.
- "Take the guided tour" is now "Tour" in the top menu, on every page; Home's second
  help link is gone. The menu takes its own row at 1100px and narrower.
- Help: an enlarged picture now covers the menu instead of sitting under it.

## 1.18.0: Scout writes ahead overnight (pushed 2026-12-24)

- V's idea: the best writer's free calls expire daily, so spend the leftovers. `nightly.py`:
  11pm Pacific rewrites the oldest scripts; 12:10am fills feelings that have none.
- Off unless `SCOUT_NIGHTLY` (1 to 7) is set. **On a paid Gemini key it costs money.**
- Best writer only, never a stand-in. Kept only at 800 to 1,000 words with at most one
  style note. Offered for 10 days. Stored in `data/scout/ready/`.
- Fill the gaps by hand: `python -m app.services.scout.nightly`.
- NOT yet run against the real writer: its quota was spent when this was built.
- Windows 1200px and wider: faint brushed grain down the empty sides (V).

## 1.17.0: ready for a feedback freeze (live 2026-12-24)

- V: Visits moves below "Got a suggestion", then the build is frozen for a day or so.
- Under about 980px the menu ran off the edge, and on phones Help and About had no icon
  or text at all, so the feedback box could not be found. Tabs now get their own row.
- "Send feedback" at the foot of every page; the owner's part of About lists what came in.
- Messages sent at the same moment could overwrite each other (seen on Windows); now locked.
- Installable as an app: manifest and icons only. No service worker on purpose: it can pin
  people to an old build, which is the wrong risk just before a freeze.
- Shared links have a picture (`web/public/assets/share.png`). Anton is served from here:
  Help said no outside font requests, and Google Fonts was still being asked for it.

## 1.16.0: the five studios stand on the landing page's shelf (deployed 2026-12-24)

- V asked for cards linking to each service on the empty shelf. They reuse the globe's own
  names, icons, colours and lines, in the order of the tabs. Stacked under 860px.
- Globe labels no longer get cut off at the edges of the box.

## 1.15.0: visits on About, with rough places, for the owner only (deployed 2026-12-24)

- V asked who else connects, and from where. `app/visits.py`: off unless `OWNER_CODE`
  (12+ characters) is in `.env`. Visitors see one line saying visits are counted.
- No address is stored or sent anywhere. A visitor is a daily scrambled ID whose key is
  deleted the next day; places come from a local file. Kept 90 days in `data/visits.db`.
- Setup on the server: install `maxminddb`, set `OWNER_CODE`, run `python tools/geo_update.py`
  (60 MB down, 125 MB on disk; monthly by cron). DB-IP's licence needs its link on the page.
- The browser holding the owner's code is never counted.

## 1.14.1: Help opens on the studio guides (deployed 2026-12-24)

- The Format/Blurb/Scout/Promote/Story Map guide tabs sat under the screenshots, about
  1,000px down on desktop and 2,900px on a phone. They now come right after a short header;
  the header's picture moved into the gallery.

## 1.14.0: Scout names the feeling, returns to its title, offers three angles (deployed 2026-12-24)

- V's rules: the first paragraph says the feeling; the script comes back to its title
  and opens it up. Both are written into the prompt and checked in code.
- Length is worked at until it fits 800 to 1,000: a short draft gets one new passage at
  a time, slotted in with its own lines untouched; a long one loses whole lines.
- One reading now finds three angles. Scout writes the best; the others wait on the page.
- V saw quality drop on 2026-12-24. Cause seen live: `gemini-3.5-flash` had 0 of its 20
  free calls left (Claude's testing used the same key), so lite wrote everything. Now
  `gemini-flash-latest` stands between them, with its own quota. "low" thinking is off
  for the best writer. **Do not test on the live site's Gemini key.**
- Measured on Groq alone, made-up evidence, six feelings: 832 to 871 words, 9 to 11 s each.
  Five of the six still carried a style note (repeated openings, too many questions).
- NOT yet judged on a real script: the new prompt has never met the best writer.

## 1.13.2: the sample is a real button (deployed 2026-12-24)

- "See the sample: 10 people" is now a button beside "Map my story" and at the top of
  a finished map. It was a faint link at the bottom, and V missed it twice.

## 1.13.1: plain links are readable in both themes (deployed 2026-12-24)

- Links without a class had no colour of ours, so the browser's dark blue showed
  (Scout's Wikipedia link). One site-wide rule now; styled links are unaffected.

## 1.13.0: places and objects on the corkboard (deployed 2026-12-24)

- Each place or object the map read off the page is a small note tied to its owner;
  one shared by two people is one note with two strings. No extra AI call.
- A note only goes where it covers nothing (at most 16); the rest stay in the
  profiles and the page says how many. "Places & objects" switches them off; off by
  default on phones. Code: `buildPins`, `layoutPins` in `web/src/corkboard.ts`.

## 1.12.4: small casts look right (deployed 2026-12-24)

- Two to five people get a set, balanced layout; the force pass jammed them against
  the board's edges. Layouts the writer has dragged are still kept as they are.
- "See a sample story" is also under a finished map, with "Back to my map" from the
  sample, so looking at it costs no second AI call.

## 1.12.3: the sample is always offered (deployed 2026-12-24)

- The Story Map sample link was hidden whenever the box held text, and the box keeps
  the last draft, so returning writers never saw it. Now "See a sample story" sits by
  the buttons whenever there is a draft or a file. The draft is still untouched.

## 1.12.2: Gemini stops overthinking (deployed 2026-12-24)

- We never set a thinking level. `gemini-flash-latest` spent 11,553 thinking tokens
  and 95 s on an 865-word script; our limit is 90 s. Now "low", except lite models,
  which don't think unless asked ("low" took lite from 6 s to 14.5 s).
- Speed and writing quality on "low" are NOT yet measured on `gemini-3.5-flash`: its
  free tier is 20 calls a day and testing used them up.
- Every call logs seconds, tokens written and tokens spent thinking:
  `journalctl -u quietshelf | grep "quietshelf.gemini"`

## 1.12.1: Scout is patient with a busy Google (deployed 2026-12-24)

- Live log 2026-12-24: every refusal of `gemini-3.5-flash` was HTTP 503 (Google short
  of room), plus two timeouts. Not the key, not the quota.
- A busy writer is asked four times over about 40 seconds (was twice in 4). If it is
  still busy it rests 3 minutes, so later steps skip it. Backup writers get two tries.

## 1.12.0: a sample story on Story Map (deployed 2026-12-24)

- "Or use a sample story" opens a full board: ten people, fifteen strings. Story and
  map are in `web/src/sampleStory.ts`, made by hand, so it uses no AI call.
- The map says only what the story says; `tests/test_web_sample_story.py` checks it.
- The sample is never kept as the writer's last map, and never touches their draft.

## 1.11.1: the tour lights its focus area (deployed 2026-12-24)

- The tour dimmed the whole page, focus area included. Now only the outside is
  dimmed, and the frame follows content that loads late. Tests: none, checked by eye.
- The voice download no longer shows 100% before it starts counting.
- Scout no longer tells the visitor when a backup wrote the script (V: nobody needs to know).
- Scout's wait says "five minutes or so": measured 5:06 on the live site.

## 1.11.0: keep working while it works, and see what is left (deployed 2026-12-24)

- Promote and `#make`: choose clips and change searches while later scenes are still
  arriving. Picks, ticks and typed searches follow their scene (`make/scenes.ts`:
  `orderChunks`, `followFound`, `sceneKeys`); each new part used to wipe them.
- A line above the clips names the search they belong to. A scene that has a clip no
  longer fades its search boxes, and "Best bet" only looks selected when it is.
- Scout's lantern lists the steps already finished. Narration (Promote, `#make`,
  Make video) shows the lantern while recording and a green note when ready.
- About has "How much is left" (`app/allowance.py`, `GET /api/allowance`). It makes
  no calls: Groq and Pexels figures come from the headers of ordinary answers.
  Gemini reports nothing, so it shows our own count and "Used up" after a 429 that
  names a daily quota. Unknown is shown as unknown. Kept in memory: a restart clears it.
- Tour and Help describe all of this; Help's Promote picture is new.

## 1.10.0: a lit lantern while you wait (deployed 2026-12-24)

- `BusyLantern` (SharedUi): Scout shows the About page's lantern, the current step
  and a clock, and it stays in view while scrolling. Scout's menu icon becomes a
  flame, and the browser tab says "Writing…", then "Draft ready" if you were away.
- Blurb, Format and Story Map wait under the same lantern; `#make`, Promote and
  voice recording show the small flame. Reduced-motion settings hold it still.

## 1.9.2: one long request no longer holds up the site (deployed 2026-12-24)

- Story Map, Blurb, Format, cover suggestions and file reading ran on the event
  loop, so everyone waited for them. They now run in `app/offload.py`'s pools:
  8 AI jobs and 2 document jobs at a time; extra jobs queue.
- New slow work inside an `async def` endpoint must go through `run_ai`/`run_file`.
  `tests/test_site_stays_responsive.py` checks every current one.
- Fixed a race in the waterfall when a provider's cooldown ends under two threads.

## 1.9.1: Format treats manuscripts as untrusted (security, deployed and checked live 2026-12-24)

- `app/services/format/untrusted.py`: pandoc reads the upload with `--sandbox`,
  then the parsed book is cleaned. Only pictures inside the uploaded DOCX are kept;
  title and author are plain text. Pictures linked by path or URL are dropped.
- Also fixes titles ending in a backslash, which made Format fail.
- Six ordinary books came out identical before and after.
- After deploying: replace every key in the server's `.env`.
- The review also flagged blocking work in async endpoints: fixed in 1.9.2.

## `main` was overwritten and restored (2026-12-23)

- Two pushes (`e075bb8`, `3340195`) replaced the Python app on `main` with a Node
  server made with Gemini. Reverted, not force-pushed; production never ran it.
- That version is kept whole on `ai-studio-node-backend`. It calls no AI: Scout
  returned the same 102 lines for HOPE, ANGER and TRUST. Its footage search has no
  30-second limit, and the Python tests were deleted without replacements.
- Work from AI Studio or Gemini goes on its own branch, never straight to `main`.

## 1.9.0: pick from every search, clips of 30 seconds or less (built 2026-12-23, deployed 2026-12-24)

- Every search box under a scene can be clicked to show its clips below, on
  Promote, `#make` and Promote's video panel. "Best bet" is only the starting one.
  `#make` used to show the first search alone.
- "Clip length" (Up to 30 sec, the default, or Any length) sits with the shape
  choice where the story comes in. Pexels honours `max_duration` on search but
  documents it only for "popular", so `footage.py` filters the answer as well.
- Length is part of both clip cache keys (server and `footageCache.ts`).
- A clip shorter than its scene loops, as before.

## 1.8.0: Scout is a script desk (built 2026-12-23, merged with 1.7.0, deployed 2026-12-23)

Pick a feeling; Scout researches the past week, picks an angle, drafts 800 to
1,000 words, and the writer revises until they finalize it and press Make the video, which opens it in `#make`.

- `research.py` gathers and counts in code. Sources: Bluesky posts (dated) and
  search autocomplete (undated, and labelled so). Wikipedia readership is off
  until `SCOUT_CONTACT` is set (V approved `https://quietshelf.studio` 2026-12-23;
  set locally, still to be added to the production `.env` at deploy). Reddit code is kept but unused.
- The drafting prompt never sees the posts, so nobody's words are lifted;
  `checks.py` enforces length, invented numbers or sources, and copied lines.
  Overlong drafts are cut by removing whole lines, never by a rewrite.
- **Writer quota:** `gemini-3.5-flash` writes best, but its free tier allows 20
  requests a DAY (Google counts it as `gemini-3.6-flash`) and a script uses
  several. After that `gemini-flash-lite-latest` writes and the page says a
  backup did. Override with `SCOUT_WRITER_MODELS`.
- **Voice samples are private and off by default.** Set `SCOUT_VOICE_DIR` only
  where strangers can't reach the server: a sample in a prompt can be coaxed
  out. On the public site, paste one into House style instead.
- The desk (`web/src/scoutDesk.ts`, `scoutStore.ts`) lives in localStorage and
  outside React, so a draft survives changing tabs, and nothing is overwritten:
  hand edits become a version before any AI pass. The last 200 versions are kept,
  and two open tabs merge their versions.
- Limits: 60 Scout requests an hour and 15 new drafts
  and 60 revisions a day per visitor; 2 jobs at
  once per visitor, 8 overall. One visitor can still use up the free writer quota.

- **Live check 2026-12-23** (1.8.0+fdd8f2d, one HOPE script, headless Chrome on the
  Legion): draft 83s (866 words, `gemini-3.5-flash`), 35 scenes 9s, voice 4m34s,
  MP4 about 1 min: 5m54s, 720p, 217 MB. Production still needs `SCOUT_CONTACT`.

## 1.7.0: Make a video at #make (beside Promote) (built 2026-12-23, deployed 2026-12-23)

A four-step video maker at `quietshelf.studio/#make`: Script > Scenes > Voice >
Video, one main button per step. It is not in the nav yet. Type `#make` to reach
it. Promote is unchanged and still the tab.

- Script: paste or drop .docx/.rtf/.txt, shape, optional Story Map grounding, live word
  count. Capped at 1,000 words. `/api/promote` enforces the same cap, so the old
  page has it too.
- Scenes: list on the left, the open scene on the right with three Pexels clips.
  Picking is one click. A scene without a clip renders dark.
- Voice: the three Kokoro voices, read-along, redo one scene. The recording is kept
  in IndexedDB (`qs-make`, newest 3), so a reload doesn't re-record.
- Video: preview with captions and the clip/voice/text timeline. Cut / Short fade /
  Long fade and captions on/off are saved with the flow. "Download MP4" shows real
  progress and Cancel. With no recording it says "Record the voice first".
- Drawer ("Other ways to use this", every step): copy the shot list, .md/.csv,
  the voice on its own (.wav), each picked clip's Pexels page, and the Thumbnail tool.
- Flow state is saved under its own key (`qs.make.flow`), so the two pages can't
  corrupt each other. Castings (`qs.promote.castings`) are shared on purpose.
- The preview, timeline and fade/shape choices live in
  `web/src/components/VideoPreview.tsx` and `web/src/videoOptions.ts`, shared with
  the old Promote video panel.
- Time until every scene showed clips, one run each on the live LLM:
  lighthouse sample: `#make` 7.6s vs `#promote` 9.7s. 979-word
  stranger-shaped script: 11.8s vs 17.9s. Rough: each run split the script
  differently (13 vs 17 scenes; 37 vs 29).
- Measured export (the 979-word script, 38 scenes): a 466.5s video, 1280×720,
  216 MB, about 66s to render. Chrome on the Legion only.
- While an MP4 is being made, the step bar and the thumbnail tool are locked and
  closing the tab asks first. Cancel is the way out.
- Not yet: Upload to YouTube (waits on its spike; the step says "Upload to YouTube
  is coming."), and the swap (Promote tab -> the new flow, old page code deleted).

## 1.6.0: Story Map strings you can read (built 2026-12-23, deployed 2026-12-23)

The corkboard drew two strings per pair, labelled them "other", and tangled them
through the cards. Now:

- One string per pair, labelled with a short phrase from the text ("father",
  "former fiancée", "shipmate"). Relationships gain a `label` field; the model
  is told the label is pairwise and that links through a third character are
  not relationships. Click a string to see both sides' notes.
- Board geometry lives in `web/src/corkboard.ts` (pure, tested under Node in
  `tests/test_web_corkboard.py`): deterministic layout with the main character
  in the centre, no overlapping cards or labels, strings meet card edges,
  characters with no strings stay near the centre. Dragged positions still win.
- Maps saved before 1.6.0 load fine (labels fall back to the type; "other"
  shows no label).
- Verified live on Groq: the lighthouse test story (3 runs), the repo's fiction
  sample, and a nonfiction book (honest "no story"). Known limit: about one
  label per map comes back with its direction flipped ("grandfather" where it
  should say "granddaughter"). It only shows when it is on the more central
  character's side. The note under the string is right.

## 1.5.0: Make video (built 2026-12-23, deployed 2026-12-23)

Promote > pick a clip per scene > Make video: preview, a video/voice/text
timeline, and an MP4 export (720p, 30fps; wide, tall or square).

- Everything runs in the writer's browser. The server only does the clip search.
- `web/src/videoPlan.ts` is the timing (pure, tested in
  `tests/test_web_video_plan.py`); `videoDraw.ts` draws a frame for both the
  preview and the export; `videoExport.ts` encodes with mediabunny (MPL-2.0),
  loaded only when someone exports.
- The narration is the clock and is never cut. Scenes cross-fade around the
  0.35s pauses. Clips shorter than their scene loop; scenes without a clip get a
  dark background. Caption timing inside a sentence is estimated, as in Narrate.
- `web/src/narration.ts` is the voice engine, shared with Narrate. A recording
  lives in memory only, so a page reload means narrating again.
- Verified in Chrome on the Legion only. Firefox, Safari and phones untested.
- Also here: rate limits now key on the last `X-Forwarded-For` entry (the first
  could be invented by the visitor), clip search is POST and `httpx` URL logging
  is off (it was writing Pixabay's key to the log), and Pexels calls are capped
  at 180/hour site-wide.

## 1.4.0: Pexels clips inside Promote (pushed 2026-12-23, deployed 2026-12-23)

Each scene shows three Pexels clips with a "More clips" button instead of the
"Open in Pexels" link (`web/src/components/FootagePicks.tsx`,
`app/services/promote/footage.py`, `POST /api/promote/footage`). Pixabay, Coverr
and Mixkit still open in a new tab.

- Pexels' documented default is 200 requests/hour for the whole site. So: scenes
  search only when scrolled near, 15 clips per request, server cache for 6 hours.
- Clip searches have their own limit (120/hour/IP) and don't use `RATE_LIMIT`.
- Needs `PEXELS_API_KEY` in the server's `.env`; without it the scene says so and
  keeps the link to Pexels.
- Pexels' `next_page` URL is malformed (`/v1/v1/`). Use its presence only.

## Production environment

Small Linux VPS, Ubuntu, nginx terminating HTTPS (Let's Encrypt, auto-renewing)
in front of uvicorn on localhost, managed by a systemd unit with
`Restart=always`. LLM provider: Groq. **Model note:** `llama-3.3-70b-versatile`
was retired by Groq on 2026-06-17 and no longer exists; the ladder now lands on
`openai/gpt-oss-120b`. Two lower rungs are also dead as of 08-20 —
`openai/gpt-oss-20b` and `qwen/qwen3.6-27b` both return 400
`json_validate_failed` on the Promote schema, and `moonshotai/kimi-k2-instruct`
is gone from the account entirely.

**Host specifics — IP, paths, unit name, firewall rules — live in
`DEPLOY.local.md`, which is gitignored.** This repo is public; infrastructure
detail does not belong in it.

### Deploying an update
```bash
# locally: commit + push
git add -A && git commit -m "..." && git push

# on the server, from inside the checkout:
bash deploy.sh             # origin/main; preflight, switch, health-check, auto-rollback
bash deploy.sh <commit>    # deploy or roll back to an exact commit
```

**Never `git pull && systemctl restart` again.** On 2026-12-20 a Node/Firebase
app (an AI Studio export) was pushed over `main`; the bare pull deleted `app/`
and the site served 502 until rolled back by hand. `deploy.sh` imports the
target with prod's own Python in a throwaway worktree *before* the live
checkout moves, refuses a changed `requirements.txt` until it's installed
(`QS_DEPS_OK=1`), and restores the previous commit if `/api/health` doesn't
come back. That Node app is preserved on branch `ai-studio-app`.

**Two-terminal rule:** the local shell is where `git push` lives; the server
shell is where systemctl/nginx/certbot live. The server has no push credentials
by design and doesn't need any.

## The five tabs

| Tab | What it does | State |
|---|---|---|
| **Format** | DOCX/RTF/TXT → themed EPUB. **No AI.** Always works even when the AI quota is dry. | Live |
| **Blurb** | Manuscript → back-cover copy, taglines, keywords | Live |
| **Scout** | Seed phrases → live search-autocomplete material (5 engines), then bring-your-own-prompt synthesis. Subreddit sources are BUILT server-side but not offered in the UI, pending Reddit API approval. | Live |
| **Promote** | Writing → stock-footage shot list, with orientation filter | Live |
| **Story Map** | Manuscript → **corkboard** of characters/relationships (a mirror; opt-in Imagine invents, always stamped) | Live |

Promote also opens two sub-studios once a shot list exists: **Thumbnail Studio**
(1280×720 YouTube thumbnails) and **Narrate** (voice-over drafting).

## Shipped 2026-12-20 (evening) — 1.2.0: the React UI, on the real engine

**What changed.** The AI Studio React design (branch `ai-studio-app`) is now the
UI, served by the same FastAPI app; the Python API did not change. Its "AI"
was regex templates and it logged every click to Firestore: all of that is
gone (`tests/test_web_source.py` keeps it gone). Classic UI stays at
**`/classic`** for this release as an instant fallback (retired in 1.3.1).

**How it ships.** Prod has no Node. The UI is built on the Legion and the build
is committed: `python tools/web_build.py` (runs `npm --prefix web run build`,
then stamps `web/dist/.source-hash`). `pytest` and `deploy.sh` preflight refuse
a stale or half-committed build. Edit `web/src`, rebuild, commit both.

**Found while porting (fixed, see `docs/web-parity.md`, 18 rows observed):**
- Blurb grounded an *uploaded* book with ANY saved Story Map (classic too).
  Now judged from the file's extracted text, and name words must be
  capitalised ("Old Bess" was matching a self-help book's "old").
- React Narrate played **sine-wave tones** as "narration". Ported classic's
  in-browser Kokoro TTS.
- About claimed "runs completely offline" — false. Restored honest copy.
- Casting links from a loaded map file could carry `javascript:`; filtered.
- Promote stream dropping mid-run discarded the cards already received.

**Waiting on V:** About still says "free AI tier with a daily request cap"
(classic's live wording) while prod is on paid Groq since 08-20.

## Shipped 2026-12-20 — the overwrite outage, and three holes closed

**Outage.** Four AI Studio commits replaced the Python app on `main` with a
Node/Firebase one; prod pulled it and 502'd. Restored without rewriting
history: `fd00575` is a commit whose tree is exactly `2de1f59`; the Node app
lives on `ai-studio-app`. Prod verified serving a byte-identical `index.html`.
Prevention: `deploy.sh` (above), exercised against eight simulated deploys
including this exact commit, a broken import, a new dependency, and a start
that never turns healthy (rolled back on its own).

**Security** (`77f266a`, from an automated review of code prod serves):
- Scout had no `guard` — `/api/scout/synthesize` spent the paid provider quota
  with no access code and no rate limit. Guard is now router-level.
- `/api/promote/extract` had no upload cap; now the same `MAX_UPLOAD_MB` 413 as
  Format, and a corrupt `.docx` is a 415, not a 500.
- `/api/format/fetch-cover-image` followed redirects anywhere and echoed any
  content-type. Now https-only, hostname allowlist (userinfo/suffix/port tricks
  refused), every redirect hop re-checked (max 3), JPEG/PNG/WebP only, 15 MB
  cap, `nosniff`. Verified live: 12/12 real Unsplash/Pexels/Pixabay photos
  served with valid JPEG magic bytes.

226 tests pass (17 new).

**Found, not fixed:** Scout's Reddit source 403s from the Legion — no
`REDDIT_CLIENT_ID/SECRET` in local `.env` (the code already supports OAuth;
see `reddit.py`). Seeds path works. Prod's Reddit status not checked.

## Shipped 2026-08-20 (night) — 14x faster, and the config that outlived its reason

Promote went from **171.9s** on an 877-word script, with 7 of 25 segments
falling back to keyword garbage, to **12.3s with zero fallbacks and 100%
coverage**. Almost none of that was clever code. Three of the four biggest wins
were **stale `.env` values that were correct the day they were written**:

| line | was | why it was right once | why it was wrong now |
|---|---|---|---|
| `GROQ_RPM=5` | pacing Groq to 5 req/MIN | free tier allowed 8,000 tokens/min | paid allows 1,000 RPM. **This alone was 65.8s -> 12.0s** |
| `PROMOTE_CONCURRENCY` | unset -> default 2 | sized so 2 chunks stayed under 8,000 TPM | paid gives 250,000 TPM; 6 fits easily |
| `MODEL_NAME=gemini-2.5-flash` | pinned model | it existed | Google **retired** it. Inert under waterfall, detonates on any single-provider run |
| `WATERFALL_ORDER=groq,cerebras,gemini,openrouter` | four legs | more legs = more resilience | Cerebras 402s every call, OpenRouter costs a flat 45s timeout. Now `groq,gemini` |

**`.env` is gitignored, so nothing ever reviews it.** These lines sat wrong for
weeks and every symptom they caused looked like a code bug. `qs_limits.py`
exists because of this.

### The paid Groq key (finally)

The 08-07 decision to buy a small paid key was executed. Verified, not assumed:
`groq PAID (developer) 250,000 tokens/min, 500,000 req/day` — a **31x** jump
from the free tier's 8,000 TPM, and the console's per-model limits page matched
`qs_limits.py` exactly. **Cost, from measured usage: ~$0.009 per 836-word run.**
A friend using it twice a week is **~7 cents a month** against a $30 box. Billing
is pay-as-you-go with no subscription; the first $1 threshold is roughly two
years away at that rate.

Note the trap: adding the card did **not** upgrade the key in `.env` — that key
belonged to a *different* Groq account. A key generated from the upgraded
account fixed it instantly. `qs_limits.py` is what caught it.

### Failures that were really one failure wearing different clothes

Each of these took a condition about ONE REQUEST and punished the whole run:

- **A stalled chunk discarded the rest of the script.** `SSE_WAIT_TIMEOUT` is a
  per-wait ceiling and the generator did a bare `return` — so chunk 7 of 20
  going quiet threw away chunks 8-20, including ones certain to succeed. A
  writer on the live site got a third of their piece and no explanation.
  Outstanding chunks now come back as flagged fallbacks; the run completes.
- **A rate limit was treated as a fault.** Backoff was 3s then 6s against a
  rolling-MINUTE window, so both retries landed in the same dead window, burned
  every attempt, and handed the writer keyword garbage for a chunk that only
  needed to wait. Throttling now gets its own budget (3 waits x 30s) that does
  not consume normal attempts. **A rate limit is a queue, not a failure.**
- **A cooldown became a suicide pact.** Two chunks exceeded the 45s deadline,
  `TIMEOUT_STREAK_LIMIT` benched Groq — the only healthy leg — for 300s, and
  everything after was guaranteed garbage while a working provider sat idle.
  When EVERY leg is cooling there is nothing left to protect: cooldowns are
  cleared and the ladder runs. With a healthy alternative, the free skip stays.
- **`PROVIDER_DEADLINE_SECONDS` 45 -> 90.** 45s was sized for one request at a
  time. At concurrency 6 a provider legitimately queues; the measured tail hit
  58s and 65s in a SINGLE call, no retries. Those were healthy responses the old
  deadline would have killed.

### The ladder had one working rung

Quota was never the problem, capability was. Measured on the Promote schema:
`gpt-oss-120b` 2/2 at 6.4s, **`groq/compound` 2/2 at 4.4s** (faster than the
primary), `gpt-oss-20b` 1/2, `qwen3.6-27b` 0/2. compound was locked out purely
because it 400s on `response_format=json_object` and the provider sent it
unconditionally — safe to drop now that `_extract_json` uses `raw_decode`. qwen
removed; it has never once served this schema.

### Two UI truths

- **The coverage badge cried wolf on every run.** It compared words-received to
  words-submitted and rendered "⚠️ incomplete" under 95% — while streaming, when
  it is *always* under 95%. Three separate "286 of 836", "576 ⚠️ incomplete",
  "681" reports were runs working perfectly wearing an alarm. It now judges only
  once the run finishes. **This sent a real debugging session chasing data loss
  that was never happening.**
- **Coverr and Mixkit returned nothing, and the terms were not at fault.**
  Mixkit's link was a browse-by-TAG path, not a search: the same phrase scored
  0 clips on the tag path and 40 on `?q=`. Coverr AND-matches a small catalogue,
  so 2-5 word evocative phrases score **zero every time** — measured
  `"woman staring out window quietly"` 0 vs `"woman"` 999+, `"coffee going cold
  by laptop"` 0 vs `"coffee"` 216. Coverr now gets the subject noun; Pexels and
  Pixabay keep the full phrase because they have the catalogue to reward it.

### qs_limits.py — ask, don't assume

One command reports what each provider actually grants. It closes problem #1
from the 08-07 review ("every limit was learned by hitting it in production").
Stdlib only — it must run on a bare `python3` over ssh, because the moment you
need it is the moment the app is broken. It caught the wrong-Groq-account key,
confirmed the paid upgrade, and corrected its own over-claim about Cerebras when
V's console contradicted it.

### Known limits, measured

No word cap (`MIN_WORDS` 100, `MAX_WORDS` effectively unlimited). ~3,100 tokens
and ~7s per 150-word chunk at concurrency 6 = ~51 chunks/min, against a paid
ceiling of ~80 — **concurrency-bound, not quota-bound**, so headroom exists.
Roughly: 2,000 words ~21s, 5,000 ~42s, 10,000 ~84s. A 25,000-word manuscript
costs about 31 cents. **Verified end-to-end to 877 words; beyond that is
arithmetic from measured per-chunk numbers, not observed runs.**

## Shipped 2026-08-20 — why it worked for me and broke for them

**The pattern that mattered:** the link was shared twice after testing, and both
times it failed for the people who tried it. Not intermittently — reliably, for
them, never for the author. That asymmetry was the whole diagnosis.

**Root cause: the author writes scripts with line breaks; strangers paste
paragraphs.** `_beats()` splits on newlines only, so an essay pasted out of a
Google Doc arrives as ONE beat — and a lone beat gives the group loop nothing to
split on. A 5,000-word story went to the model in a single call. Same app, same
keys, same server, completely different code path. The author was never testing
what the users were doing.

Four faults chained off that one input shape:

1. **Prose was never chunked.** Oversized beats now split on sentences —
   `_split_sentences()` was still sitting in the file marked "legacy," from
   before `d8f7021` made chunking line-break-driven. Writers who DID break lines
   never reach that branch and keep their pacing exactly as written.

2. **One bad paste benched Groq for 600s, for every user.** The oversized call
   returned 400 `json_validate_failed`; the ladder treats that as a dead model,
   walked three more rungs, and concluded "No working Groq model found" — a
   phrase `_is_permanent_failure()` matches, so the waterfall cooled the whole
   provider down. `json_validate_failed` is a fact about THAT REQUEST, not the
   model: the same model serves a smaller chunk fine. Now tracked separately and
   worded as the retryable bad request it is.

3. **Valid JSON was being discarded.** `openai/gpt-oss-120b` is a REASONING
   model — it returns a complete object and then keeps talking about its
   choices. `_isolate_object` handed the whole string to `json.loads`, which
   said "Extra data" and binned a good mapping, which then triggered fault 2.
   Now uses `json.JSONDecoder().raw_decode()`: parse the first complete object,
   ignore the essay that follows.

4. **Chunk size was the reliability lever nobody was holding.** Measured against
   `gpt-oss-120b`, same essay, same prompt, size the only variable:

   | chunk target | valid JSON |
   |---|---|
   | 150 words | 8/8 (100%) |
   | 250 words | 4/6 (67%) |
   | 400 words | 2/4 (50%) |

   A 400-word chunk asks for ~12 segments x 6 search terms = 70+ constrained
   fields in one response; the longer it generates, the likelier Groq's
   validator rejects the lot. `223fcb0` raised this 200 -> 400 to "halve API
   calls" and quietly made every mapping call a coin flip. Back to 150, tunable
   with `PROMOTE_CHUNK_WORDS`. A failed chunk costs a retry, a keyword fallback,
   or the whole run — far more expensive than an extra call.

**Coverage is now enforced, not requested.** `RULES: 1. Cover EVERY line` was an
instruction the model was free to ignore, and it did — a 549-word essay came
back with 97 words missing from the middle and nothing on screen admitting it.
`_repair_coverage()` reinstates any skipped run in its original position as a
keyword-mapped segment flagged `needs_remap`, so the UI shows it and the remap
button fixes it. The writer's word count is the contract.

**Verified on the failing case** — the essay pasted as ONE paragraph:

| | before | after |
|---|---|---|
| chunks | 1 | 4 |
| coverage | 82% | **100%** |
| duplicate passages | yes | **0 exact, 0 near** |
| needs_remap | — | 0/18 |
| moods | 1 | 7 distinct |

198 tests pass, 11 new. Also dropped `moonshotai/kimi-k2-instruct` (404 on every
call; its 404 kept becoming the "Last:" error in the leg's verdict, so the log
blamed a model nobody uses for a failure the primary caused).

**Still true, and not a code problem:** that run took 103s for 549 words against
a 180s SSE budget. Free-tier Groq caps at 8,000 tokens/MINUTE — roughly two
chunks a minute for all users combined — so a long piece cannot finish in time
no matter how good the code is. Dropping `openrouter` (flat 45s timeout when
reached) and `cerebras` (402 on every call) from `WATERFALL_ORDER` reclaims real
wall-clock. Beyond that it is one paid leg or accepted limits; there is no third
option and no clever code that changes the arithmetic.

**Test what strangers do, not what you do.** Every fault above was invisible to
the author's own usage. The e2e suite now pastes prose as one paragraph.

## Shipped 2026-08-20 — the dead-key outage

**Symptom:** "the prod server is dead." It was not. `GET /api/health` returned
200 with all five services registered, the box pinged, SSH answered, TLS was
valid, and prod's route table was byte-identical to local HEAD — so code and
deploy were exonerated in the first two minutes. What was dead was every leg of
the provider waterfall.

**Root cause 1 — credentials.** Groq's key had gone invalid (401
`invalid_api_key`) and Cerebras was 402 unpaid, leaving only Gemini's 20
requests/day. One Promote run (~15 calls) finished it off. After that every AI
path returned 502.

**The diagnostic that mattered:** `POST /api/blurb` failed in **0.59 seconds**.
The 08-07 outage produced the identical user-facing message after 8+ minutes.
Slow-fail means a hang; fast-fail means every leg rejected at the door
(401/402/429, or an already-`_dead` cooldown skipping for free). Elapsed time
named the fault class before a single log line was read.

**Root cause 2 — `load_dotenv(override=False)`.** `app/config.py:8` loads the
env once at import, and python-dotenv does **not** overwrite variables already
present in the process environment. Two consequences, both of which cost real
time that night: a `.env` edit does nothing until `systemctl restart`, and any
systemd `Environment=`/`EnvironmentFile=` entry silently outranks the file
forever.

**Shipped fix — the app stops lying about retryability.** The waterfall already
set `exc.permanent` when every leg died a non-healing death (401 / 402 /
exhausted daily quota) and the Promote retry paths already honoured it
(`mapper.py:323,331`, `promote/router.py:177`). Only the HTTP layer ignored it,
so the one place a human actually reads went on offering patience as the cure
for a dead key. `llm_error_to_response` now checks `.permanent` first — ahead of
the type dispatch, because a daily-quota exhaustion arrives as
`ProviderRateLimited` and its 429 "the free AI tier needs a breather" was
equally untrue. Permanent failures return **503 `upstream_down`** and say the
outage is service-wide and won't clear on retry; transient failures keep the 502
and the original wording. The message names no provider; the diagnosis goes to
the log as `provider_permanently_down`. 187 tests pass, 2 new.

**Waterfall order matters more than it looks.** Local was
`openrouter,gemini,groq,cerebras`; OpenRouter trickle-reads, so every chunk paid
the full 45s `PROVIDER_DEADLINE_SECONDS` before reaching a working leg —
**75.8s per chunk**. Putting Groq first: **4.7s. 16× faster, one variable.**
Order the waterfall by measured latency and remaining quota, not by history.

**Verified on prod after the fix** (on quality, never on arrival):
`/api/promote` 200 in 20.9s, 7 segments, `needs_remap 0/7`, 7 distinct moods;
`/api/promote/stream` 43.8s, 5 segments, `needs_remap 0/5`, 5 distinct moods,
136s of SSE headroom. Blurb returns three genuinely distinct variants.

**Two traps worth remembering.** `.env.bak` is **not** gitignored (`.gitignore`
matches `.env` exactly) — `sed -i.bak` on this repo would drop live keys into a
public working tree; back up outside the repo. And a local Quiet Shelf that
appears "broken everywhere" may simply not be running: port 8000 is **Pelco
Validate**, not a stale squatter, and killing it would take down the wrong
project.

## Shipped 2026-08-07 (late) — the Promote outage

**Symptom:** a DOCX that mapped in 15–30s locally starved on the live site and
failed with "Timed out waiting for chunks" after ~3 minutes.

**Root cause: an HTTP client timeout is not a deadline.** OpenRouter (first in
`WATERFALL_ORDER`, `openai/gpt-oss-20b:free`) returned 200 *headers* in ~5s then
dribbled the response body for 8+ minutes. httpx applies `read` PER SOCKET READ,
so any byte arriving before the timer expires resets it — `LLM_TIMEOUT_SECONDS`
(120s) never fired, `ProviderTimeout` was never raised, the waterfall never fell
through, and the promote stream gave up at `SSE_WAIT_TIMEOUT=180`.

**Fix (545832f):** `PROVIDER_DEADLINE_SECONDS = 45` gives each leg a true
wall-clock budget (daemon thread pool); expiry raises `ProviderTimeout`, turning
a silent hang into the honest failure the waterfall already handles. Plus
`TIMEOUT_STREAK_LIMIT = 2` → 300s cooldown so later chunks skip a bad leg at
zero cost; any success resets the streak. 182 tests pass (3 new regressions,
including a provider that never raises and never returns).

Same `VIDEO15.docx`, one variable changed:

| Ladder | Result |
|---|---|
| `openrouter,gemini,groq,cerebras` (before) | 180.2s, **0/3 chunks, failed** |
| `gemini,groq,cerebras` | 41.7s, 3/3 ✓ |
| openrouter first **+ fix** | 186.4s, 3/3 ✓ |

**Debugging method worth reusing:** md5 the served assets against local first —
all 18 static files were byte-identical, which exonerated the code and the
deploy immediately and pointed at environment. Then A/B one variable on one
machine. Then `faulthandler.dump_traceback()` from a watchdog thread to see
*where* it blocks; that stack (`httpcore._receive_response_body`) is what
disproved the initial "it's timing out at 120s" theory. **Note: httpx logs
`"HTTP Request ... 200 OK"` when HEADERS arrive, not the body — it is not proof
the call succeeded.**

**Deploy note:** the fix makes degradation graceful; it does not make a sick
provider fast. Until provider health recovers, prod wants
`WATERFALL_ORDER=gemini,groq,cerebras` in its `.env`.

## Shipped 2026-08-07

- **Reddit compliance.** Reddit's Responsible Builder Policy (June 2026) requires
  explicit approval for API access and prohibits masking identity. All UA-spoofing
  fallbacks were REMOVED (permanent test enforces the honest QuietShelf UA);
  app-only OAuth is built and dormant (`REDDIT_CLIENT_ID`/`SECRET` in `.env` +
  flag flip activates it once an access ticket is approved). Anonymous access
  403s from all tested networks — that's the policy, not a bug.
- **Scout UX**: clear-prompt button (two-click arm/confirm, 3s stand-down);
  FastAPI array-shaped 422 details now render as sentences, never
  `[object Object]`.
- **Thumbnail Studio**: corner-handle text resize (0.45–1.7×, preview-only —
  export repaints without the handle); `exact` mode through the cover-suggestions
  stack (frontend queries reach photo APIs unmangled; router + service n-clamps
  raised 5→12) — fixes recycled faces. Regression: `tests/test_cover_exact.py`
  includes a full-HTTP-path test because the router clamp hid from unit tests.
- **E2E unified**: `tests/qs_e2e_test.py` is the ONLY copy (root duplicate
  removed). AI-consuming tests (blurb, promote stream) are opt-in via `--ai`
  and minimal when on (1 blurb call, 1.2K-word stream) — the default run
  provably makes zero AI calls and never burns server quota. Includes Scout
  section (harvest + 422 check). `is_zipfile` misuse fixed via `BytesIO`.

- **Scout tab** — new independent service (`app/services/scout/`): `/api/scout/harvest`
  (search autocomplete across 5 engines + subreddit discussion) and
  `/api/scout/synthesize` (one waterfall call, bring-your-own-prompt, word-capped
  at 6000 material / 2500 prompt so one request can't eat the day's quota).
  Verified live: harvest returns real autocomplete material; empty request 422s.
- **Thumbnail Studio** and **Narrate**, mounted as sub-studios inside Promote.
- **Landing page gains a Scout door** — full-width, spanning both columns
  between the two rows (`.qs-door--wide`). Applied from the design drop-in.
- **`/api/health` now reports `scout`** — the services list was hardcoded and had
  gone stale, under-reporting what the app actually mounts.
- **Test collection repaired.** `tests/qs_e2e_test.py` matched pytest's default
  `*_test.py` glob, so pytest imported it during collection — where its
  module-level `sys.exit()` raised `INTERNALERROR` and **aborted the entire
  suite** (and fired live E2E traffic at production on every `pytest` run).
  `pyproject.toml` now pins `python_files = ["test_*.py"]`. The script still runs
  standalone: `python tests/qs_e2e_test.py`. **178 tests pass in ~18s** (they had
  been running zero).
- **Repo hygiene / public-repo scrub.** `_live.log`, `tests/test-run.log`, and
  `tests/test-report.log` were tracked and embedded local `C:\Users\...` paths —
  untracked (kept on disk) and gitignored, along with `/data/` scout snapshots.
  Production infrastructure detail (IP, host spec, paths, firewall, shell
  prompts) moved out of this public file into gitignored `DEPLOY.local.md`.

## Shipped in the launch session (2026-07-11 → 07-12)

- **Deployed to Hetzner** end to end: server, DNS, nginx, HTTPS, systemd.
- **Published to public GitHub.**
- **Story Map v2 — the corkboard.** Draggable pin-cards, labeled yarn threads
  (relationship type rendered *on* the line, colored by kind: oxblood =
  rivalry/betrayal, gold = romance, ember = family), deterministic
  importance-weighted starting layout, fit-to-width scaling, full-bleed
  breakout from the prose column.
- **Character editing.** Click a card → edit name, role, importance,
  personality, arc, all six texture fields → Save. Writes into the map object,
  so it updates the board, persists to localStorage, rides inside the
  downloaded `.json`, **and flows into Blurb/Promote grounding for free.**
  Layout positions persist the same way once dragged.
- **About page** — the four tabs, the "your story stays yours / anything added
  is stamped Imagined" promise, honest free-tier rate-limit note, GitHub links,
  clickable tab doors.
- **Private feedback box** — `POST /api/feedback` appends to `feedback.jsonl`
  on the server (gitignored). No email exposed.
- **Promote fixes** — orientation filter (Any/Horizontal/Vertical/Square →
  real Pexels `?orientation=` param, verified against the live site), result
  now survives refresh, live-busy lines built from the user's own pasted text.
- **Tooltips** across all four tabs (shared `Tooltip` in `ui.jsx`).
- **Logo** — V's own quill-and-inkpot art, background keyed to transparency,
  linework thickened; header, About hero, favicon, README.
- **requirements.txt regenerated** from the clean server install — two deps
  (`openai`, `python-multipart`) had been missing for months and only surfaced
  on the first truly clean install.

## Frontend architecture — READ BEFORE EDITING

**Since 1.2.0 the UI is `web/` (React + Vite + TypeScript).** `/` serves
`web/dist`; `/assets/*` its bundles. Dev: uvicorn on 8090 + `npm --prefix web
run dev` (Vite proxies `/api` to 8090). Ship: `python tools/web_build.py`,
commit `web/src` AND `web/dist`. `npm --prefix web run typecheck` before that.
Pure logic lives in `.ts` files (`grounding.ts`, `safeUrl.ts`, `api.ts`) so
pytest can run it under Node.

- **The classic UI (`static/*.jsx`, Babel in the browser) retired in 1.3.1.**
  `/classic` now redirects to `/` (307, so a rollback can still serve it). The
  last build with it is `v1.3.0`; the code is in git history.
- **Stylesheet:** `web/src/styles/index.css` (imported by `main.tsx`). Design
  tokens (`--ember-*`, `--ink-*`, `--paper-*`, `--space-*`) live there; app
  background `#15110d`.
- **`frontend/` is REFERENCE ONLY** (design-system source) — nothing serves it.
- `.qs-note` is a flex row expecting exactly two children (icon + one span).
  More loose children fragment the layout — wrap text in a single `<span>`.
- **No `web/dist` on a checkout = `/` answers 503** naming the fix; the API
  still works. `deploy.sh` refuses such a tree before it goes live.

## Known gaps (real, not blocking)

- **Access gate is not wired.** `app/deps.py` checks an `X-Access-Code` header,
  but the UI (`web/src/api.ts`) never sends one, and the server `.env` has no
  `ACCESS_CODE` line — so the check is bypassed entirely. **The site is open**,
  protected only by the hourly rate limiter and obscurity. Accepted for now.
  Building the frontend prompt + storage + header is the task before going wide.
- **Nothing notifies V of new feedback.** It shows on About with the owner code.
- **Format:** an uploaded file does not survive a page refresh.
- **Blurb:** the generated result does not survive refresh (Promote and Story
  Map now do).
- **EPUB cover in external readers** — unresolved. The in-app "It's a book now"
  mockup now shows the real uploaded cover or real theme palette, but an
  external reader showed no cover. Suspected Pandoc EPUB2-vs-EPUB3 cover
  convention gap. **To diagnose: open an actual generated `.epub` (it's a zip)
  and read the OPF manifest.**
- **Imagine overwrites the last saved map** (last-map-wins). Grounding can't
  lie — imagined defaults OFF downstream — but found-map default-on grounding
  is lost until re-mapped.
- Service runs as **root**; a dedicated non-root user is better practice.
- **Stale branding:** LICENSE and SKILL.md still say "Quiet Fight Club."
- **epubcheck deliberately not used** — the PyPI package wraps a Java tool, and
  nothing else in this stack needs a JVM. Current lightweight zip/mimetype/
  container/OPF check is sufficient. Optional-if-Java-detected is the banked
  middle path if this ever targets KDP-grade validation.

## Banked ideas (designed, not committed to)

- **Draw-your-own threads + add-your-own sticky notes** — completes "the
  writer's hands" phase started by character editing.
- **The 3,000-word ceiling** is the biggest real limitation (a novel is 80k).
  Chunked extraction with character-merging across chunks is the hard,
  high-value problem.
- **Self-contained HTML export** — one file, board data baked in, opens in any
  browser forever. (Gemini's prototype did this as a Python/Tkinter export;
  HTML is the better version — same durability promise, no Python prerequisite.)
- **Image / storyboard cards** on the board.
- **Honest continuity checker** — the one genuinely good idea in the Gemini
  prototype, rebuilt on this project's grounding discipline: facts as verbatim
  quotes with positions in the real text, verified — never invented scores.
- **A second app on the same Hetzner box** — technically straightforward: own
  port, own systemd unit, nginx routes by domain, own certbot cert. This is
  also the point where Coolify becomes worth reconsidering (it was correctly
  skipped for a single app). Multiple projects on one box is the argument for
  keeping CPX22 rather than resizing down.

## How to run locally

- **Simplest:** double-click `Start Quiet Shelf.bat` (Windows) → localhost:8090.
- **Docker:** `docker compose up --build` → localhost:8000.
- **Dev:** `.venv\Scripts\python -m uvicorn app.main:app --port 8090`.
- Needs a free key in `.env` (`LLM_PROVIDER` = gemini | groq | ollama). Format
  works with no key at all.
