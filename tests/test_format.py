"""Format service tests: themes, cover, conversion, validation."""
from __future__ import annotations

import pytest

from app.services.format.themes import THEMES, Theme, get_theme


def test_every_theme_is_registered():
    assert set(THEMES) == set(Theme) and len(THEMES) == 8


def test_the_page_knows_every_theme_and_shows_its_cover_colours():
    """An unknown theme quietly previews as Classic, so a forgotten one would look fine and be wrong."""
    import re
    from pathlib import Path

    from app.services.format.cover import _LOOKS

    web = Path(__file__).resolve().parents[1] / "web" / "src"
    page = (web / "pages" / "FormatPage.tsx").read_text(encoding="utf-8")
    css = (web / "styles" / "index.css").read_text(encoding="utf-8")
    ids = {t.value for t in Theme}
    assert set(re.findall(r"face: '(\w+)'", page)) == ids
    assert dict(re.findall(r"\{ id: '(\w+)', name: [\"'](.+?)[\"'],", page)) == {t.value: s.display_name for t, s in THEMES.items()}
    shown = {i: (b, k) for i, b, k in re.findall(r"(\w+): \{ bg: '(#\w+)', ink: '(#\w+)' \}", page)}
    assert shown == {t.value: tuple("#%02x%02x%02x" % c for c in (look.bg, look.ink)) for t, look in _LOOKS.items()}
    assert all(f".qs-face-{i} " in css for i in ids)


@pytest.mark.parametrize("theme", list(Theme))
def test_every_theme_makes_a_whole_book(client, tmp_path, theme):
    """Through the same address the page uses: the theme's own look, its fonts inside, every word kept."""
    import io
    import re
    import zipfile

    text = "Chapter One\n\nThe harbour was quiet -- too quiet.\n\nShe waited.\n"
    got = client.post("/api/format", data={"title": "The Long Road", "author": "Jane Writer", "theme": theme.value},
                      files={"file": ("book.txt", text.encode(), "text/plain")})
    assert got.status_code == 200, got.text
    with zipfile.ZipFile(io.BytesIO(got.content)) as book:
        names = book.namelist()
        css = "".join(book.read(n).decode() for n in names if n.endswith(".css"))
        words = " ".join(re.sub(r"<[^>]+>", " ", book.read(n).decode()) for n in names if re.search(r"/ch\d+\.xhtml$", n))
        own = get_theme(theme).css_path.read_text(encoding="utf-8")
        body = re.search(r"^body \{[^}]+\}", own, re.M).group(0)
        assert re.sub(r"\s+", " ", body) in re.sub(r"\s+", " ", css)
        for font in get_theme(theme).font_paths:
            assert any(n.endswith("fonts/" + font.name) for n in names) and f"fonts/{font.name}" in css
    assert "Chapter One" in words and "The harbour was quiet -- too quiet." in words and "She waited." in words


@pytest.mark.parametrize("theme", list(Theme))
def test_every_cover_can_be_read(theme):
    from app.services.format.cover import _LOOKS

    def light(c):
        r, g, b = ((v / 255 / 12.92) if v / 255 <= 0.04045 else ((v / 255 + 0.055) / 1.055) ** 2.4 for v in c)
        return 0.2126 * r + 0.7152 * g + 0.0722 * b

    a, b = sorted((light(_LOOKS[theme].bg), light(_LOOKS[theme].ink)))
    assert (b + 0.05) / (a + 0.05) >= 7


def test_each_theme_has_display_name_css_and_existing_font():
    for theme in Theme:
        spec = get_theme(theme)
        assert spec.display_name
        assert spec.description
        assert spec.css_path.is_file(), f"missing css for {theme}"
        assert spec.font_paths, f"no fonts for {theme}"
        for font in spec.font_paths:
            assert font.is_file(), f"missing font {font} for {theme}"


def test_get_theme_rejects_unknown():
    import pytest
    with pytest.raises(KeyError):
        get_theme("nonsense")  # type: ignore[arg-type]


def test_generate_cover_returns_png_bytes():
    from app.services.format.cover import generate_cover
    from app.services.format.models import Theme

    data = generate_cover("The Long Road Home", "Jane Writer", Theme.classic)
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    assert len(data) > 1000


def test_generate_cover_handles_long_title():
    from app.services.format.cover import generate_cover
    from app.services.format.models import Theme

    data = generate_cover("A " * 60 + "Very Long Title", "Author Name", Theme.modern)
    assert data[:8] == b"\x89PNG\r\n\x1a\n"


def _open_cover(data: bytes):
    import io

    from PIL import Image

    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    return Image.open(io.BytesIO(data))


