"""Paints the quiet scenes behind the writing boxes. They are ours: no photos, no licences, no strangers' faces.

    python tools/paint_scenes.py            writes web/public/assets/scenes/*.webp

The same numbers give the same pictures every time. They sit faintly behind text, so they are soft on purpose."""
from __future__ import annotations

import math
import random
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont, ImageOps

OUT = Path(__file__).resolve().parents[1] / "web" / "public" / "assets" / "scenes"
W, H = 1600, 1000


def sky(*stops: tuple[float, tuple[int, int, int]]) -> Image.Image:
    column = Image.new("RGB", (1, H))
    for y in range(H):
        t = y / (H - 1)
        k = max(i for i in range(len(stops) - 1) if stops[i][0] <= t)
        (t0, c0), (t1, c1) = stops[k], stops[k + 1]
        f = (t - t0) / (t1 - t0)
        column.putpixel((0, y), tuple(round(m + (n - m) * f) for m, n in zip(c0, c1)))
    return column.resize((W, H))


def glow(img: Image.Image, x: float, y: float, r: float, colour: tuple[int, int, int], power: float = 1.0) -> Image.Image:
    side = int(r * 6)
    # Pillow's own gradient runs 0 at the middle to 255 at the edge; this bends it into a soft falloff.
    fall = Image.radial_gradient("L").point([int(255 * math.exp(-((v / 255 * 3) ** 2) / 2) * (1 - v / 255)) for v in range(256)])
    fall = fall.resize((side, side), Image.BICUBIC)
    light = Image.new("RGB", (W, H))
    light.paste(Image.merge("RGB", [fall.point([int(v / 255 * c * power) for v in range(256)]) for c in colour]), (int(x - side / 2), int(y - side / 2)))
    return ImageChops.add(img, light)


def ridge(rnd: random.Random, base: float, rough: float) -> list[tuple[int, int]]:
    waves = [(rnd.uniform(.5, 1) * rough / k, rnd.uniform(.7, 1.3) * k, rnd.uniform(0, 7)) for k in range(1, 9)]
    top = [(x, int(base + sum(a * math.sin(f * x / W * 6.28 + p) for a, f, p in waves))) for x in range(0, W + 1, 4)]
    return [(0, H), *top, (W, H)]


def hills(img: Image.Image, rnd: random.Random, far, near, n: int = 5, start: float = .5, blur: float = 5) -> Image.Image:
    for i in range(n):
        t = i / (n - 1)
        mask = Image.new("L", (W, H), 0)
        ImageDraw.Draw(mask).polygon(ridge(rnd, H * (start + (1 - start) * t * .85), 30 + 45 * t), fill=255)
        mask = mask.filter(ImageFilter.GaussianBlur(blur * (1 - t) + 1.5))
        img.paste(Image.new("RGB", (W, H), tuple(int(a + (b - a) * t) for a, b in zip(far, near))), (0, 0), mask)
    return img


def lights(img: Image.Image, rnd: random.Random, n: int, colours, size, band, strength: float = .6) -> Image.Image:
    """Lamps far out of focus."""
    layer = Image.new("RGB", (W, H))
    for _ in range(n):
        r, x, y = rnd.uniform(*size), rnd.uniform(0, W), H * rnd.uniform(*band)
        c, k = rnd.choice(colours), rnd.uniform(.25, 1) * strength
        one = Image.new("RGB", (W, H))
        d = ImageDraw.Draw(one)
        d.ellipse([x - r, y - r, x + r, y + r], fill=tuple(int(v * k * .7) for v in c), outline=tuple(int(v * k) for v in c), width=3)
        layer = ImageChops.screen(layer, one)
    return ImageChops.screen(img, layer.filter(ImageFilter.GaussianBlur(3)))


def dawn(rnd):
    img = sky((0, (44, 52, 74)), (.35, (120, 96, 96)), (.6, (222, 160, 104)), (1, (120, 84, 60)))
    return hills(glow(img, W * .7, H * .52, 190, (120, 90, 40)), rnd, (150, 112, 92), (26, 24, 26), 6, .52)


