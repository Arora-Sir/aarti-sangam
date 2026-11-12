"""Render the app icons (SVG source plus 192 and 512 PNG) into apps/web/public.

Usage: uv run --with pillow python tools/make_icons.py
Uses the Nirmala UI font that ships with Windows for the Devanagari Om sign.
"""
import pathlib

from PIL import Image, ImageDraw, ImageFont

OUT = pathlib.Path(__file__).resolve().parent.parent / "apps" / "web" / "public"
OUT.mkdir(parents=True, exist_ok=True)
BG, FG = (178, 79, 14), (255, 246, 228)

(OUT / "icon.svg").write_text(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#b24f0e"/>'
    '<text x="256" y="372" font-size="300" text-anchor="middle" fill="#fff6e4" font-family="Nirmala UI, Noto Sans Devanagari, sans-serif" font-weight="700">ॐ</text></svg>',
    encoding="utf-8",
)

font_path = "C:/Windows/Fonts/Nirmala.ttc"
for size in (192, 512):
    scale = 4  # supersample for clean edges
    s = size * scale
    img = Image.new("RGB", (s, s), BG)
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype(font_path, int(s * 0.62))
    d.text((s / 2, s * 0.5), "ॐ", font=font, fill=FG, anchor="mm")
    img.resize((size, size), Image.LANCZOS).save(OUT / f"icon-{size}.png")
    print("wrote", OUT / f"icon-{size}.png")
