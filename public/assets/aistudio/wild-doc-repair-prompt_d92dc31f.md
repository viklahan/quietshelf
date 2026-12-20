# Prompt: a file from the wild came into Beuk badly. Find out why, and make Beuk read it.

Paste this into a Claude Code session in `beuk-final/beuk-saas`, and fill in the two lines below.
Written 2026-12-20 from the Quiet Shelf EPUB work (#304, #305, #306).

```
FILE: <full path to the writer's file>
WHAT I SAW: <what came in wrong, e.g. "Preface has 51K words", "Chapter 2 shows Ch. One - Chapter One">
```

---

A writer's file came into Beuk with the wrong structure. Your job: find the root cause, make Beuk's import handle this
shape of file, and prove it. Read `CLAUDE.md` first. The one law: never fabricate; measure, then report.

## Rules that do not bend

- **The writer's file is private.** Copy it into your scratchpad and work on the copy. It never goes in a commit, a test,
  a PR, a log you paste, or a code comment. Mask emails and phone numbers whenever you print its text. Tests use a
  **made-up file in the same shape**: invented words, `example.invalid` emails, 555 phone numbers.
- **Never name the tool that made the file** in `client/index.html` (`tests/branding.test.ts` fails). Say "an EPUB from
  another tool".
- **The words are the writer's** (V's ruling, 2026-12-09):
  - The **plain import** may only get better at *recognising* what a file already is: a title page, a contents page, a
    heading.
  - Anything that **changes structure** (where sections begin, a heading the file set taken out) happens only when the
    writer presses **Repair** on the import card. The card says what it found and offers it.
  - Titles stay **exactly as typed**: capitals, a stray `\`, digits. Never invent a word ("Untitled Chapter" counts as
    inventing).
- **Every character accounted for:** the import tally's `unaccounted` stays **0**. Anything the import sets aside is
  counted in a named bucket (title page, contents, and so on).
- **No deploys.** Ship a branch and a PR for V's merge. Deploy only when V says so.

## 1. Measure (change nothing yet)

1. Unpack the copy:
   - **EPUB:** the OPF metadata (title, creator); the spine; the nav entries; each file's headings (h1–h6) versus `<p>`
     counts; any `epub:type`.
   - **DOCX:** paragraph styles, outline levels, page breaks.
2. Run the real file through the importer **twice, plain and with Repair**. Use the harness in
   `studio/test/import-repair.test.ts` (`importDocx`, which supplies `repairForImport`). The Valhalla structure harness
   does **not** supply the repair, so a probe there lies.
   - Pass the option the card would: `{ repair: true }`, `pages: true` or `contents: true`.
   - Add a temporary `it('ZZ…')` that prints, per section: kind/type, title, number, word count, and the outline label
     (`sectionName` from `studio/src/book/outlineRows.ts`). Also print the card's item kinds, `tally.unaccounted`,
     `doc.meta` and whether `doc.manuscript` email/phone are set. **No section text.**
   - Run it with `--silent=false -t ZZ`.
3. Print the parser's input (the first 40 lines, after the reader). That is the text `parseManuscript` actually sees.

## 2. Find the root cause, by name

Check the file against the import's known gates before you invent a new one:

| Mechanism | Where | What it needs |
|---|---|---|
| Repair offer (`BEUK:importrepair`) | `irRepairAtParse` | **No heading at all** (`!pk.styled`) and more than 1 chapter |
| Few-chapters warning + page repair (`BEUK:fewchapters`) | `irPagesAsChapters` | Page breaks in **Word/ODT/RTF only**, never EPUB |
| Contents page as answer key (`BEUK:contentstitles`) | `irContentsAsHeadings` | A "Contents / Table of Content(s)" line, then 3+ `title<space/tab/dots>page` lines, titles found later as whole lines |
| A made-up "Chapter N" over the front (`BEUK:inventedchapter`) | same, Repair only | The first heading a bare "Chapter N", before the contents page, which does not list it |
| Title page with no `epub:type` (`BEUK:titlepagefile`) | `epubTitleOnlyPage` | A page holding only the OPF title + creator, before any text |
| "Chapter One" shown once (`BEUK:barechapter`) | `chapterNumShown` (`src/book/docx/docx.ts`) | Title equals "Chapter " + number |
| Title-page reader, contact lines → manuscript (`BEUK:titlepage`, `BEUK:titlecontact`) | `imTitlePageRun` | A front block **before** the first heading |
| A heading repeating the book's title → front matter | `parseManuscript` | `identity.title`. **The EPUB run parses with none, deliberately** |
| Plain-line segment boundaries | `isSegmentBoundary` | Hazard: a plain "contents" line there sets the rest of a book aside |

State the root cause as **OBSERVED** (you ran it) or **DERIVED** (read from code), and name the gate that missed.

## 3. Fix it, test first

1. **Made-up fixture in the file's exact shape.** Extend the fixture in `import-repair.test.ts` or write a new test file
   with `// @vitest-environment node` and `setupImport` from `studio/test/import-given.ts`.
