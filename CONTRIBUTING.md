# Contributing

Thank you for helping. There are three common ways to contribute, and each has its own guide.

## Fix a lyric or a timing

Open an issue with the "Lyrics correction" template. Name the aarti, the line, what is sung and what the app shows. If you can listen along, add the timestamp. A pull request can edit `content/aartis/<slug>/lyrics.hi.txt` and `timings.json` directly. Word counts per line must stay the same unless you re-run `tools/align.py`, which [docs/ADD_AARTI.md](docs/ADD_AARTI.md) explains.

## Add an aarti

Give an AI coding agent a YouTube link and point it at [docs/ADD_AARTI.md](docs/ADD_AARTI.md). The guide carries every step, from registering the video to checking the alignment. Open a pull request with the files under `content/aartis/<slug>`, the entry in `tools/aartis.json` and a row in `CREDITS.md` that names the artist and channel. Never commit audio.

## Improve the app

Read [ARCHITECTURE.md](ARCHITECTURE.md) and [AGENTS.md](AGENTS.md) first. Room logic that needs no I/O belongs in `packages/shared/src/sync.ts` with a test. Run `pnpm test`, `pnpm typecheck` and `pnpm build` before opening a pull request. Reading preferences stay on the device and never go through the room.

## Use it for your own family

Fork the repository, replace the content folders with your own aartis or bhajans, point `apps/web/src/config.ts` at your fork and deploy to a free Cloudflare account with [docs/SETUP.md](docs/SETUP.md). You can keep your deployment lyrics only, or add audio privately as described there.

## Ground rules

- Keep recordings, tokens, `.dev.vars` and personal data out of the repository.
- Credit every source in `CREDITS.md`.
- Be kind. This project exists so families can pray and sing together.

If this project helps your family, please star the repository so others can find it.
