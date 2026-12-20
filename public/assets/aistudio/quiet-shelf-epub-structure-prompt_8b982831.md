# Prompt: Quiet Shelf's EPUB export must carry the book's structure

Paste this into the session or tool that builds Quiet Shelf's EPUB export. It was written on 2026-12-18 from one
EPUB that export made (identifier `urn:uuid:quietshelf-<ms>-<random>`, fonts Quicksand as "BodyRound"). Every
defect listed below was measured in that file; none is guessed. The exporting code was not found in the local
Quiet Shelf checkout, so this prompt states what the EPUB must be, not which lines to change: find the code first.

---

## The job

Quiet Shelf turns a writer's manuscript (usually a Word file) into an EPUB. Today the EPUB loses the book's
structure: every title becomes a plain paragraph and the whole book goes into one file. Make the export carry the
structure the manuscript has, exactly, and never invent or change the writer's words.

**The one law: never fabricate.** No text the manuscript does not hold (no "Chapter One" it never wrote), no word
changed, no title "improved". Where you cannot tell what the structure is, say so in the export report and stop;
do not ship a one-chapter book that looks fine.

## What the current export did (measured on a real file)

1. **The whole manuscript in one `ch01.xhtml`** (326 KB, 1,672 paragraphs) after a separate `titlepage.xhtml`.
2. **An invented heading.** The only heading in the book is `<h1>Chapter One</h1>`. The manuscript has no such line.
3. **Every real title flattened to `<p>`.** 23 story titles, "Preface", "Acknowledgements", "Afterword", "Glossary":
   all plain paragraphs, no class, no style. Nothing in the file marks them as titles.
4. **The typed table of contents kept as body text**, with its print page numbers ("Preface", tab, "III"; each
   story, tab, its page). Page numbers mean nothing in a reflowable EPUB.
5. **The title page twice.** `titlepage.xhtml` holds the title and author, and `ch01.xhtml` opens with the
   manuscript's own title, subtitle and "By …" lines again.
6. **The title from the file name.** `dc:title` and the title page read "<Title> Manuscript Word": the words
   "Manuscript Word" came from the uploaded file's name. `dc:creator` is the name in capitals, as no line of the
   manuscript writes it.
7. **The writer's submission contact block in the book**: their name, email, phone number and city, as body text.
   That block is for an agent or editor, not for readers.
8. **The dedication inline**, two paragraphs under the invented heading, not a page of its own.
9. **`nav.xhtml` and `toc.ncx` list two entries**: the title page and "Chapter One".
10. **No `epub:type`** anywhere: nothing says what is a dedication, a preface, a chapter, a glossary.

A reading app or an importer (Beuk) receiving that file sees one 51,000-word chapter. Its words all arrived;
its structure did not.

## What the export must produce

**One section, one file.** Each section of the book is its own XHTML file in the spine, in the manuscript's
order: title page, copyright (if any), dedication, epigraph (if any), preface/foreword, each chapter or story,
then the back matter (acknowledgements, afterword, glossary, about the author…).

**Every section opens with its title as a real heading**, `<h1>` (or `<h2>` under a part), its text exactly as
the manuscript types it: same capitals, same punctuation, same stray characters (a title typed "The Right
Answer\" keeps its backslash; report it, do not fix it). Never a heading the manuscript does not hold.

**Semantics on every section**: `epub:type` on the `<section>` (or `<body>`): `titlepage`, `copyright-page`,
`dedication`, `epigraph`, `preface` / `foreword`, `chapter` (inside `bodymatter`), `acknowledgments`,
`afterword`, `glossary`, `appendix`. Glossary entries as `<dl><dt>…</dt><dd>…</dd></dl>` when each line is
"Term – meaning".

**Navigation from the sections, not from a typed list.** `nav.xhtml` lists every section by its title, plus
`landmarks` (`toc`, `bodymatter`). `toc.ncx` matches it. The manuscript's typed table of contents with page
numbers is **not** carried into the book: say in the export report that it was left out, how many lines, and
that the EPUB's own contents replaces it.

**Metadata from the manuscript, never the file name.** `dc:title` = the manuscript's title line; a subtitle line
goes in as `<meta refines="#title" property="title-type">subtitle</meta>` on its own `dc:title`; `dc:creator` =
the name as the by-line writes it. Strip nothing from the writer's title; simply never add the file name to it.

**The submission block stays out of the book**: lines with an email address, a phone number, or a street/city
address in the front block before the first section are the writer's contact details. Leave them out of the
EPUB and list them in the report ("left out: 4 contact lines"). Never publish a writer's phone number or email.

**The title page once**: `titlepage.xhtml` from the metadata; the manuscript's own title/subtitle/by lines are
that page, not a duplicate at the top of chapter one.

## How to find the structure (in this order)

1. **The manuscript's styles**: Word's Title, Subtitle, Heading 1/2 (by outline level, not only by style name:
   Pages and others name their heading style "Heading" with `w:outlineLvl 0`).
2. **The typed table of contents as the answer key**, when the styles say nothing: a "Contents" / "Table of
   Contents" / "Table Of Content" line followed by 3+ lines of "title, then a page number (arabic or roman)"
   after a tab, spaces or dot leaders. Each title found later as a **whole paragraph of its own**, in the same
   order, each once, is a section title. A title the body never repeats on its own line is reported, not guessed.
3. **Page breaks**: a paragraph that starts a new page and is short, with no closing full stop, is a title
   candidate. Confirm it against 1 or 2 before using it alone.
4. **Named pages**: a whole-paragraph "Preface", "Foreword", "Acknowledgements", "Afterword", "Glossary",
   "Dedication", "About the Author" opens that page.

If none of these gives two or more sections for a manuscript over ~10,000 words, **stop and say so**: "this
manuscript has no titles Quiet Shelf can read; give each title a heading style (Heading 1 in Word and Google
Docs) and export again." Do not emit a one-chapter EPUB.

## Proof before you call it done

Build a **made-up test manuscript** in the exact shape of the failing one (do not use any real writer's file in
tests or commits: it carries their contact details): a title page block with a fake email and phone, a two-line
dedication, "Preface" + prose, a typed contents page with tab + page numbers and a roman page for the preface,
four stories (one title starting with a digit, one ending in a stray `\`), "Acknowledgements", "Afterword",
"Glossary" with "Term – meaning" lines. All titles as plain Normal paragraphs, no heading styles. Then a second
copy with real Heading 1 styles. Both must export to:

- one spine item per section (title page, dedication, preface, 4 stories, acknowledgements, afterword, glossary);
- each section's `<h1>` text **byte-equal** to the manuscript's title line;
- `nav.xhtml` listing each, `epub:type` on each, no "Chapter One" anywhere;
- no typed contents lines, no page numbers, no email or phone in any XHTML; the report naming what was left out;
- `dc:title` without "Manuscript", "Word" or the file name;
- **every word of the manuscript's body present, in order** (strip markup, compare the word sequence; the only
  differences allowed are the contents lines, the contact lines and the title-page lines moved to the title page);
- **EPUBCheck: 0 errors, 0 warnings.**

Then the end-to-end check: import the made-up EPUB into Beuk (beuk.studio). It must arrive with its sections and
**no** "Sections may be missing" card. If Beuk offers that repair, the export is still flattening titles.

Report back: what you changed, the test results with their numbers, the EPUBCheck output, and anything you could
not do, plainly, with the reason.
