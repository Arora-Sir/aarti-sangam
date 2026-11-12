# Add an aarti with AI help

You give an AI coding agent a YouTube link and it does the rest. This guide is written for both the person and the agent. The agent reads [AGENTS.md](../AGENTS.md) first, which carries the rules, and then follows the steps below.

## What to tell the agent

Paste this into a coding agent opened at the repository root, replacing the link and name.

```text
Add a new aarti to this project. Read AGENTS.md and docs/ADD_AARTI.md first and follow them exactly.
YouTube link: https://www.youtube.com/watch?v=VIDEO_ID
Name: Om Jai Example Aarti
Artist, if known: Example Artist
Ask me to confirm the Hindi lyrics before you align them.
```

## Steps the agent follows

1. **Register the video.** Add one object to `tools/aartis.json` with the next slug number (for example `11-example`), the YouTube id, `titleHi`, `titleEn`, `artist`, `channel` and `kind` (`aarti` or `bhajan`). The slug prefix sets the default order. `pdfNumber` is only a label, so use the next free number.
2. **Fetch audio and captions.** Run `python tools/fetch.py 11-example` with the system Python. The mp3 lands in `media/` and the auto-captions land in `tmp/captions/`. Both folders are git-ignored.
3. **Draft the lyrics.** Create `content/aartis/11-example/lyrics.hi.txt` with one sung line per row in Devanagari, repeating a line every time it is sung. Use the video description or a trusted text as the source. The auto-captions are noisy and break lines mid-phrase, so use them only to check how many times lines repeat. Show the draft to the person and wait for confirmation.
4. **Align.** Run `tools/.venv/Scripts/python.exe tools/align.py 11-example`. This separates vocals, aligns every line, writes `timings.json`, `lyrics.roman.txt` and `meta.json`, and runs in a few minutes.
5. **Review.** Run `python tools/review_report.py 11-example`. Each flagged line is either a wording mismatch (words spoken too fast), a missing repeat (a long gap) or an extra repeat (lines squeezed together at the end). Fix `lyrics.hi.txt`, then run step 4 again. Repeat until the report is clean or each remaining flag is explained by an instrumental break or a held note. For a line that is only a little early or late, open the timing studio at `http://localhost:8787/studio/11-example` while `pnpm dev:worker` runs. Press Space to play, Enter to stamp the selected line at the playhead, or nudge a line by 0.1 seconds. Download the result and replace `timings.json` in the aarti folder. The studio only runs on localhost because it plays audio without a room code.
6. **Credit the source.** Add the video to the table in `CREDITS.md` with the artist named in the video title and the channel.
7. **Check it in a room.** Run `pnpm build` and `pnpm dev:worker`, host a room, start the pooja and watch the new aarti. When the lines match the audio, set `lyricsReviewed` to `true` in its `meta.json`.

## One-off import from a family PDF

The first ten aartis came from a family PDF whose Devanagari text extracted with broken glyphs. `tools/fix_pdf_text.py` repairs those glyphs and `tools/build_lyrics.py` turns each section into sung lines. They are specific to that PDF and are kept only as a record of how the seed content was made. A new aarti does not need them.

## Rules the agent must keep

- Never commit media, tokens, `.dev.vars`, or anything under `tmp/` or `media/`.
- Write lyrics as plain sung lines without punctuation marks. Keep a repeated line as repeated rows.
- Do not mark `lyricsReviewed` as true without the person confirming the wording against the audio.
- Show the staged diff and the commit message and wait for a go-ahead before any commit or push.
