"""Generate a simple, elegant typographic cover PNG when the writer supplies
none. Uses the theme's font on a themed background. No external services.

Four looks (CoverStyle), all built from the theme palette (bg = page,
ink = text) plus an optional accent hex the writer picks in the UI:

- quiet: bg field, short accent rule above the title, title in ink in the
  upper third, author small at the bottom.
- frame: bg field, double rectangular border inset from the edge (outer in
  accent, inner thinner at 40% opacity), title centered.
- wash:  vertical gradient from mix(accent 34%, bg) at the top to bg by ~60%
  height; otherwise like quiet.
- band:  full-width accent band from 28%-54% of the height, title centered
  inside the band in bg color, no rule, author at the bottom in ink.

Unknown/missing style or accent fall back to quiet + ink - a cover option
must never fail the format call.
"""
from __future__ import annotations

import io
import re
from dataclasses import dataclass

from PIL import Image, ImageDraw, ImageFont, ImageOps

from app.services.format.models import CoverStyle, Theme
from app.services.format.themes import get_theme

_W, _H = 1600, 2400


@dataclass(frozen=True)
class _Look:
    """How a theme's own cover is set. The face comes from the theme's font files."""

    bg: tuple[int, int, int]
    ink: tuple[int, int, int]
    size: int = 150
    upper: bool = False
    left: bool = False
    tracking: float = 0.0  # of the letter size
    italic: bool = False


_LOOKS: dict[Theme, _Look] = {
    Theme.classic: _Look((244, 240, 232), (40, 34, 28)),
    Theme.cozy: _Look((247, 241, 238), (60, 46, 46)),
    Theme.modern: _Look((250, 250, 250), (24, 24, 28), upper=True, left=True, tracking=0.10),
    Theme.children: _Look((255, 248, 230), (44, 62, 80), size=170),
    Theme.romantic: _Look((246, 231, 228), (94, 32, 44), size=175, italic=True),
    Theme.suspense: _Look((22, 24, 30), (232, 226, 214), size=140, upper=True, left=True, tracking=0.14),
    Theme.poetic: _Look((236, 240, 236), (42, 58, 54), size=140, left=True, italic=True),
    Theme.epic: _Look((27, 42, 56), (226, 200, 142), size=160, upper=True, tracking=0.08),
}

_HEX_RE = re.compile(r"^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")


class BadCover(ValueError):
    """The file sent as a cover is not a usable picture."""


