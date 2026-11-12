"""Romanize Devanagari lyrics into readable Hinglish.

Usage: python romanize.py [slug ...]   (rewrites lyrics.roman.txt for the given aartis, or all)
uroman handles schwa deletion well but renders every anusvara as "m". Before romanizing, an anusvara is rewritten as the
nasal that matches the next consonant, so "aankh" and "ganga" come out right while "sampatti" keeps its "m".
"""
import pathlib
import re
import sys

import uroman

ROOT = pathlib.Path(__file__).resolve().parent.parent
LABIAL = "पफबभम"  # pa pha ba bha ma
CONSONANT = "[क-हक़-य़]"
_u = uroman.Uroman()


def spell_nasals(text: str) -> str:
    return re.sub(f"ं({CONSONANT})", lambda m: ("म" if m.group(1) in LABIAL else "न") + "्" + m.group(1), text)


def romanize(lines):
    return [_u.romanize_string(spell_nasals(l), lcode="hin") for l in lines]


if __name__ == "__main__":
    wanted = set(sys.argv[1:])
    for folder in sorted((ROOT / "content" / "aartis").iterdir()):
        if wanted and folder.name not in wanted:
            continue
        lines = [l for l in (folder / "lyrics.hi.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
        (folder / "lyrics.roman.txt").write_text("\n".join(romanize(lines)) + "\n", encoding="utf-8")
        print(folder.name, len(lines), "lines")
