"""Turn the repaired PDF text into one sung line per row for each aarti.

Usage: python build_lyrics.py <repaired_pdf_text.txt>
Writes content/aartis/<slug>/lyrics.hi.txt. The result follows the family PDF, so it still needs a listen-through review.
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
ABBREV = re.compile(r"(\.\.|…)")  # "..." marks a refrain written in short form
PUNCT = re.compile(r"[,.|()\[\]\"…।॥;:!?]|\(x\d+\)")

# mode "lines" keeps physical PDF lines. mode "phrases" joins the section and splits at dandas.
# refrain expands the short-form markers. repeat_pieces is how many leading pieces a "(xN)" marker repeats.
CONFIG = {
    "01-ganesh": {"mode": "lines", "comma_split": False},
    "02-shiv": {"mode": "phrases", "comma_split": False, "refrain": ["ओम जय शिव ओंकारा"], "repeat_pieces": 3},
    "03-hanuman-chalisa": {"mode": "lines", "comma_split": False},
    "04-laxmi": {"mode": "phrases", "comma_split": True, "refrain": ["ॐ जय लक्ष्मी माता"], "repeat_pieces": 5},
    "05-saraswati": {"mode": "lines", "comma_split": True},
    "06-ram": {"mode": "lines", "comma_split": False, "chant": "श्री राम, श्री राम, प्रभु राम, श्री राम"},
    "07-sai": {"mode": "phrases", "comma_split": True},
    "08-krishna": {"mode": "lines", "comma_split": True, "join_max": 3, "refrain": ["आरती कुंजबिहारी की"], "drop_first": 1},
    "09-ambe-gauri": {"mode": "phrases", "comma_split": True, "refrain": ["ॐ जय अम्बे गौरी"]},
    "10-jagdish": {"mode": "lines", "comma_split": True, "refrain": ["ॐ जय जगदीश हरे"]},
}


# Typos that survive in the family PDF after glyph repair.
FIXES = {
    "अद्र्धांगी": "अर्धांगी",
    "पालनकार्ता": "पालनकर्ता",
    "मन्न मोहे": "मन मोहे",
    "ब्रम्हाणी": "ब्रह्माणी",
    "ब्रम्हांड": "ब्रह्मांड",
    "चद्रंमा": "चंद्रमा",
    "सभंव": "संभव",
    "रुप": "रूप",
    "स्वमी": "स्वामी",
    "भिक्त": "भक्ति",
    "शािन्त": "शांति",
    "उँर आंनद": "उर आनंद",
    "तड़ति": "तड़ित",
    "तुम ही हो भरता": "तुम ही हो भर्ता",
    "दुख हरता": "दुःख हर्ता",
    "संपति करता": "संपत्ति कर्ता",
    "में मूरख": "मैं मूरख",
    "में सेवक": "मैं सेवक",
    "गहूं किसकी": "गहूँ किसकी",
    "गहूं में किसकी": "गहूँ मैं किसकी",
    "करूं में जिसकी": "करूँ मैं जिसकी",
    "तुमको में कुमति": "तुमको मैं कुमति",
}


def clean(piece):
    for bad, good in FIXES.items():
        piece = piece.replace(bad, good)
    piece = re.sub(r"\([^)]*\)|\[[^\]]*\]", " ", piece)
    piece = PUNCT.sub(" ", piece).replace("–", " ")
    piece = re.sub(r"\d+", " ", piece)
    return re.sub(r"\s+", " ", piece).strip()


def split_commas(text, comma_split):
    """Split long pieces at commas. Short pieces stay whole so a refrain is not shredded."""
    words = len(text.replace(",", " ").split())
    if not comma_split or words <= 6 or "," not in text:
        return [text]
    # Split at the comma that balances the two halves, then recurse so no piece grows past six words.
    best, best_gap = None, None
    for m in re.finditer(",", text):
        left = len(text[:m.start()].replace(",", " ").split())
        gap = abs(words - 2 * left)
        if left and left < words and (best_gap is None or gap < best_gap):
            best, best_gap = m.start(), gap
    return split_commas(text[:best], True) + split_commas(text[best + 1:], True)


def section_text(lines, heading_re):
    out, on = [], False
    for ln in lines:
        if re.match(r"^\d+(\.\d+)?\.\s", ln.strip()):
            on = bool(heading_re.match(ln.strip()))
            continue
        if on:
            out.append(ln.rstrip())
    return out


def build(slug, cfg, raw_lines):
    pieces = []
    if cfg["mode"] == "lines":
        merged = []
        for ln in raw_lines:
            ln = ln.strip()
            if not ln:
                continue
            # A line of two words or fewer is the wrapped tail of the previous line.
            if merged and len(clean(ln).split()) <= cfg.get("join_max", 2) and not re.search(r"[।॥|]$", merged[-1]) and "(x" not in ln:
                merged[-1] += " " + ln
            else:
                merged.append(ln)
        stream = merged
    else:
        stream = [" ".join(l.strip() for l in raw_lines if l.strip())]
    for chunk in stream:
        for marker in re.split(r"(?<=[।॥|])", chunk):
            for part in re.split(r"[।॥|]", marker):
                part = part.strip()
                if not part:
                    continue
                if ABBREV.search(part) and cfg.get("refrain"):
                    # Keep the stanza text before the ellipsis, drop the visible start of the refrain, then expand it in full.
                    pre = re.split(r"\.\.|…", part)[0]
                    words = pre.replace(",", " , ").split()
                    first = cfg["refrain"][0].replace("ॐ", "ओम").split()
                    for k in range(min(len(first), len(words)), 0, -1):
                        if [w.replace("ॐ", "ओम") for w in words[-k:]] == first[:k]:
                            words = words[:-k]
                            break
                    pre = " ".join(words).strip(" ,")
                    for sub in split_commas(pre, cfg["comma_split"]) if pre else []:
                        text = clean(sub)
                        if text:
                            pieces.append(text)
                    pieces.extend(cfg["refrain"])
                    continue
                for sub in split_commas(part, cfg["comma_split"]):
                    text = clean(sub)
                    if text:
                        pieces.append(text)
    return pieces


def main(src):
    raw = pathlib.Path(src).read_text(encoding="utf-8").splitlines()
    for a in json.loads((ROOT / "tools" / "aartis.json").read_text(encoding="utf-8")):
        cfg = CONFIG[a["slug"]]
        num = re.escape(a["pdfNumber"])
        body = section_text(raw, re.compile(rf"^{num}\.\s"))
        # Handle explicit repeat markers before they are cleaned away.
        expanded = []
        for ln in body:
            m = re.fullmatch(r"\s*\(x(\d+)\)\s*", ln)
            if m and cfg["mode"] == "lines":
                prev = next((p for p in reversed(expanded) if p.strip()), "")
                expanded.extend([prev] * (int(m.group(1)) - 1))
                continue
            expanded.append(ln)
        if cfg.get("chant"):
            # A chant line that shares a physical line with a verse is split onto its own row.
            expanded = [p for ln in expanded for p in re.sub(f"({cfg['chant']})\\s+(?=[^\\s|(])", "\\1\n", ln).split("\n")]
        pieces = build(a["slug"], cfg, expanded)
        if cfg.get("drop_first"):
            pieces = pieces[cfg["drop_first"]:]
        if cfg["mode"] == "phrases" and cfg.get("repeat_pieces") and "(x2)" in " ".join(body):
            # The PDF marks the opening stanza "(x2)". The sung opening is repeated once in the first and last stanza.
            n = cfg["repeat_pieces"]
            pieces = pieces[:n] + pieces
            if a["slug"] == "04-laxmi":
                # The closing stanza carries its own "(x2)" and is sung twice.
                pieces = pieces + pieces[-n:]
        out = ROOT / "content" / "aartis" / a["slug"] / "lyrics.hi.txt"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text("\n".join(pieces) + "\n", encoding="utf-8")
        print(a["slug"], len(pieces), "lines")


if __name__ == "__main__":
    main(sys.argv[1])