def mist(rnd):
    img = sky((0, (98, 104, 108)), (.6, (150, 148, 142)), (1, (90, 92, 92)))
    img = hills(img, rnd, (138, 140, 138), (48, 54, 56), 6, .4, 16)
    return glow(img, W * .3, H * .62, 300, (40, 40, 38))


def rain(rnd):
    img = sky((0, (28, 38, 50)), (.6, (52, 68, 84)), (1, (24, 30, 38)))
    img = lights(img, rnd, 26, [(210, 160, 96), (120, 150, 180), (180, 196, 210)], (22, 64), (.35, .85), .5)
    img = img.filter(ImageFilter.GaussianBlur(7))
    drops = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(drops)
    for _ in range(650):
        x, y, r = rnd.uniform(0, W), rnd.uniform(0, H), rnd.uniform(1, 4.5)
        d.ellipse([x - r, y - r * 1.2, x + r, y + r * 1.2], fill=rnd.randint(60, 170))
    for _ in range(46):
        x, y, n = rnd.uniform(0, W), rnd.uniform(-100, H * .8), rnd.uniform(60, 420)
        d.line([(x, y), (x + rnd.uniform(-5, 5), y + n)], fill=rnd.randint(40, 100), width=rnd.choice((2, 3)))
    img.paste(Image.new("RGB", (W, H), (176, 196, 212)), (0, 0), drops.filter(ImageFilter.GaussianBlur(1.1)))
    return img


def warm(rnd):
    img = glow(sky((0, (46, 28, 18)), (1, (88, 52, 26))), W * .72, H * .4, 420, (110, 70, 26))
    return lights(img, rnd, 46, [(255, 190, 96), (240, 150, 70), (255, 220, 160)], (18, 84), (.05, .95), .55)


