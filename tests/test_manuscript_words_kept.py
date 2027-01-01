"""Format promises every word verbatim. These are the ways a manuscript used to lose some."""
import html
import io
import re
import zipfile

import pytest

from app.services.format import plain, typography
from app.services.format.converter import convert_to_epub
from app.services.format.models import Theme
from app.textfile import decode


def book(tmp_path, name, data, **kw):
    src, out = tmp_path / name, tmp_path / "out.epub"
    src.write_bytes(data)
    convert_to_epub(source=src, out_path=out, title="Typed Title", author="Typed Author", theme=Theme.classic, **kw)
    with zipfile.ZipFile(out) as z:
        return {n: z.read(n) for n in z.namelist()}


def chapters(files):
    return [html.unescape(re.sub(r"\s+", " ", files[n].decode())) for n in sorted(files) if re.search(r"/ch\d+\.xhtml$", n)]


TEXT = "“It’s a café,” she said — “naïve…”"


@pytest.mark.parametrize("how", ["utf-8", "utf-8-sig", "cp1252", "utf-16", "utf-16-le", "utf-16-be"])
def test_no_letter_is_lost_however_the_file_was_saved(tmp_path, how):
    assert decode(f"Chapter One\n\n{TEXT}\n".encode(how)) == f"Chapter One\n\n{TEXT}\n"
    page = chapters(book(tmp_path, "a.txt", f"Chapter One\n\n{TEXT}\n".encode(how)))[0]
    assert "<h1>Chapter One</h1>" in page and f"<p>{TEXT}</p>" in page


def test_one_windows_letter_does_not_spoil_a_utf8_file():
    assert decode("café ".encode() + b"\x93stay\x94") == "café “stay”"


@pytest.mark.parametrize("typed", [
    "A <whisper> came.", "C:\\new\\table", "1986. That was the year.", "a*b*c", "[ghost]: a line she kept",
    "[^1]: a note nobody cites", "% of people who leave", "- not a list, a breath", "> she typed this", "5 < 6 & 7 > 2",
    "secret: words kept", "| a | b |", "$5 and $6", "^up^ ~down~", "* See the note.", "#hashtag",
])
def test_plain_text_is_not_markdown(tmp_path, typed):
    page = chapters(book(tmp_path, "a.txt", f"Chapter One\n\nBefore.\n\n{typed}\n\nAfter.\n".encode()))[0]
    assert f"<p>{typed}</p>" in page


def test_indents_lines_and_breaks():
    def paras(text):
        return [re.sub(r"\s", lambda m: "/" if m[0] == "\n" else " ", "".join(
            {"Space": " ", "LineBreak": "\n"}.get(x["t"], x.get("c")) for x in b["c"])) if b["t"] == "Para" else b["t"]
            for b in plain.blocks(text)]

    assert paras("\tFirst one.\n\n\tSecond one.") == ["First one.", "Second one."]
    assert paras("First one.\n\tSecond one.\n\tThird.") == ["First one.", "Second one.", "Third."]
    assert paras("roses are red\nviolets are blue") == ["roses are red/violets are blue"]
    wrapped = "This line was wrapped by an old editor at a fixed\nwidth, so all of these lines are one single paragraph\nof prose."
    assert paras(wrapped) == [wrapped.replace("\n", " ")]
    long = "A paragraph on one long line, as most editors save it, which goes on well past any width a person would wrap at."
    assert paras(f"{long}\n“Hello,” she said.") == [long, "“Hello,” she said."]
    assert paras("One.\n***\nTwo.\n\n---\n\nThree.") == ["One.", "HorizontalRule", "Two.", "HorizontalRule", "Three."]


@pytest.mark.parametrize("line", [
    "Chapter One", "CHAPTER 12", "chapter iv", "Chapter Twenty-One", "Chapter Twenty One", "Chapter 4. Sky", "Chapter 4 - Sky",
    "Chapter Seven: The Return", "Part Two", "Part the First", "Chapter the Last", "Ch. 3", "Prologue", "Epilogue: After", "Book One",
])
def test_chapters_are_found(line):
    assert plain.is_chapter(line)


@pytest.mark.parametrize("line", [
    "Part of me wanted to leave.", "Chapter meetings were dull.", "Part I didn't like was the end.", "Part mild, part cruel.",
    "Chapter One was the hard one.", "Chapter One Was hard, she thought.", "Book him.", "Prologue prose.", "Introductions were made.",
])
def test_prose_is_not_a_chapter(line):
    assert not plain.is_chapter(line)


RTF = rb"{\rtf1\ansi First {\i slanted} para caf\'e9 na" + b"\xef" + rb"ve.\par Second para.{\footnote note words}\par Chapter Two\par Third \u8220?quoted\u8221? para.\par}"


def test_rtf_keeps_paragraphs_italics_and_footnotes(tmp_path):
    one, two = chapters(book(tmp_path, "a.rtf", RTF))
    assert "<p>First <em>slanted</em> para café naïve.</p>" in one and "<p>Second para." in one and "note words" in one
    assert "<h1>Chapter Two</h1>" in two and "“quoted”" in two


