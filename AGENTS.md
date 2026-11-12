# Agent guide

Aarti Sangam keeps every device in a room on the same lyric line. Read [ARCHITECTURE.md](ARCHITECTURE.md) before changing sync code and [docs/ADD_AARTI.md](docs/ADD_AARTI.md) before adding content.

## Layout

- `apps/web` is the React PWA. `apps/worker` is the Cloudflare Worker and the `RoomDO` Durable Object. `packages/shared` holds the wire protocol, the sync math and the room state machine used by both.
- `content/aartis/<slug>` holds `meta.json`, `lyrics.hi.txt`, `lyrics.roman.txt` and `timings.json`. `tools` holds the Python pipeline. `media` holds local audio and is never committed.

## Commands

- `pnpm install`, `pnpm test`, `pnpm typecheck`, `pnpm build`, `pnpm dev:worker`.
- Python tools run through `tools/.venv`. `tools/fetch.py` runs with the system Python.

## Rules

- All room logic that does not need I/O lives in `packages/shared/src/sync.ts` as pure functions with tests. The Durable Object only stores, broadcasts and schedules alarms.
- Timestamps named `*ServerMs` are on the server clock. Never compare them with `Date.now()` on the client without adding the measured offset.
- Reading preferences stay on the device. Nothing about text size, theme or script goes through the room.
- No recordings, tokens or personal data in the repository. Audio, `.dev.vars`, `tmp/` and `media/` stay git-ignored.
- Prose and comments avoid em dashes, semicolons joining clauses, and spaced hyphens. Use plain sentences.
- Show the staged diff and wait for approval before committing or pushing.
