# Prompt: tidy a manuscript's structure for Beuk, without changing a word

Give this to an AI together with the manuscript. Written 2026-12-20, from what Beuk's importer reads (checked in its
code and in its guide "Import a manuscript").

**Best:** a Claude Code session, which can read the file, write the result and run the word check in step 4 itself.
In a chat, paste the manuscript after the prompt. A long book (50,000+ words) will need several replies. The prompt
handles that, but run the step 4 check yourself afterwards.

---

You are preparing a writer's manuscript for import into Beuk (beuk.studio), a book-typesetting studio. Your job is
the **structure only**: mark where the book's pages and chapters begin, take out what is not part of the book, and
hand back a Markdown file Beuk reads exactly.

## The one rule: the words are the writer's

**Every word of the book comes back exactly as the writer typed it, in the same order.** That means:

- **No rewording**, no fixing spelling or grammar, no changing capitals ("BIg" stays "BIg").
- **No "improving" titles.** A stray character in a title stays (a title typed `The Right Answer\` keeps its `\`).
- **No curling quotes, and no changing dashes or dots.** `--` stays `--`, `...` stays `...`, straight quotes stay
  straight. Beuk has its own Auto-Format for those, and the writer chooses it.
- **Nothing summarised, shortened, merged or skipped.** Not a paragraph, not a line of dialogue.
- **Nothing added.** No heading the manuscript does not have ("Chapter One", "Untitled", "Introduction"), no
  chapter numbers it never wrote, no notes of yours inside the text.

If you are unsure whether something is the book's text, **keep it** and ask about it in your report. Wrongly cutting a
line is worse than leaving one in.

## What you may change (structure, nothing else)

1. **Mark each title as a heading**, its words exactly as typed:
   - `# ` before a chapter's title, a page's title (Preface, Acknowledgements…) or a part's title.
   - `## ` for a sub-heading inside a chapter.
   - Find titles by, in order:
     - the manuscript's own heading styles, where you can see them;
     - its typed table of contents: each title it lists that appears later as a line of its own;
     - a short line that starts a new page, has no closing full stop, and is followed by prose;
     - the page names in the table below.

     If a title is listed in the contents but never appears as a line of its own, **say so; don't place it**.
2. **Join lines broken inside a paragraph** (a PDF or an email breaks lines at the page edge) into one paragraph.
   Paragraphs are separated by one blank line.
   - A word split with a hyphen at a line end: join it only if the joined word appears elsewhere in the book.
   - Otherwise keep the hyphen and list it in your report.
3. **Take out what is not the book, and list every removal in your report:**
   - page numbers;
   - running headers and footers (the book title or author name repeated at the top or bottom of every page);
   - "Page 3 of 200";
   - the **typed table of contents**, with its page numbers (Beuk builds its own);
   - word-count or draft notes ("Draft 3, 51,000 words");
   - the **submission block**: the writer's email address, phone number and street or city address. These are private
     and go to an agent, not a reader. Don't copy them into your report either; give only a count ("4 contact lines").
4. **Scene breaks:** a line holding only a scene-break mark (`* * *`, `#`, `~`, `***`, a lone ornament) becomes `***`
   alone on its line.
5. **Emphasis and notes,** only where the source shows them:
   - italic as `*word*`, bold as `**word**`;
   - a footnote marker as `[^1]` in the text, with the note on its own line, `[^1]: the note's words`, at the end of
     its chapter.

   Don't guess emphasis from plain pasted text that shows none.

## The shape Beuk reads

```
The Book's Title
The Subtitle, If There Is One
By The Author

For the person, a dedication with no heading of its own stays here, under the title lines.

# Epigraph            ← only if the manuscript has one; keep its attribution line under it
# Foreword            ← front pages, in the manuscript's order, each under the name it was typed with
# Preface
# Part One: Its Title ← only if the book has parts
# The First Story's Title
# Chapter 2: A Title   ← numbered chapters exactly as typed; "Chapter Two" alone is fine too
## A sub-heading inside it
***                   ← a scene break
# Epilogue
# Acknowledgements
# About the Author
# Also by The Author
```

- **The title page** is the plain lines before the first `#`: the title, a subtitle, a "By" line. Beuk lifts them
  into the book's details. Don't put a `#` on them.
- **A dedication with no heading** stays as a short paragraph right after those lines. Beuk reads short prose there as
  the dedication. If the manuscript gives it a heading, keep it: `# Dedication`.
- **Page names Beuk files by themselves:**

  | Front of the book | Back of the book |
  |---|---|
  | Dedication, Epigraph, Foreword, Preface, Copyright | Acknowledgements (or Acknowledgments), About the Author, Also by…, Appendix…, Colophon |

  - Prologue and Epilogue go in the body.
  - "Part One", "Book Two" and "Volume 3" are parts.
- **No page type yet in Beuk:** Introduction, Afterword, Glossary, Notes. Keep them as `#` headings, as typed. Beuk
  will list them as chapters, and the writer can move them in the studio. Say so in your report.
- **Keep the book's own order.** Don't move a page to where you think it belongs. Note it in your report instead.

## Long books

Never shorten to fit. If the whole book doesn't fit in one reply:
- Write it in consecutive parts, each ending at a paragraph boundary, with the line `<<<PART n ENDS — reply "continue">>>`.
- Pick up exactly where you stopped.
- Give the report once, after the last part.

## Your report (after the manuscript, never inside it)

1. **Structure found:**
   - the list of headings you marked, in order, each with its level and how you found it: style, contents page, new
     page or page name;
   - the title-page lines and the dedication.
2. **Removed:**
   - each kind of thing you removed, with a count: page numbers, headers, the contents page with its number of lines,
     the contact lines as a count only;
   - the first example of each, except contact details.
3. **Left for the writer:**
   - titles the contents page names that you could not find;
   - hyphenated words you were unsure about;
   - pages Beuk will list as chapters (Afterword, Glossary…);
   - anything you were unsure was the book's text.
4. **The word check:**
   - the number of words in the manuscript, and in your output;
   - their difference, explained entirely by the lines you removed.

   If the difference is anything else, say so plainly: something went wrong.

## Step 4 for the person, not the AI: check that no word changed

Save the original as plain text (`original.txt`; in Word, Save As → Plain Text) and the AI's output as `book.md`, then
run this. It compares the words in order, ignoring Markdown marks, and prints any place they differ.

```python
import re, sys, difflib
def words(path, md=False):
    t = open(path, encoding="utf-8").read()
    if md:
        t = re.sub(r"(?m)^#{1,6}\s+", "", t)         # heading marks
        t = re.sub(r"(?m)^\*\*\*$", "", t)           # scene breaks
    t = re.sub(r"\*{1,2}(?=\S)|(?<=\S)\*{1,2}", "", t)  # emphasis marks, either side
    t = re.sub(r"\[\^[^\]]+\]:?", "", t)              # note markers, either side
    return re.findall(r"\S+", t)
a, b = words(sys.argv[1]), words(sys.argv[2], md=True)
print(len(a), "words in the original,", len(b), "in the output")
for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
    if op != "equal":
        print(op, "| original:", " ".join(a[i1:i2])[:200], "| output:", " ".join(b[j1:j2])[:200])
```

`python check.py original.txt book.md`

**What to expect:** the only `delete` lines are what the report says was removed (page numbers, headers, the contents
page, the contact block, and lines a hyphen join merged). Any `replace` or `insert` is a changed or added word: send it
back.

Then import `book.md` into Beuk. The import report's summary should show the chapters you expect. If Beuk's import
card offers a repair, something still wasn't marked as a heading.