def storm(rnd):
    img = sky((0, (30, 28, 32)), (.45, (92, 72, 68)), (.56, (128, 86, 70)), (.58, (34, 38, 44)), (1, (12, 15, 20)))
    noise = Image.new("L", (40, 14))
    noise.putdata([rnd.randint(0, 255) for _ in range(40 * 14)])
    noise = noise.resize((W, H), Image.BICUBIC).filter(ImageFilter.GaussianBlur(22))
    cloud = ImageChops.multiply(img, Image.merge("RGB", [noise.point(lambda v: min(255, 70 + v))] * 3))
    img.paste(cloud.crop((0, 0, W, int(H * .57))), (0, 0))
    d = ImageDraw.Draw(img, "RGBA")
    for i in range(260):
        y = H * (.58 + .42 * (i / 260) ** 1.4)
        x, n = rnd.uniform(-100, W), rnd.uniform(40, 340) * (.4 + i / 260)
        d.line([(x, y), (x + n / 2, y - 3 - i / 50), (x + n, y)], fill=(190, 176, 168, rnd.randint(14, 54)), width=1 + i // 90)
    return img.filter(ImageFilter.GaussianBlur(1.6))


def window(rnd):
    img = sky((0, (16, 22, 40)), (.7, (40, 50, 72)), (1, (18, 20, 28)))
    img = hills(img, rnd, (36, 44, 62), (12, 14, 20), 4, .62)
    x, y = int(W * .68), int(H * .645)
    d = ImageDraw.Draw(img)
    d.polygon([(x - 90, y + 130), (x - 90, y - 20), (x + 10, y - 100), (x + 110, y - 20), (x + 110, y + 130)], fill=(10, 11, 16))
    d.rectangle([x - 18, y + 14, x + 34, y + 72], fill=(255, 196, 104))
    d.line([(x + 8, y + 14), (x + 8, y + 72)], fill=(60, 40, 20), width=4)
    d.line([(x - 18, y + 42), (x + 34, y + 42)], fill=(60, 40, 20), width=4)
    return glow(img.filter(ImageFilter.GaussianBlur(1.4)), x + 8, y + 44, 130, (140, 92, 34))


def stars(rnd):
    """Story Map's: a few stars joined up, as people are on the board."""
    img = glow(sky((0, (14, 18, 34)), (.7, (40, 42, 66)), (1, (70, 54, 58))), W * .4, H * .35, 360, (26, 26, 44))
    d = ImageDraw.Draw(img, "RGBA")
    for _ in range(520):
        x, y, r = rnd.uniform(0, W), H * rnd.random() ** 1.3 * .95, rnd.choice((.8, 1, 1.4, 2))
        d.ellipse([x - r, y - r, x + r, y + r], fill=(230, 226, 214, rnd.randint(70, 220)))
    for ox, oy, pts in ((.56, .1, [(0, .2), (.09, .06), (.19, .14), (.3, .02), (.36, .22), (.22, .32), (.19, .14)]),
                        (.06, .3, [(0, 0), (.1, .09), (.08, .25), (.2, .31), (.3, .2), (.1, .09)])):
        at = [(W * (ox + a), H * (oy + b)) for a, b in pts]
        d.line(at, fill=(226, 190, 130, 120), width=2)
        for x, y in at:
            d.ellipse([x - 6, y - 6, x + 6, y + 6], fill=(255, 226, 170, 255))
    return hills(img.filter(ImageFilter.GaussianBlur(.7)), rnd, (34, 30, 40), (12, 12, 16), 3, .82)


def books(rnd):
    """Format's: four old hardbacks stacked on a table, lamps out of focus behind. They sit inside the wide strip the box shows.
    The spines use Georgia, so paint this one on Windows or a Mac."""
    img = sky((0, (38, 30, 30)), (.6, (74, 52, 38)), (1, (52, 34, 22)))
    img = lights(img, rnd, 22, [(255, 190, 110), (230, 150, 80), (255, 222, 170)], (26, 78), (.12, .62), .42).filter(ImageFilter.GaussianBlur(9))
    floor = int(H * .715)
    d = ImageDraw.Draw(img, "RGBA")
    d.rectangle([0, floor, W, H], fill=(82, 52, 31))
    for _ in range(320):
        x, y, n = rnd.uniform(-400, W), rnd.uniform(floor + 3, H), rnd.uniform(300, 1300)
        d.line([(x, y), (x + n, y)], fill=(*rnd.choice([(24, 13, 7), (24, 13, 7), (130, 88, 54)]), rnd.randint(8, 34)), width=rnd.choice((1, 2, 3)))
    d.line([(0, floor), (W, floor)], fill=(176, 122, 74, 120), width=3)

    y = floor + 42
    shade = Image.new("L", (W, H))
    ImageDraw.Draw(shade).ellipse([1020, y - 22, 1580, y + 34], fill=215)
    img.paste((12, 7, 4), (0, 0, W, H), shade.filter(ImageFilter.GaussianBlur(16)))
    for title, w, h, c, dx in (("THE LAST FERRY", 470, 86, (150, 56, 44), 0), ("MERROW", 430, 62, (44, 92, 92), 26),
                               ("A House by the Water", 452, 74, (172, 128, 62), -14), ("Tides", 372, 50, (64, 72, 112), 20)):
        x, y = 1300 - w // 2 + dx, y - h
        spine = Image.new("RGB", (w, h))
        s = ImageDraw.Draw(spine)
        for r in range(h):  # round, lit from above
            t = r / h
            k = .42 + .85 * math.sin(math.pi * (t * .86 + .1)) ** .8 * (1 - t * .35)
            s.line([(0, r), (w, r)], fill=tuple(min(255, int(v * k)) for v in c))
        for at in (.07, .1, .9, .93):
            s.rectangle([w * at, 0, w * at + 3, h], fill=tuple(min(255, int(v * 1.5 + 50)) for v in c))
        s.text((w / 2, h / 2), title, font=ImageFont.truetype("georgia.ttf", int(h * .38)), fill=(250, 226, 170), anchor="mm")
        across = Image.linear_gradient("L").rotate(90).resize((w, h)).point([150 + int(v * .41) for v in range(256)])
        shape = Image.new("L", (w, h))
        ImageDraw.Draw(shape).rounded_rectangle([0, 0, w - 1, h - 1], 9, fill=255)
        img.paste(ImageChops.multiply(spine, Image.merge("RGB", [across] * 3)), (x, y), shape)
        ImageDraw.Draw(img, "RGBA").line([(x + 8, y + h), (x + w - 8, y + h)], fill=(6, 4, 3, 190), width=4)
    return glow(img.filter(ImageFilter.GaussianBlur(.7)), W * .86, H * .3, 210, (54, 34, 14))


def desk(rnd):
    """Blurb's: a lamp, a desk and blank pages."""
    img = glow(sky((0, (26, 22, 22)), (.66, (44, 33, 25)), (.67, (78, 50, 29)), (1, (42, 27, 16))), W * .7, H * .5, 330, (150, 100, 42))
    d = ImageDraw.Draw(img)
    x = W * .7
    d.polygon([(x - 130, H * .36), (x - 70, H * .18), (x + 70, H * .18), (x + 130, H * .36)], fill=(226, 166, 88))
    d.rectangle([x - 6, H * .36, x + 6, H * .68], fill=(46, 32, 20))
    d.ellipse([x - 80, H * .66, x + 80, H * .71], fill=(46, 32, 20))
    for i in range(4):
        o = i * 9
        d.polygon([(W * .2 + o, H * .8 - o), (W * .5 + o, H * .77 - o), (W * .56 + o, H * .92 - o), (W * .2 + o, H * .96 - o)],
                  fill=(206 + i * 6, 188 + i * 7, 156 + i * 8), outline=(150, 124, 92))
    d.line([(W * .46, H * .72), (W * .55, H * .9)], fill=(30, 22, 18), width=9)
    return img.filter(ImageFilter.GaussianBlur(3.4))


def screening(rnd):
    """Promote's: a projector's beam over an empty room."""
    img = sky((0, (16, 15, 20)), (1, (26, 20, 20)))
    beam = Image.new("L", (W, H), 0)
    ImageDraw.Draw(beam).polygon([(W * .97, H * .1), (W * .97, H * .13), (W * .06, H * .74), (W * .06, H * .16)], fill=150)
    img.paste(Image.new("RGB", (W, H), (214, 190, 150)), (0, 0), beam.filter(ImageFilter.GaussianBlur(26)).point(lambda v: int(v * .55)))
    d = ImageDraw.Draw(img, "RGBA")
    d.polygon([(W * .04, H * .15), (W * .3, H * .19), (W * .3, H * .62), (W * .04, H * .7)], fill=(232, 214, 180, 190))
    for _ in range(240):
        px = rnd.uniform(.3, .95)
        y = H * (.115 + (.97 - px) * rnd.uniform(.06, .6))
        r = rnd.uniform(.8, 2.6)
        d.ellipse([W * px - r, y - r, W * px + r, y + r], fill=(255, 236, 200, rnd.randint(50, 170)))
    for row in range(4):
        y, s = H * (.74 + row * .075), 54 + row * 16
        for k in range(-1, int(W / s) + 1):
            x = k * s * 1.12 + (row % 2) * s / 2
            d.rounded_rectangle([x, y, x + s, H], 16, fill=(34 - row * 6, 22 - row * 4, 22 - row * 4, 255))
    return ImageOps.mirror(glow(img.filter(ImageFilter.GaussianBlur(2.2)), W * .97, H * .11, 60, (190, 170, 130)))


def day(img: Image.Image) -> Image.Image:
    """The same scene for the light theme: dark paint under a cream veil only looks dirty."""
    lit = ImageOps.autocontrast(img, cutoff=1).point([int(128 + 127 * (v / 255) ** .6) for v in range(256)] * 3)
    return ImageChops.multiply(lit, Image.new("RGB", (W, H), (255, 245, 228)))


SCENES = (dawn, mist, rain, warm, storm, window, stars, books, desk, screening)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for n, paint in enumerate(SCENES):
        night = paint(random.Random(41 + n))
        for img, out in ((night, OUT / f"{paint.__name__}.webp"), (day(night), OUT / f"{paint.__name__}-day.webp")):
            img.save(out, "WEBP", quality=62, method=6)
            print(f"{out.name} {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
