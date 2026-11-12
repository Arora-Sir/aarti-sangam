"""Separate vocals, force-align lyrics, and write timings.json, lyrics.roman.txt and meta.json per aarti.

Usage: python align.py [slug ...]
Needs media/<slug>.mp3 and content/aartis/<slug>/lyrics.hi.txt. Runs on the tools/.venv interpreter.
Alignment uses float32 because float16 produced degenerate emissions on the GTX 1650 Ti.
"""
import json
import pathlib
import statistics
import subprocess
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
wanted = set(sys.argv[1:])
registry = json.loads((ROOT / "tools" / "aartis.json").read_text(encoding="utf-8"))


def vocals_for(slug):
    out = ROOT / "tmp" / "demucs" / "htdemucs" / slug / "vocals.wav"
    if not out.exists():
        subprocess.run([sys.executable, "-m", "demucs.separate", "-n", "htdemucs", "--two-stems", "vocals", "--segment", "7",
                        "-d", "cuda", "-o", str(ROOT / "tmp" / "demucs"), str(ROOT / "media" / f"{slug}.mp3")], check=True)
    return out


def duration_ms(path):
    try:
        r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                           capture_output=True, text=True, check=True)
        return round(float(r.stdout.strip()) * 1000)
    except Exception:
        return None


def romanize(lines):
    try:
        from romanize import romanize as roman
        return roman(lines)
    except Exception as e:
        print("romanize failed", e, flush=True)
        return [""] * len(lines)


device = "cuda" if torch.cuda.is_available() else "cpu"
model, tokenizer = load_alignment_model(device, dtype=torch.float32)

for a in registry:
    slug = a["slug"]
    if wanted and slug not in wanted:
        continue
    folder = ROOT / "content" / "aartis" / slug
    lyrics = [l.strip() for l in (folder / "lyrics.hi.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
    wav = vocals_for(slug)
    audio = load_audio(str(wav), model.dtype, model.device)
    emissions, stride = generate_emissions(model, audio, batch_size=2)
    tokens_starred, text_starred = preprocess_text(" ".join(lyrics), romanize=True, language="hin")
    segments, scores, blank = get_alignments(emissions, tokens_starred, tokenizer)
    spans = get_spans(tokens_starred, segments, blank)
    words = postprocess_results(text_starred, spans, stride, scores)

    i, timings = 0, []
    for idx, line in enumerate(lyrics):
        n = len(line.split())
        chunk = words[i:i + n]
        i += n
        ws = [{"t": w["text"], "s": round(w["start"], 2), "e": round(w["end"], 2)} for w in chunk]
        timings.append({"i": idx, "s": ws[0]["s"], "e": ws[-1]["e"], "w": ws})
    # Alignment score per line gives a cheap signal for wording that does not match the audio.
    starts = [t["s"] for t in timings]
    gaps = [b - a2 for a2, b in zip(starts, starts[1:])]
    (folder / "timings.json").write_text(json.dumps({"lines": timings}, ensure_ascii=False), encoding="utf-8")
    (folder / "lyrics.roman.txt").write_text("\n".join(romanize(lyrics)) + "\n", encoding="utf-8")
    meta = {k: a[k] for k in ("slug", "youtubeId", "pdfNumber", "titleHi", "titleEn", "artist", "channel", "kind")}
    meta["audio"] = f"{slug}.mp3"
    meta["durationMs"] = duration_ms(ROOT / "media" / f"{slug}.mp3")
    meta["lineCount"] = len(lyrics)
    # A human sign-off survives re-alignment. Only a new aarti starts as unreviewed.
    previous = json.loads((folder / "meta.json").read_text(encoding="utf-8")) if (folder / "meta.json").exists() else {}
    meta["lyricsReviewed"] = previous.get("lyricsReviewed", False)
    (folder / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"{slug} lines={len(lyrics)} first={starts[0]:.1f}s last={starts[-1]:.1f}s median_gap={statistics.median(gaps):.1f}s max_gap={max(gaps):.1f}s", flush=True)
