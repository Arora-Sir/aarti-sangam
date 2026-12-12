"""Finds written words that are not sung, by scoring every word against the separated vocals.

Usage: tools/.venv/Scripts/python.exe tools/check_unsung_words.py [slug ...]
Needs tmp/demucs/htdemucs/<slug>/vocals.wav, which tools/align.py makes, and the same interpreter as align.py.
It aligns the whole lyric text to the vocals and scores each word. A sung word scores close to zero, usually between -0.1 and -0.9. A word that is written but not sung scores far lower.
A line is listed when two or more words in a row score -1.0 or lower. Singers often sing only the first half of a line the first time and the whole line the second time, so the first row of such a pair is the usual finding.
Confirm a finding with tools/check_lyrics_audio.py, which should hear the same words missing, and by ear. Then cut the unsung words from lyrics.hi.txt, lyrics.roman.txt and timings.json together.
This tool only reads files.
"""
import json
import pathlib
import sys

import torch
from ctc_forced_aligner import (
    generate_emissions,
    get_alignments,
    get_spans,
    load_alignment_model,
    load_audio,
    postprocess_results,
    preprocess_text,
)

ROOT = pathlib.Path(__file__).resolve().parent.parent
BAD = -1.0


def main() -> None:
    wanted = set(sys.argv[1:])
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model, tokenizer = load_alignment_model(device, dtype=torch.float32)
    for folder in sorted((ROOT / "content" / "aartis").iterdir()):
        vocals = ROOT / "tmp" / "demucs" / "htdemucs" / folder.name / "vocals.wav"
        if (wanted and folder.name not in wanted) or not vocals.exists():
            continue
        lyrics = [l.strip() for l in (folder / "lyrics.hi.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
        audio = load_audio(str(vocals), model.dtype, model.device)
        emissions, stride = generate_emissions(model, audio, batch_size=2)
        tokens, text = preprocess_text(" ".join(lyrics), romanize=True, language="hin")
        segments, scores, blank = get_alignments(emissions, tokens, tokenizer)
        words = postprocess_results(text, get_spans(tokens, segments, blank), stride, scores)
        findings, at = [], 0
        for number, line in enumerate(lyrics, 1):
            chunk = words[at:at + len(line.split())]
            at += len(line.split())
            run = []
            for word in chunk + [None]:
                if word is not None and float(word["score"]) <= BAD:
                    run.append(word)
                    continue
                if len(run) >= 2:
                    place = "end of the line" if run[-1] is chunk[-1] else "start of the line" if run[0] is chunk[0] else "middle of the line"
                    minutes, seconds = divmod(run[0]["start"], 60)
                    findings.append(f"  line {number} at {int(minutes)}:{seconds:04.1f}, {place}: {' '.join(w['text'] for w in run)}  scores {[round(float(w['score']), 1) for w in run]}\n    full line: {line}")
                run = []
        print(f"{folder.name}: {len(lyrics)} lines, {len(findings)} with words that may not be sung", flush=True)
        print("\n".join(findings), flush=True)


if __name__ == "__main__":
    main()
