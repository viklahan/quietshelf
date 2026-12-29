# Scout: five topics of the week, then your own script

Status: approved by V on 2026-12-28, built as 1.32.0. What the first real runs changed is marked (built).

## Why

Scout and Promote had become the same thing: a script in a box. V's split (2026-12-28):
**Scout finds what is worth writing about and is where the script gets written. Promote makes the
voice and video.** Scout ends when the script is ready.

## Goals

- Show five topics people are thinking about this week, each backed by a number we can prove.
- Let people write in Scout or bring a file, as on the other tabs.
- Keep the seven feelings and their locked scripts exactly as they are.
- One button at the end: **Create video**, which opens Promote with the script in place.

Not goals: Scout writing scripts with AI, news or politics, making voice or video in Scout, accounts.
It would be a failure if a topic were invented, a rise were really noise, or the page got busy again.

## The page

    This week, people are thinking about                      Updated today
    [Family estrangement +21%] [ ... ] [ ... ] [ ... ] [ ... ]
        opens underneath, one at a time:
        What they ask      up to 6 search questions
        What they say      up to 3 short posts, no names, each linked to the original
        Readers            this week against last, linked to the article
        [Write about this]

    Or start from a feeling:  Trust  Loss  Faith  Hope  Sadness  Joy  Anger

    Title
    [ your script ]                                            Versions
    or drop a file (Word, RTF, text)
    899 words      [Create video]  Copy  Download

- The script box is always there, not only after a feeling is picked.
- **Write about this** puts the topic beside the box as a reminder. It adds nothing to the script.
  Unsaved writing is kept as a version first, as switching feelings does today.
- A file goes through the reader Promote already uses (`/api/promote/extract`), and opens as a version.
- The limit stays 1,000 words. A longer file still opens; Create video waits until it is cut.
- Everything people have saved in Scout stays (`qs.scout.desk` keeps its shape).

## Where the topics come from

- `app/services/scout/topics.py` holds 135 human topics (built: weaker entries came off). Each has a name, its Wikipedia article,
  a few ways people say it ("haven't spoken to my mother"), and a group, so two versions of one idea
  never both appear.
- **Ranking is counting, in code, with no AI.** Readers of the article over 7 days against the 7
  before. To count as rising, a topic needs at least 500 readers this week and a change bigger than
  chance: `(now - before) / sqrt(now + before) >= 2`. The biggest percentage rises win.
  (built) It must also beat last week's middle day on 5 of 7 days, so one odd day is not a rise.
- If fewer than five pass, the rest are the most-read topics, marked "Much read", with no rise claimed.
- Then, for those five only: search questions from Google, YouTube and Bing (kept only when they are
  questions), and Bluesky posts from the last 7 days.
- Posts are noisy: "silent treatment" also found a fishing game. One small AI call per topic sorts them.
  (built) The same call sorts the questions, which had Dumbledore and pop songs in them. If it fails,
  that topic shows **neither**, never unsorted ones.

| Source | Decision | Why |
|---|---|---|
| Wikipedia readers | ranks the topics | tried on 50 topics, sensible for the week |
| Google, YouTube, Bing suggestions | what they ask | tried, strong |
| Bluesky | what they say | tried, useful once sorted |
| GDELT news | left out | tried: film lists for "boredom", nothing for "silent treatment" |
| Sites' own trending lists | left out | tried: politics, football, game shows |
| YouTube videos | later | needs a free key from V |
| Reddit | later | refuses us without an approved account |

## When it runs

- Once a day, early morning Pacific, and at startup if there is nothing from the last 24 hours. One
  result for everybody, saved in `data/scout/topics.json` (git-ignored), so a deploy keeps it.
- `GET /api/scout/topics` only reads that file: no wait, and visitors use up nothing.
- Cost: about five small AI calls a day for the whole site.
- If a run fails, yesterday's stays up with its real date. After 8 days it is hidden, and the page
  carries on with the feelings and the box.
- Wikipedia only answers sites that say who they are. That is the `SCOUT_CONTACT` setting on the
  server. V has approved giving the site's address. Without it there are no topics, and the log says so.

## My calls, for V to check

- **Left off the list:** suicide, self-harm, abuse and eating disorders. Quoting strangers there
  could hurt someone. Holidays are off too: they rise every year and say nothing.
- **Real people's posts:** short, no names, always linked, and refreshed daily so a deleted post goes.
- "Make the video" becomes "Create video".
- The old "Research and write" code stays switched off and untouched. Deleting it is a separate change.

## Added in 1.33.0: a way in (V approved 2026-12-29)

Gemini's free calls reset daily and went unused, and **Write about this** opened an empty page. Each
topic now carries a title, contradiction, moment and question, written once a morning by the best
writer from the questions and posts above. Scripts are still the writer's own. A full draft a night,
for V only, waits until V has read a week of these.

## Added in 1.35.0: more places (V asked 2026-12-29)

Only Bluesky was monotonous, and short posts name a feeling without showing it. Tried on five topics:
WordPress blogs strong; Lemmy good only in its personal communities; Mastodon thin. See `voices.py`.

## Approaches

- **A. Rank a list of human topics (V's choice).** Every topic has a number. It can't find a topic
  that isn't on the list, so the list grows.
- B. AI names topics from posts. Can surprise, but can't prove a rise and can invent.
- C. Sites' trending lists. Real, but politics and sport.

## Also changes

- Help: Scout's tab ends at Create video, so the Scenes, Voice and Video pictures added in 1.31.1 come
  off it and its other pictures are retaken. Tour, About and tooltips match. STATUS.md and version.

## How we know it works

- Ranking tests with fixed numbers: under 500 readers, a rise within chance, fewer than five risers,
  two topics from one group, a source that fails.
- Failed sorting shows no posts or questions. A failed run keeps yesterday's. A spoiled file shows no topics.
- Existing drafts open unchanged. A file over 1,000 words opens and blocks Create video.
- In a browser, desktop and phone, dark and light: topic, write, import, Create video, script in Promote.
- One real run on this PC before release, and V reads the five topics.
