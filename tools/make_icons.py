"""Render the app icons (SVG source plus PNGs) into apps/web/public.

Usage: uv run --with pillow python tools/make_icons.py
Uses the Nirmala UI font that ships with Windows for the Devanagari Om sign.
The glyph is fitted by its measured bounding box. The maskable icon keeps it inside Android's central safe zone
(a circle of 40 percent of the canvas radius around the centre) so no launcher mask can clip it.
"""
import pathlib

from PIL import Image, ImageDraw, ImageFont

OUT = pathlib.Path(__file__).resolve().parent.parent / "apps" / "web" / "public"
OUT.mkdir(parents=True, exist_ok=True)
BG, FG = (178, 79, 14), (255, 246, 228)
FONT = "C:/Windows/Fonts/Nirmala.ttc"


def render(size: int, box_fraction: float, path: pathlib.Path) -> None:
    scale = 4  # supersample for clean edges
    s = size * scale
    img = Image.new("RGB", (s, s), BG)
    d = ImageDraw.Draw(img)
    target = s * box_fraction
    px = 100
    while True:  # grow the font until the glyph box fills the target
        font = ImageFont.truetype(FONT, px)
        l, t, r, b = d.textbbox((0, 0), "ॐ", font=font)
        if max(r - l, b - t) >= target:
            break
        px += 4
    l, t, r, b = d.textbbox((0, 0), "ॐ", font=font)
    d.text(((s - (r - l)) / 2 - l, (s - (b - t)) / 2 - t), "ॐ", font=font, fill=FG)
    img.resize((size, size), Image.LANCZOS).save(path)
    print("wrote", path.name, f"{size}px glyph {box_fraction:.0%}")


render(192, 0.60, OUT / "icon-192.png")
render(512, 0.60, OUT / "icon-512.png")
# The diagonal of a 0.5 square is 0.71 of the canvas, which stays inside the 0.8 diameter safe circle.
render(512, 0.50, OUT / "icon-maskable-512.png")

(OUT / "icon.svg").write_text(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#b24f0e"/>'
    '<text x="256" y="340" font-size="230" text-anchor="middle" fill="#fff6e4" font-family="Nirmala UI, Noto Sans Devanagari, sans-serif" font-weight="700">ॐ</text></svg>',
    encoding="utf-8",
)
