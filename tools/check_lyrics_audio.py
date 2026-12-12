"""Checks every written lyric line against what is sung, so a wrong word shows up before anyone listens.

Usage: python tools/check_lyrics_audio.py [slug ...]
Each line is cut out of media/<slug>.mp3 using timings.json and transcribed with faster-whisper, with the written line given as a hint.
A line that fits the audio is repeated back almost exactly. A line whose words are not sung comes back garbled or shortened, and is flagged.
Whisper is weak on sung Hindi, so a flag is a lead and not a verdict. Test a flagged line with tools/try_lyric_candidates.py, then listen.
Needs the faster-whisper package and a local copy of the Whisper small model. It never downloads anything.
"""
import difflib
import json
import pathlib
import re
import sys

import numpy as np
from faster_whisper import WhisperModel, decode_audio

ROOT = pathlib.Path(__file__).resolve().parent.parent
MIN_MATCH, MIN_FIT = 0.7, -0.55  # a line below either number is flagged

keep_devanagari = lambda text: re.sub(r"[^ऀ-ॿ]", "", text)


def match(written: str, heard: str) -> float:
    """Whisper writes a repeated phrase only once, so the heard text is also compared with each shorter repeat."""
    words = written.split()
    versions = [written]
    for size in range(1, len(words) // 2 + 1):
        if words[:size] * (len(words) // size) == words:
            versions.append(" ".join(words[:size]))
        if words[:size] == words[size:2 * size]:
            versions.append(" ".join(words[size:]))
    return max(difflib.SequenceMatcher(None, keep_devanagari(v), keep_devanagari(heard), autojunk=False).ratio() for v in versions)


def main() -> None:
    wanted = set(sys.argv[1:])
    model = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=8, local_files_only=True)
    for folder in sorted((ROOT / "content" / "aartis").iterdir()):
        mp3 = ROOT / "media" / f"{folder.name}.mp3"
        if (wanted and folder.name not in wanted) or not mp3.exists():
            continue
        lyrics = [l for l in (folder / "lyrics.hi.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
        timings = json.loads((folder / "timings.json").read_text(encoding="utf-8"))["lines"]
        audio = decode_audio(str(mp3), sampling_rate=16000)
        flags, scores = [], []
        for number, (text, line) in enumerate(zip(lyrics, timings), 1):
            clip = audio[max(0, int((line["s"] - 0.1) * 16000)):int((line["e"] + 0.15) * 16000)]
            quiet = np.zeros(int(0.3 * 16000), dtype=clip.dtype)
            segments = list(model.transcribe(np.concatenate([quiet, clip, quiet]), language="hi", beam_size=5,
                                             condition_on_previous_text=False, initial_prompt="आरती। " + text)[0])
            heard = "".join(s.text for s in segments).strip()
            fit = float(np.mean([s.avg_logprob for s in segments])) if segments else -9.0
            score = match(text, heard)
            scores.append(score)
            if score < MIN_MATCH or fit < MIN_FIT:
                flags.append(f"  line {number} at {line['s']:.1f}s, match {score:.2f}, fit {fit:.2f}\n    written: {text}\n    heard  : {heard}")
        print(f"{folder.name}: {len(lyrics)} lines, mean match {sum(scores) / max(1, len(scores)):.2f}, {len(flags)} to check", flush=True)
        print("\n".join(flags), flush=True)


if __name__ == "__main__":
    main()
