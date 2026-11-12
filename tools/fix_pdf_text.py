"""Repair Devanagari text extracted from the family aarti PDF.

The PDF font stores several glyphs as private variants that extract as stray Latin-extended characters.
Short vowel i is a visual-order glyph placed before its consonant, and reph (r with virama) follows its base.
Usage: python fix_pdf_text.py <extracted.txt> <repaired.txt>
"""
import re
import sys

SIMPLE = {
    "\u0223": "\u0940",  # long ii matra
    "\u0227": "\u0940",  # long ii matra, variant after ka
    "\u0247": "\u0947\u0902",  # e matra with anusvara
    "\u0245": "\u0947\u0902",
    "\u0249": "\u094b\u0902",  # o matra with anusvara
    "\u00ea": "\u0915\u094d\u0937\u094d",  # kssa with halant, as in lakshmi
    "\u00a3": "\u091c\u094d\u091e",  # jna
    "\u0243": "\u0908",  # independent ii
    "\u00a2": "\u0915\u094d\u0937",  # kssa
    "\u01a3": "\u0924\u094d\u0924",  # tta
    "\u024b": "\u094c\u0902",  # au matra with anusvara
    "\u0224": "\u0940",  # long ii matra, variant after tha
    "\u01c2": "\u0924\u094d",  # ta with halant
}
MATRAS = "[\u093e-\u094c\u0901-\u0903]*"
# Glyph variants of the short i matra, each shaped for the width of the consonant that follows.
I_GLYPHS = "\u0367\u036a\u01d3\u01d1\u01d2\u036c\u01d0\u0369\u0368\u036b"
CONS = "[\u0915-\u0939\u0958-\u095f]\u093c?"
CLUSTER = f"{CONS}(?:\u094d{CONS})*"


def repair(text):
    for src, dst in SIMPLE.items():
        text = text.replace(src, dst)
    # Reph follows its base glyph in the stream. Move it in front of the base it sits on.
    # The base may carry vowel signs before the reph appears in the stream, as in "bharta" stored as bha-ta-aa-reph.
    text = re.sub(f"({CONS})({MATRAS})(\u0930\u094d)", r"\3\1\2", text)
    # Short i glyph precedes its cluster visually. Move the matra after the cluster.
    text = re.sub(f"[{I_GLYPHS}]\\s?({CLUSTER})", "\\1\u093f", text)
    # A bare i matra that follows a vowel sign or a space is also in visual order.
    text = re.sub(f"(?<![\u0915-\u0939\u093c])\u093f\\s?({CLUSTER})", "\\1\u093f", text)
    return text


if __name__ == "__main__":
    src, dst = sys.argv[1:3]
    open(dst, "w", encoding="utf-8").write(repair(open(src, encoding="utf-8").read()))
