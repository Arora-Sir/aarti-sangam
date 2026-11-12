"""Fetch audio (mp3) and Hindi auto-captions for every aarti in aartis.json.

Usage: python fetch.py [slug ...]
Audio goes to media/ (git-ignored). Captions go to tmp/captions/ as a lyric draft and timing cross-check.
yt-dlp runs through uvx so the latest extractor is always used, because old versions return HTTP 403.
"""
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
aartis = json.loads((ROOT / "tools" / "aartis.json").read_text(encoding="utf-8"))
wanted = set(sys.argv[1:])
(ROOT / "media").mkdir(exist_ok=True)
(ROOT / "tmp" / "captions").mkdir(parents=True, exist_ok=True)

for a in aartis:
    if wanted and a["slug"] not in wanted:
        continue
    url = f"https://www.youtube.com/watch?v={a['youtubeId']}"
    mp3 = ROOT / "media" / f"{a['slug']}.mp3"
    if not mp3.exists():
        subprocess.run(["uvx", "yt-dlp", "-x", "--audio-format", "mp3", "--audio-quality", "128K", "-o", str(ROOT / "media" / f"{a['slug']}.%(ext)s"), url], check=False)
    subprocess.run(["uvx", "yt-dlp", "--skip-download", "--write-auto-subs", "--sub-langs", "hi", "--sub-format", "vtt", "-o", str(ROOT / "tmp" / "captions" / f"{a['slug']}.%(ext)s"), url], check=False)
    print("fetched", a["slug"], mp3.exists(), flush=True)
