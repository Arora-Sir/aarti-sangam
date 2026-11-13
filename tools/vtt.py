"""Parse YouTube auto-caption WebVTT into recognised words with start times."""
import re

TAG = re.compile(r"<(\d+):(\d+):(\d+\.\d+)>")


def to_seconds(h, m, s):
    return int(h) * 3600 + int(m) * 60 + float(s)


def caption_words(path):
    """Return [(word, start_seconds)] in sung order, skipping music markers."""
    out, cue_start = [], None
    for raw in open(path, encoding="utf-8").read().splitlines():
        cue = re.match(r"(\d+):(\d+):(\d+\.\d+) -->", raw)
        if cue:
            cue_start = to_seconds(*cue.groups())
            continue
        # Only the rolling line that carries per-word timing tags is newly recognised speech.
        if "<c>" not in raw or cue_start is None:
            continue
        t = cue_start
        for piece in re.split(r"(<\d+:\d+:\d+\.\d+>)", re.sub(r"</?c>", "", raw)):
            m = TAG.fullmatch(piece)
            if m:
                t = to_seconds(*m.groups())
            else:
                out.extend((w, t) for w in piece.split() if not w.startswith("["))
    return out