# Classic theme palette (documented in cover.py) and the frontend accent set.
_CLASSIC_BG = (244, 240, 232)
_OXBLOOD = "#7e2b23"
_OXBLOOD_RGB = (126, 43, 35)


def test_generate_cover_accepts_all_styles():
    from app.services.format.cover import generate_cover
    from app.services.format.models import Theme

    for style in ("quiet", "frame", "wash", "band"):
        data = generate_cover(
            "The Long Road Home", "Jane Writer", Theme.classic,
            style=style, accent=_OXBLOOD,
        )
        assert data[:8] == b"\x89PNG\r\n\x1a\n", f"style {style} did not return PNG"


def test_band_cover_paints_accent_band():
    from app.services.format.cover import generate_cover
    from app.services.format.models import Theme

    img = _open_cover(generate_cover(
        "The Long Road Home", "Jane Writer", Theme.classic,
        style="band", accent=_OXBLOOD,
    ))
    w, h = img.size
    # Band spans 28%-54% of the height, full width: 40% down is inside it.
    assert img.getpixel((5, int(h * 0.40))) == _OXBLOOD_RGB
    # Above the band is still the plain background field.
    assert img.getpixel((5, int(h * 0.10))) == _CLASSIC_BG


def test_frame_cover_draws_accent_border():
    from app.services.format.cover import generate_cover
    from app.services.format.models import Theme

    img = _open_cover(generate_cover(
        "The Long Road Home", "Jane Writer", Theme.classic,
        style="frame", accent=_OXBLOOD,
    ))
    w, h = img.size
    # The accent border sits inset near the edge: scan the left strip mid-page.
    strip = [img.getpixel((x, h // 2)) for x in range(0, 120)]
    assert _OXBLOOD_RGB in strip
    # Corner (outside the inset border) is untouched background.
    assert img.getpixel((2, 2)) == _CLASSIC_BG


def test_wash_cover_gradient_top_and_clean_lower_half():
    from app.services.format.cover import generate_cover
    from app.services.format.models import Theme

    img = _open_cover(generate_cover(
        "The Long Road Home", "Jane Writer", Theme.classic,
        style="wash", accent=_OXBLOOD,
    ))
    w, h = img.size
    expected_top = tuple(
        round(0.34 * a + 0.66 * b) for a, b in zip(_OXBLOOD_RGB, _CLASSIC_BG)
    )
    assert img.getpixel((10, 0)) == expected_top
    # Gradient is done by ~60% height; below that it's plain background.
    assert img.getpixel((10, int(h * 0.75))) == _CLASSIC_BG


def test_unknown_style_and_bad_accent_fall_back_to_quiet():
    from app.services.format.cover import generate_cover
    from app.services.format.models import Theme

    img = _open_cover(generate_cover(
        "The Long Road Home", "Jane Writer", Theme.classic,
        style="banana", accent="not-a-color",
    ))
    w, h = img.size
    # No band, no wash: left edge mid-page is the plain background field.
    assert img.getpixel((5, int(h * 0.40))) == _CLASSIC_BG
    assert img.getpixel((10, 0)) == _CLASSIC_BG


def test_convert_docx_produces_valid_epub(sample_docx, tmp_path):
    from app.services.format.converter import convert_to_epub
    from app.services.format.models import Theme

    out = tmp_path / "book.epub"
    convert_to_epub(
        source=sample_docx, out_path=out,
        title="My Stories", author="Jane Writer", theme=Theme.cozy,
    )
    assert out.is_file()

    import zipfile
    with zipfile.ZipFile(out) as zf:
        names = zf.namelist()
        assert "mimetype" in names
        assert zf.read("mimetype") == b"application/epub+zip"
        assert any(n.endswith("container.xml") for n in names)
        # the embedded theme font is present
        assert any("Newsreader" in n for n in names)
        # at least one chapter/content document exists
        assert any(n.endswith(".xhtml") or n.endswith(".html") for n in names)


def test_convert_txt_with_generated_cover(tmp_path):
    from app.services.format.converter import convert_to_epub
    from app.services.format.models import Theme

    src = tmp_path / "story.txt"
    src.write_text("First paragraph.\n\nSecond paragraph.\n", encoding="utf-8")
    out = tmp_path / "txt.epub"
    convert_to_epub(source=src, out_path=out, title="Plain", author="Anon", theme=Theme.modern)

    import zipfile
    with zipfile.ZipFile(out) as zf:
        names = zf.namelist()
        # pandoc embeds the cover image as a media file and creates a cover
        # page entry; the image itself is named fileN.png (e.g. file0.png)
        # and there is always a cover.xhtml wrapper page
        assert any(n.lower().endswith(".png") for n in names), f"no PNG found in: {names}"
        assert any("cover" in n.lower() for n in names), f"no cover entry found in: {names}"


def test_drop_cap_is_scoped_to_chapter_openings():
    """The classic drop cap must decorate the first paragraph AFTER a chapter
    heading — p:first-of-type hangs it on whatever paragraph happens to come
    first in the file (it landed on 'Copyright…' when front matter leaked in)."""
    from app.services.format.themes import THEMES, Theme

    css = THEMES[Theme.classic].css_path.read_text(encoding="utf-8")
    assert "h1 + p::first-letter" in css
    assert "p:first-of-type::first-letter" not in css


def test_copyright_lives_on_title_page_not_in_chapter_one(sample_docx, tmp_path):
    """The rights line belongs to pandoc's title page (from metadata). The old
    --include-before-body hack glued a copyright block into ch001.xhtml, which
    made Chapter One start mid-page, duplicated the copyright, and hung the
    drop cap on the word 'Copyright'."""
    import zipfile

    from app.services.format.converter import convert_to_epub
    from app.services.format.models import Theme

    out = tmp_path / "book.epub"
    convert_to_epub(
        source=sample_docx, out_path=out,
        title="My Stories", author="Jane Writer", theme=Theme.classic,
    )
    with zipfile.ZipFile(out) as zf:
        chapters = sorted(n for n in zf.namelist() if "/ch" in n and n.endswith(".xhtml"))
        assert chapters, "no chapter files in EPUB"
        first_chapter = zf.read(chapters[0]).decode("utf-8")
        title_page = zf.read(next(n for n in zf.namelist() if "title_page" in n)).decode("utf-8")
    assert "Copyright" not in first_chapter
    assert "Copyright © 2026 Jane Writer" in title_page or "Copyright ©" in title_page


def test_convert_rejects_unknown_extension(tmp_path):
    from app.services.format.converter import convert_to_epub, UnsupportedFormat
    from app.services.format.models import Theme

    src = tmp_path / "thing.pdf"
    src.write_bytes(b"%PDF-1.4")
    import pytest
    with pytest.raises(UnsupportedFormat):
        convert_to_epub(source=src, out_path=tmp_path / "x.epub",
                        title="X", author="Y", theme=Theme.classic)


def test_validate_epub_rejects_non_epub(tmp_path):
    from app.services.format.converter import validate_epub, EpubValidationError

    bad = tmp_path / "bad.epub"
    bad.write_bytes(b"not a zip")
    import pytest
    with pytest.raises(EpubValidationError):
        validate_epub(bad)


def test_format_endpoint_returns_epub(client, sample_docx):
    with open(sample_docx, "rb") as fh:
        response = client.post(
            "/api/format",
            data={"title": "My Stories", "author": "Jane Writer", "theme": "cozy"},
            files={"file": ("manuscript.docx", fh, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        )
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/epub+zip"
    assert response.content[:2] == b"PK"  # zip magic


def test_format_endpoint_accepts_cover_style_fields(client, sample_docx):
    with open(sample_docx, "rb") as fh:
        response = client.post(
            "/api/format",
            data={
                "title": "My Stories", "author": "Jane Writer", "theme": "classic",
                "cover_style": "band", "cover_accent": "#2e4257",
            },
            files={"file": ("manuscript.docx", fh, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        )
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/epub+zip"

    # The generated cover inside the EPUB must actually carry the chosen look:
    # harbor #2e4257 band across 28%-54% height.
    import io
    import zipfile

    from PIL import Image

    with zipfile.ZipFile(io.BytesIO(response.content)) as zf:
        pngs = [n for n in zf.namelist() if n.lower().endswith(".png")]
        assert pngs, "no cover PNG found in EPUB"
        img = Image.open(io.BytesIO(zf.read(pngs[0])))
    w, h = img.size
    assert img.getpixel((5, int(h * 0.40))) == (46, 66, 87)


def test_format_endpoint_never_fails_on_bad_cover_options(client, sample_docx):
    """Unknown/garbage cover options must fall back, never break the format."""
    with open(sample_docx, "rb") as fh:
        response = client.post(
            "/api/format",
            data={
                "title": "My Stories", "author": "Jane Writer", "theme": "classic",
                "cover_style": "banana", "cover_accent": "zzz",
            },
            files={"file": ("manuscript.docx", fh, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        )
    assert response.status_code == 200


def test_format_endpoint_rejects_unsupported(client, tmp_path):
    bad = tmp_path / "x.pdf"
    bad.write_bytes(b"%PDF-1.4")
    with open(bad, "rb") as fh:
        response = client.post(
            "/api/format",
            data={"title": "X", "author": "Y", "theme": "classic"},
            files={"file": ("x.pdf", fh, "application/pdf")},
        )
    assert response.status_code == 415
    assert response.json()["error"] == "unsupported_format"


# ---------------------------------------------------------------------------
# Chapter normalizer tests (new)
# ---------------------------------------------------------------------------

def test_normalise_chapter_one_variants():
    from app.services.format.converter import _normalise_chapters

    cases = [
        "Chapter One",
        "CHAPTER 1",
        "chapter i",
        "Ch. 3",
        "Chapter Seven: The Return",
        "Part II",
        "PART TWO",
        "Prologue",
        "Epilogue",
        "Introduction",
    ]
    for case in cases:
        result = _normalise_chapters(case + "\n\nSome prose.")
        h1s = [l for l in result.splitlines() if l.startswith("# ")]
        assert h1s, f"Expected H1 heading for: {repr(case)}"


def test_normalise_promotes_h2_to_h1():
    from app.services.format.converter import _normalise_chapters

    text = "## Chapter Eight\n\nSome prose here."
    result = _normalise_chapters(text)
    assert "# Chapter Eight" in result
    assert "## Chapter Eight" not in result


def test_normalise_preserves_existing_h1():
    from app.services.format.converter import _normalise_chapters

    text = "# Chapter One\n\nSome prose."
    result = _normalise_chapters(text)
    h1s = [l for l in result.splitlines() if l.startswith("# ")]
    assert len(h1s) == 1
    assert h1s[0] == "# Chapter One"


def test_normalise_does_not_promote_prose():
    from app.services.format.converter import _normalise_chapters

    prose = "The quick brown fox jumps over the lazy dog."
    result = _normalise_chapters(prose)
    assert not any(l.startswith("# ") for l in result.splitlines())


def test_normalise_collapses_blank_lines():
    from app.services.format.converter import _normalise_chapters

    text = "Chapter One\n\n\n\n\nSome prose."
    result = _normalise_chapters(text)
    # No consecutive blank lines in output
    lines = result.splitlines()
    for i in range(len(lines) - 1):
        assert not (lines[i] == "" and lines[i + 1] == ""), "Consecutive blank lines found"


def test_normalise_four_chapters_produces_four_h1s():
    from app.services.format.converter import _normalise_chapters

    text = (
        "CHAPTER ONE\n\nFirst chapter prose.\n\n"
        "Chapter Two: The Return\n\nSecond chapter prose.\n\n"
        "## Chapter Three\n\nThird chapter prose.\n\n"
        "Prologue\n\nPrologue prose."
    )
    result = _normalise_chapters(text)
    h1s = [l for l in result.splitlines() if l.startswith("# ")]
    assert len(h1s) == 4


def test_format_endpoint_empty_author_does_not_error(client, sample_docx):
    """An empty author field must not produce [object Object] or a 500 —
    the backend should accept it and fall back to a placeholder."""
    with open(sample_docx, "rb") as fh:
        response = client.post(
            "/api/format",
            data={"title": "My Stories", "author": "", "theme": "classic"},
            files={"file": ("manuscript.docx", fh, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        )
    # Should succeed — the frontend now sends 'Unknown Author' as fallback,
    # but even an empty string should not crash the backend.
    assert response.status_code == 200
    assert response.content[:2] == b"PK"


def _book_text(client, text, **form):
    import io
    import re
    import zipfile

    got = client.post("/api/format", data={"title": "T", "author": "A", "theme": "classic", **form},
                      files={"file": ("book.txt", text.encode(), "text/plain")})
    assert got.status_code == 200, got.text
    with zipfile.ZipFile(io.BytesIO(got.content)) as book:
        pages = {n: re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", book.read(n).decode())) for n in book.namelist() if n.endswith(".xhtml")}
    return pages


TYPED = 'Chapter One\n\n"Wait," she said -- don\'t go... It was \'89, and *"late"* too.\n'


def test_punctuation_stays_exactly_as_typed_unless_asked(client):
    import html

    words = html.unescape(" ".join(_book_text(client, TYPED).values()))
    assert '"Wait," she said -- don\'t go... It was \'89, and "late" too.' in words


def test_auto_typography_curls_dashes_and_dots_when_asked(client):
    import html

    words = html.unescape(" ".join(_book_text(client, TYPED, auto_typography="true").values()))
    assert "\u201cWait,\u201d she said \u2014 don\u2019t go\u2026 It was \u201989, and \u201clate\u201d too." in words


def test_subtitle_reaches_the_title_page(client):
    pages = _book_text(client, TYPED, subtitle="A Novel of the Sea")
    assert any("A Novel of the Sea" in t for n, t in pages.items() if "title" in n)