def _mix(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    """Blend two RGB colors: t=1 -> c1, t=0 -> c2."""
    return tuple(round(a * t + b * (1 - t)) for a, b in zip(c1, c2))


def _parse_style(value: object) -> CoverStyle:
    try:
        return CoverStyle(value) if value else CoverStyle.quiet
    except ValueError:
        return CoverStyle.quiet


def _parse_accent(value: str | None, fallback: tuple[int, int, int]) -> tuple[int, int, int]:
    if not value:
        return fallback
    m = _HEX_RE.match(value.strip())
    if not m:
        return fallback
    hexval = m.group(1)
    if len(hexval) == 3:
        hexval = "".join(ch * 2 for ch in hexval)
    return tuple(int(hexval[i : i + 2], 16) for i in (0, 2, 4))


def _line_width(draw, line, font, tracking):
    extra = tracking * max(0, len(line) - 1)
    return draw.textlength(line, font=font) + extra


def _wrap(draw, text, font, max_width, tracking=0.0):
    words, lines, line = text.split(), [], ""
    for word in words:
        trial = f"{line} {word}".strip()
        if _line_width(draw, trial, font, tracking) <= max_width:
            line = trial
        else:
            if line:
                lines.append(line)
            line = word
    if line:
        lines.append(line)
    return lines


def _draw_line(draw, x, y, line, font, fill, tracking):
    if tracking <= 0:
        draw.text((x, y), line, fill=fill, font=font)
        return
    cx = x
    for ch in line:
        draw.text((cx, y), ch, fill=fill, font=font)
        cx += draw.textlength(ch, font=font) + tracking


def generate_cover(
    title: str,
    author: str,
    theme: Theme,
    style: object = CoverStyle.quiet,
    accent: str | None = None,
    photo: Image.Image | None = None,
) -> bytes:
    spec = get_theme(theme)
    face = _LOOKS[theme]
    bg, ink = face.bg, face.ink
    if photo is not None:
        bg, ink = (18, 16, 14), (250, 246, 238)
    look = _parse_style(style)
    accent_rgb = _parse_accent(accent, ink)

    img = photo if photo is not None else Image.new("RGB", (_W, _H), bg)
    draw = ImageDraw.Draw(img)

    band_top, band_bottom = int(_H * 0.28), int(_H * 0.54)

    if look is CoverStyle.wash:
        stop = int(_H * 0.60)
        for y in range(stop):
            draw.line([(0, y), (_W, y)], fill=_mix(accent_rgb, bg, 0.34 * (1 - y / stop)))
    elif look is CoverStyle.band:
        draw.rectangle([0, band_top, _W - 1, band_bottom], fill=accent_rgb)
    elif look is CoverStyle.frame:
        outer = int(_W * 0.015)
        draw.rectangle([outer, outer, _W - 1 - outer, _H - 1 - outer], outline=accent_rgb, width=8)
        inner = outer * 2 + 8
        draw.rectangle(
            [inner, inner, _W - 1 - inner, _H - 1 - inner],
            outline=_mix(accent_rgb, bg, 0.4), width=3,
        )

    font_file = str(spec.font_paths[0])
    title_file = str(spec.font_paths[1]) if face.italic else font_file
    display_title = title.upper() if face.upper else title

    margin = 180
    max_text_width = _W - 2 * margin
    # Inside the band the title must fit the band or it becomes invisible
    # (bg-on-bg outside the accent area).
    max_block_h = (band_bottom - band_top) - 100 if look is CoverStyle.band else None

    size = face.size
    while True:
        title_font = ImageFont.truetype(title_file, size)
        tracking = size * face.tracking
        lines = _wrap(draw, display_title, title_font, max_text_width, tracking)
        line_h = int(size * 1.2)
        block_h = line_h * len(lines)
        fits = len(lines) <= 5 and (max_block_h is None or block_h <= max_block_h)
        if fits or size <= 60:
            break
        size -= 10

    if look is CoverStyle.band:
        y = band_top + ((band_bottom - band_top) - block_h) // 2
        title_fill = bg
    elif look is CoverStyle.frame:
        y = (_H - block_h) // 2
        title_fill = ink
    else:  # quiet, wash: upper third
        y = int(_H * 0.18)
        title_fill = ink

    # Short accent rule above the title (quiet and wash only).
    if look in (CoverStyle.quiet, CoverStyle.wash):
        rule_w = 260
        rule_x = margin if face.left else (_W - rule_w) // 2
        draw.line([(rule_x, y - 90), (rule_x + rule_w, y - 90)], fill=accent_rgb, width=6)

    for line in lines:
        w = _line_width(draw, line, title_font, tracking)
        x = margin if face.left else (_W - w) / 2
        _draw_line(draw, x, y, line, title_font, title_fill, tracking)
        y += line_h

    # Author, small at the bottom, always in ink.
    author_font = ImageFont.truetype(font_file, 70)
    author_text = author.upper()
    aw = draw.textlength(author_text, font=author_font)
    ax = margin if face.left else (_W - aw) / 2
    draw.text((ax, _H - 220), author_text, fill=ink, font=author_font)

    buffer = io.BytesIO()
    if photo is not None:
        img.save(buffer, format="JPEG", quality=88)
    else:
        img.save(buffer, format="PNG")
    return buffer.getvalue()


MAX_PIXELS = 50_000_000


def _open(data: bytes) -> Image.Image:
    try:
        img = Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP"))
        if img.width * img.height > MAX_PIXELS:  # known from the header, before unpacking
            raise BadCover("That cover picture is too large. Try one under 50 megapixels.")
        img.load()
    except BadCover:
        raise
    except Exception as exc:  # Pillow raises many kinds, a decompression bomb among them
        raise BadCover("That cover isn't a picture I can use. Try a JPEG or PNG.") from exc
    if min(img.size) < 50:
        raise BadCover("That cover picture is too small to use.")
    return img


def own_cover(data: bytes) -> tuple[bytes, str]:
    """The writer's own cover as (bytes, ending). JPEG and PNG go in untouched; the rest become PNG."""
    img = _open(data)
    if img.format in ("JPEG", "PNG") and img.getexif().get(0x0112, 1) == 1:
        return data, "jpg" if img.format == "JPEG" else "png"
    buffer = io.BytesIO()
    ImageOps.exif_transpose(img).convert("RGB").save(buffer, format="PNG")
    return buffer.getvalue(), "png"


def photo_cover(data: bytes, title: str, author: str, theme: Theme) -> bytes:
    """A suggested photo with the title and author set on it, darkened where the words go."""
    img = ImageOps.fit(ImageOps.exif_transpose(_open(data)).convert("RGB"), (_W, _H))
    shade = Image.new("L", (1, _H))
    for y in range(_H):
        top, foot = max(0.0, 1 - y / (_H * 0.62)), max(0.0, (y / _H - 0.72) / 0.28)
        shade.putpixel((0, y), int(255 * min(0.72, 0.95 * top + 0.8 * foot)))
    img.paste((14, 12, 10), (0, 0), shade.resize((_W, _H)))
    return generate_cover(title, author, theme, photo=img)
