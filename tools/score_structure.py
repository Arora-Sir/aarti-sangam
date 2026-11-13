"""Compare candidate lyric structures for one aarti by how well the audio supports each.

Usage: python score_structure.py <slug> <candidate.txt> [<candidate.txt> ...]
Each candidate is a lyrics file with one sung line per row. The aligner scores every word against the vocals.
The structure that is actually sung aligns with clearly higher confidence than a wrong one.
"""
import pathlib
import statistics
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
slug, candidates = sys.argv[1], sys.argv[2:]
device = "cuda" if torch.cuda.is_available() else "cpu"
model, tokenizer = load_alignment_model(device, dtype=torch.float32)
audio = load_audio(str(ROOT / "tmp" / "demucs" / "htdemucs" / slug / "vocals.wav"), model.dtype, model.device)
emissions, stride = generate_emissions(model, audio, batch_size=2)

for path in candidates:
    lines = [l.strip() for l in pathlib.Path(path).read_text(encoding="utf-8").splitlines() if l.strip()]
    tokens, text = preprocess_text(" ".join(lines), romanize=True, language="hin")
    segments, scores, blank = get_alignments(emissions, tokens, tokenizer)
    words = postprocess_results(text, get_spans(tokens, segments, blank), stride, scores)
    s = [w["score"] for w in words]
    low = sum(1 for x in s if x < -3) / len(s)
    print(f"{pathlib.Path(path).name}: lines={len(lines)} mean={statistics.mean(s):.3f} median={statistics.median(s):.3f} low_share={low:.2f}", flush=True)
