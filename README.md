# Aarti Sangam

Aarti Sangam keeps a whole family reading the same aarti line at the same moment. A host opens a room, chooses and orders the aartis, and everyone who scans the QR code sees synchronised lyrics on their own phone, tablet or laptop. Text size, bold, theme and script are adjustable on every screen without affecting anyone else.

## What works today

- Rooms with a five character code and a QR link, no accounts.
- A host lobby with all ten aartis from the family playlist, checkboxes and drag handles to reorder.
- Lyrics that follow a shared clock, with the current line highlighted, sung words filled, and the lines before and after it readable.
- Devanagari and Roman script, three themes, text size and bold controls in the screen corners, and a per-device lyric timing offset.
- Host controls for play, pause, skip, seek and reorder, plus a helper link that lets one relative control playback too.
- Optional audio on each device, held to the shared clock, for relatives who are not in the room.
- An installable app that keeps lyrics available offline after the first visit.
- A local timing studio at `/studio/<slug>` to fix any line by tapping along to the audio or nudging it by a tenth of a second.

## Not done yet

- The lyrics follow the family PDF and are not yet checked line by line against the audio. [docs/ADD_AARTI.md](docs/ADD_AARTI.md) describes how to review and correct them.
- Audio is not cached for offline use.

## Quick start

```bash
pnpm install
pnpm build
pnpm dev:worker
```

Open http://localhost:8787 and host a pooja. [docs/SETUP.md](docs/SETUP.md) covers audio, deployment to a free Cloudflare account, and the content tools.

## Documents

- [docs/SETUP.md](docs/SETUP.md) takes a fresh clone to a running room and a deployment.
- [docs/ADD_AARTI.md](docs/ADD_AARTI.md) lets an AI agent add a new aarti from a YouTube link.
- [ARCHITECTURE.md](ARCHITECTURE.md) explains the system and its key design decisions.
- [implementation_plan.md](implementation_plan.md) records the original plan, phases and decisions.
- [AGENTS.md](AGENTS.md) holds the rules for AI agents working in the repository.
- [CREDITS.md](CREDITS.md) credits every video, artist and tool.

## Media and rights

The repository never contains recordings. Each deployment owner downloads the audio for personal use. See [CREDITS.md](CREDITS.md).

## License

Code is released under the MIT license. See [LICENSE](LICENSE). The recordings and their lyrics belong to their respective rights holders.