2. **Watch each test fail for the right reason,** then fix. For a display rule, prove it's red by switching the rule off
   for one run.
3. Code goes in `client/index.html` (the studio 2.0 uses it through the generated closure). Mark it `BEUK:<name>`, with
   a comment saying what file shape it is for and V's ruling.
   - **Generated blocks are never hand-edited.** The engine modules are `npm run engine`; a module may hold only
     exported functions. Strings are `npm run strings`.
4. **New card strings:**
   - Add them in `src/i18n/strings/*.json` in all 15 languages, inserting **line by line**. `json.dumps` reformats the
     whole file.
   - The 14 non-English drafts are UNSIGNED. List them in `docs/strings-pending-signoff.md` as the next section.
   - Add the keys to `HOLDS` in `tests/import-card.test.ts`, and the new item kind to the group list in
     `studio/test/import-card-redesign.test.ts`.
5. **A new function the EPUB build reaches** goes in `EPUB_CLOSURE` (`src/book/epub/closure.ts`). Raise the two counts
   in `studio/test/export-closure.test.ts`, with the reason.
6. Back up `client/index.html` before any experiment. **Never chain `git checkout -- <file>`** into a command: it once
   wiped a session's page edits.

## 4. Prove it

- Run the new tests, then `cd studio && npx vitest run test/import` (all import tests).
- Server, with `--test-concurrency=2`:
  - `tests/import-card.test.ts`
  - `tests/branding.test.ts`
  - `tests/book-epub-closure.test.ts`
  - `tests/engine-generated.test.ts`
  - `tests/docx.test.ts`
  - `tests/strings-roundtrip.test.ts`
  - `tests/manuscript-repair.test.ts`
  - `tests/localization.test.ts`
  - `tests/manifest-cards.test.ts`
- `node tools/page-selfchecks/run.mjs` (with `PLAYWRIGHT_CORE`). The result must be **"as the ledger says"**.
- `npm run test:bench` for the whole server suite. Never bare `npm test` on Windows.
- **The Legion runs short of memory.** If the harness stops a run, don't keep restarting it: open the PR and let CI's
  46 checks be the full run. Read every red. A network reset in an e2e job is a flake: re-run it with
  `gh run rerun <id> --failed`.
- **The real file again,** plain and with Repair. Report the before/after section list (titles, numbers, words) and
  `unaccounted`. Then delete the ZZ test.
- If a change touches what a chapter *looks* like, check that no golden book in `tests/fixtures/books/real` changes.

## 5. Ship and report

- **Branch off `origin/main`:** fetch it, never pull. Local `main` tracks another remote.
- **Commit:**
  - Add a `CHANGELOG.md` entry in its voice: what the writer meets.
  - The PR body says: why, the root cause, the fix, what was verified with numbers, and what wasn't.
  - Use the attribution lines from this session's reminder.
- **Update the memory note** `import-files-from-the-wild.md`.
- **Report to V in plain words:**
  - what happened;
  - the root cause;
  - the fix and its PR link;
  - the real file's result;
  - what is still open, as a question for V's ruling;
  - that the writer must **re-import and press Repair** after the deploy (a book already on prod is never touched).
- **If the file came from a tool V owns** (Quiet Shelf), also say what the tool should have produced. The producer-side
  prompt is `beuk-final/quiet-shelf-epub-structure-prompt.md`.
