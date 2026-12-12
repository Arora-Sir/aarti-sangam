"""Tests which wording the audio supports for one lyric line.

Usage: python tools/try_lyric_candidates.py 04-laxmi 42 "मैया क्षीरनिधि जाता" "मैया तुम ही जग माता"
The written line and each alternative are given to faster-whisper as a hint for the same stretch of audio.
The wording the singer really sings is repeated back exactly and scores closest to zero. A wording that is not sung scores clearly lower, and it may even be repeated back as written, so trust the score.
A gap of about 0.1 or more is clear evidence. Smaller gaps mean the audio cannot tell the two apart, so leave the line and listen.
"""
import json
import pathlib
import sys

import numpy as np
from faster_whisper import WhisperModel, decode_audio

ROOT = pathlib.Path(__file__).resolve().parent.parent


def main() -> None:
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    slug, number, alternatives = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
    folder = ROOT / "content" / "aartis" / slug
    lyrics = [l for l in (folder / "lyrics.hi.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
    line = json.loads((folder / "timings.json").read_text(encoding="utf-8"))["lines"][number - 1]
    audio = decode_audio(str(ROOT / "media" / f"{slug}.mp3"), sampling_rate=16000)
    clip = audio[max(0, int((line["s"] - 0.1) * 16000)):int((line["e"] + 0.15) * 16000)]
    quiet = np.zeros(int(0.3 * 16000), dtype=clip.dtype)
    clip = np.concatenate([quiet, clip, quiet])
    model = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=8, local_files_only=True)
    print(f"{slug} line {number} at {line['s']}s to {line['e']}s")
    for name, text in [("written", lyrics[number - 1])] + [(f"option {i}", t) for i, t in enumerate(alternatives, 1)]:
        segments = list(model.transcribe(clip, language="hi", beam_size=5, condition_on_previous_text=False, initial_prompt="आरती। " + text)[0])
        heard = "".join(s.text for s in segments).strip()
        fit = float(np.mean([s.avg_logprob for s in segments])) if segments else -9.0
        print(f"{fit:.3f} | {name}: {text} => {heard}")


if __name__ == "__main__":
    main()
