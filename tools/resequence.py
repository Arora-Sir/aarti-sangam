"""Recover the sung order of lines from the audio's auto-captions.

Usage: python resequence.py [--apply] [slug ...]
The auto-captions get many words wrong, but they hear the real structure: which line comes next and how often it repeats.
Each recognised word stream is matched against the known lines with dynamic programming, and the best covering sequence
of lines becomes the new lyrics. Without --apply the result is only reported. Run it with tools/.venv for uroman.
"""
import difflib
import json
import pathlib
import re
import sys

import uroman

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from vtt import caption_words  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
_u = uroman.Uroman()
SKIP = 0.3  # cost of leaving one recognised word unexplained


def norm(text: str) -> str:
    """Romanize and collapse vowel length so spelling variants of the same sound compare as equal."""
    r = _u.romanize_string(text, lcode="hin").lower()
    r = re.sub(r"[^a-z]", "", r)
    return re.sub(r"(.)\1+", r"\1", r)


def sim(a: str, b: str) -> float:
    return difflib.SequenceMatcher(None, a, b, autojunk=False).ratio()


def resequence(lines, words):
    uniq = list(dict.fromkeys(lines))
    keys = {l: norm(l) for l in uniq}
    toks = [norm(w) for w, _ in words]
    n = len(words)
    best = [(0.0, None)] * (n + 1)  # best[i] = (score, (previous index, line or None)) for the first i words
    cache = {}
    for i in range(n):
        score = best[i][0]
        # Leave word i unexplained.
        if best[i + 1][1] is None or score - SKIP > best[i + 1][0]:
            best[i + 1] = (score - SKIP, (i, None))
        for line in uniq:
            k = len(line.split())
            for m in range(max(1, k - 3), k + 4):
                if i + m > n:
                    break
                key = (line, i, m)
                s = cache.get(key)
                if s is None:
                    s = sim(keys[line], "".join(toks[i:i + m]))
                    cache[key] = s
                gain = m * (s - 0.45) * 2
                if gain > 0 and (best[i + m][1] is None or score + gain > best[i + m][0]):
                    best[i + m] = (score + gain, (i, line))
    out, i = [], n
    while i > 0:
        j, line = best[i][1]
        if line is not None:
            out.append((line, words[j][1]))
        i = j
    out.reverse()
    explained = sum(1 for _ in out)
    return out, explained


def main():
    args = sys.argv[1:]
    apply = "--apply" in args
    wanted = {a for a in args if a != "--apply"}
    for a in json.loads((ROOT / "tools" / "aartis.json").read_text(encoding="utf-8")):
        slug = a["slug"]
        if wanted and slug not in wanted:
            continue
        vtt = ROOT / "tmp" / "captions" / f"{slug}.hi.vtt"
        folder = ROOT / "content" / "aartis" / slug
        if not vtt.exists():
            print(f"{slug}: no captions, keeping the PDF order")
            continue
        old = [l for l in (folder / "lyrics.hi.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
        seq, _ = resequence(old, caption_words(vtt))
        new = [l for l, _ in seq]
        same = sum(1 for x, y in zip(old, new) if x == y)
        print(f"{slug}: old {len(old)} lines, new {len(new)} lines, {same} in the same position")
        if apply and new:
            (folder / "lyrics.pdf-order.txt").write_text("\n".join(old) + "\n", encoding="utf-8")
            (folder / "lyrics.hi.txt").write_text("\n".join(new) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
