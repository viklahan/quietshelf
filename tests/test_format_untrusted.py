"""A manuscript is untrusted input: nothing in it may pull a file off the
server, or a URL, into the finished EPUB. The canary is a dummy file."""
from __future__ import annotations

import base64
import re
import zipfile

import pytest

from app.services.format.converter import convert_to_epub
from app.services.format.models import Theme

CANARY = b"CANARY_KEY=not-a-real-secret"
PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)
THEME = next(iter(Theme))


def build(tmp_path, source, title="My Book", author="A Writer"):
    out = tmp_path / "out.epub"
    convert_to_epub(source=source, out_path=out, title=title, author=author, theme=THEME)
    with zipfile.ZipFile(out) as z:
        return {n: z.read(n) for n in z.namelist()}


def text_of(files):
    return b"\n".join(v for k, v in files.items() if k.endswith((".xhtml", ".opf"))).decode("utf-8")


@pytest.fixture
def canary(tmp_path):
    p = tmp_path / "dummy.env"
    p.write_bytes(CANARY)
    return p.as_posix()


@pytest.mark.parametrize("body", [
    "![x]({p})",
    "[![x]({p})](https://example.com)",
    '<img src="{p}"/>',
    '<div><img src="{p}"/></div>',
    '<video src="{p}" poster="{p}"></video>',
    '```{{=html}}\n<img src="{p}"/>\n```',
    "Note.[^1]\n\n[^1]: ![x]({p})",
    "| a |\n|---|\n| ![x]({p}) |",
])
def test_txt_cannot_embed_a_server_file(tmp_path, canary, body):
    src = tmp_path / "m.txt"
    src.write_text("# One\n\nReal prose stays.\n\n" + body.format(p=canary) + "\n", encoding="utf-8")
    files = build(tmp_path, src)
    assert not [n for n, v in files.items() if CANARY in v]
    assert "Real prose stays." in text_of(files)


@pytest.mark.parametrize("key", ["cover-image", "epub-cover-image", "css", "stylesheet", "title", "abstract"])
def test_yaml_block_in_the_manuscript_cannot_embed_a_server_file(tmp_path, canary, key):
    src = tmp_path / "m.txt"
    value = f"'![x]({canary})'" if key in ("title", "abstract") else f"'{canary}'"
    src.write_text(f"---\n{key}: {value}\n---\n\n# One\n\nProse.\n", encoding="utf-8")
    assert not [n for n, v in build(tmp_path, src).items() if CANARY in v]


@pytest.mark.parametrize("field", ["title", "author"])
def test_title_and_author_are_text_not_markdown(tmp_path, canary, field):
    src = tmp_path / "m.txt"
    src.write_text("# One\n\nProse.\n", encoding="utf-8")
    files = build(tmp_path, src, **{field: f"![x]({canary})"})
    assert not [n for n, v in files.items() if CANARY in v]


@pytest.mark.parametrize("title", ['Ends with a slash \\', 'He said "go"', "Line\nbreak: yes", "50% & <rising>"])
def test_any_title_builds_a_book(tmp_path, title):
    src = tmp_path / "m.txt"
    src.write_text("# One\n\nProse.\n", encoding="utf-8")
    assert "<dc:title" in text_of(build(tmp_path, src, title=title))


def _docx(tmp_path):
    docx = pytest.importorskip("docx")
    (tmp_path / "pic.png").write_bytes(PNG)
    d = docx.Document()
    d.add_heading("One", 1)
    d.add_paragraph("Docx prose.")
    d.add_picture(str(tmp_path / "pic.png"))
    p = tmp_path / "m.docx"
    d.save(p)
    return p


def test_docx_keeps_its_own_pictures(tmp_path):
    files = build(tmp_path, _docx(tmp_path))
    assert PNG in files.values()
    assert "Docx prose." in text_of(files)


def test_docx_linked_picture_cannot_embed_a_server_file(tmp_path, canary):
    src = _docx(tmp_path)
    bad = tmp_path / "bad.docx"
    with zipfile.ZipFile(src) as zi, zipfile.ZipFile(bad, "w") as zo:
        for n in zi.namelist():
            data = zi.read(n)
            if n == "word/_rels/document.xml.rels":
                s = data.decode()
                s, hits = re.subn(r'Target="media/[^"]+"', f'Target="{canary}" TargetMode="External"', s)
                assert hits == 1
                data = s.encode()
            zo.writestr(n, data)
    assert not [n for n, v in build(tmp_path, bad).items() if CANARY in v]


def test_simple_inline_tags_still_format(tmp_path):
    src = tmp_path / "m.txt"
    src.write_text("# One\n\nShe <i>ran</i>.<br/>Then *stopped*.\n", encoding="utf-8")
    body = text_of(build(tmp_path, src))
    assert "<em>ran</em>" in body and "<em>stopped</em>" in body