def test_word_chapters_that_were_only_typed(tmp_path):
    docx = pytest.importorskip("docx")
    d = docx.Document()
    for line in ("Chapter One", "Hello.", "Chapter Two", "Bye."):
        d.add_paragraph(line)
    raw = io.BytesIO()
    d.save(raw)
    pages = chapters(book(tmp_path, "a.docx", raw.getvalue()))
    assert [re.search(r"<h1>(.*?)</h1>", p).group(1) for p in pages] == ["Chapter One", "Chapter Two"]


def test_markdown_is_read_as_markdown(tmp_path):
    pages = chapters(book(tmp_path, "a.md", b'## One\n\nA *b*.\n\n## Two\n\nC -- "d"\n'))
    assert len(pages) == 2 and "<em>b</em>" in pages[0] and 'C -- "d"' in pages[1]


def test_what_the_writer_typed_is_on_the_title_page(tmp_path):
    files = book(tmp_path, "a.md", b"---\ntitle: Other\nauthor: Someone\n---\n\n# One\n\nProse.\n")
    page = next(v.decode() for n, v in files.items() if "title_page" in n)
    assert "Typed Title" in page and "Typed Author" in page and "Other" not in page


def test_the_page_offers_exactly_the_files_the_server_reads():
    from pathlib import Path

    from app.services.format.converter import SUPPORTED

    page = (Path(__file__).resolve().parents[1] / "web/src/pages/FormatPage.tsx").read_text(encoding="utf-8")
    assert {"." + x for x in re.findall(r"'(\w+)'", re.search(r"QS_ALLOWED = \[([^\]]+)\]", page).group(1))} == SUPPORTED


def test_covers(client):
    from PIL import Image

    def send(cover, **form):
        return client.post("/api/format", data={"title": "T", "author": "A", "theme": "epic", **form},
                           files={"file": ("b.txt", b"Hello.", "text/plain"), "cover_image": ("c", cover, "image/png")})

    bad = send(b"not an image")
    assert bad.status_code == 415 and "JPEG or PNG" in bad.json()["message"]
    raw = io.BytesIO()
    Image.new("RGB", (300, 400), (90, 120, 150)).save(raw, "JPEG")

    def inside(resp):
        with zipfile.ZipFile(io.BytesIO(resp.content)) as z:
            return next(z.read(n) for n in z.namelist() if re.search(r"media/.*\.(jpg|png)$", n))

    assert inside(send(raw.getvalue())) == raw.getvalue()  # the writer's own cover, untouched
    titled = Image.open(io.BytesIO(inside(send(raw.getvalue(), cover_title="true"))))
    assert titled.size[1] > titled.size[0] > 1000
    top = titled.convert("L").crop((0, int(titled.height * 0.15), titled.width, int(titled.height * 0.3)))
    assert top.getextrema()[1] > 200  # light letters on it


def test_marks_are_paired_as_before():
    def seen(text):
        def walk(nodes):
            return "".join({"Space": " ", "LineBreak": "/"}.get(n["t"]) or (n["c"] if n["t"] == "Str" else f"{n['t'][:2]}({walk(n['c'])})") for n in nodes)
        return walk(plain.inlines(text))

    assert seen("a *b c* d") == "a Em(b c) d" and seen("**b** ***c***") == "St(b) Em(St(c))"
    assert seen("*a **b** c*") == "Em(a St(b) c)" and seen("<i>a <b>b</b></i>") == "Em(a St(b))"
    assert seen("_a b_ c_d_e") == "Em(a b) c_d_e" and seen("x<br/>y") == "x/y"
    for typed in ("2*3*4", "* not this *", "a *b", "<i>open", "</i>", "__init__", "****", "*", "_ _", "_a b _c", "<i></i>"):
        assert seen(typed) == typed, typed


def test_a_hostile_file_cannot_hold_up_the_site():
    import time

    from app.ingest import extract_text
    from app.services.promote.mapper import _clean_transcript

    docx = pytest.importorskip("docx")
    d = docx.Document()
    cell = d.add_table(1, 1).cell(0, 0)
    cell.text = "one cell"
    cell._tc.grid_span = 5_000_000
    wide = io.BytesIO()
    d.save(wide)
    began = time.monotonic()
    for mess in ("*a ", "<i>", "_a ", "<br", "**a* ", "<i><b><u>"):
        plain.inlines(mess * 40_000)
    plain.blocks("a\n" + " b\n" * 40_000)
    typography.apply([{"t": "Para", "c": [{"t": "Str", "c": "'" * 1_000_000}]}])
    _clean_transcript("[" + " " * 50_000)
    _clean_transcript("[" * 50_000)
    assert extract_text(wide.getvalue(), ".docx") == "one cell"
    assert time.monotonic() - began < 10


def test_only_ordinary_pictures_are_unpacked():
    from PIL import Image

    from app.services.format.cover import BadCover, own_cover

    huge, odd = io.BytesIO(), io.BytesIO()
    Image.new("1", (10_000, 6_000)).save(huge, "PNG")
    Image.new("RGB", (300, 400)).save(odd, "TIFF")
    for data, why in ((huge, "too large"), (odd, "JPEG or PNG")):
        with pytest.raises(BadCover, match=why):
            own_cover(data.getvalue())
