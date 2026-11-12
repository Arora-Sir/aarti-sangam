"""List lines whose alignment looks suspicious so the lyrics can be checked against the audio.

Usage: python review_report.py [slug ...]
A line is flagged when its words are spoken unusually fast or slow, or when a long gap follows it.
Fast words usually mean the wording does not match what is sung, and long gaps usually mean a missing repeat or an instrumental break.
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
FAST, SLOW, GAP = 0.18, 1.7, 14.0  # seconds per word, seconds per word, seconds between line starts

wanted = set(sys.argv[1:])
total_flags = 0
for folder in sorted((ROOT / "content" / "aartis").iterdir()):
    if wanted and folder.name not in wanted:
        continue
    timings = json.loads((folder / "timings.json").read_text(encoding="utf-8"))["lines"]
    lyrics = [l for l in (folder / "lyrics.hi.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
    flags = []
    for t, text in zip(timings, lyrics):
        n = max(1, len(text.split()))
        pace = (t["e"] - t["s"]) / n
        nxt = timings[t["i"] + 1]["s"] - t["s"] if t["i"] + 1 < len(timings) else 0
        why = []
        if pace < FAST:
            why.append(f"fast {pace:.2f}s per word")
        if pace > SLOW:
            why.append(f"slow {pace:.2f}s per word")
        if nxt > GAP:
            why.append(f"{nxt:.0f}s until next line")
        if why:
            flags.append(f"  line {t['i'] + 1} at {t['s']:.1f}s: {text}  ({', '.join(why)})")
    total_flags += len(flags)
    print(f"{folder.name}: {len(timings)} lines, {len(flags)} to check")
    print("\n".join(flags))
print(f"total flagged: {total_flags}")
