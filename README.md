<p align="center">
  <img src="docs/images/banner.svg" alt="Aarti Sangam, one screen of lyrics for the whole family" width="100%">
</p>

<p align="center">
  <a href="LICENSE"><img alt="License MIT" src="https://img.shields.io/badge/license-MIT-f2a13b"></a>
  <img alt="Runs on Cloudflare free tier" src="https://img.shields.io/badge/runs%20on-Cloudflare%20free%20tier-f2a13b">
  <img alt="Installable app" src="https://img.shields.io/badge/PWA-installable-f2a13b">
  <img alt="No accounts, no tracking" src="https://img.shields.io/badge/accounts-none-f2a13b">
</p>

# Aarti Sangam

Aarti Sangam keeps a whole family reading the same aarti line at the same moment. A host opens a room, chooses and orders the aartis, and everyone who scans the QR code sees synchronised lyrics on their own phone, tablet or laptop. Text size, bold, theme and script are adjustable on every screen without affecting anyone else.

If it helps your family, please star the repository so other families can find it.

## How it works

```mermaid
flowchart LR
  H[Host phone] -- commands --> R[(Room on Cloudflare)]
  R -- one shared clock --> A[Guest phone]
  R -- one shared clock --> B[Laptop or TV]
  R -- one shared clock --> C[Helper phone]
  Q[QR code or link] -. joins .-> R
```

Every device measures its clock offset to the room, so each one computes the same lyric line from the same anchor. Rooms need no accounts and close after 12 hours of silence.

## What works today

| For everyone | For the host and helpers |
| --- | --- |
| Synchronised lyrics with the current line and sung words highlighted | Start, pause, skip, seek and reorder for the whole room |
| Devanagari and Roman script, four themes, text size and bold on every device | Tap a lyric line to move everyone there, with a seven second Undo |
| Per-device lyrics timing for Bluetooth delay | A speed button from 0.5x to 4x for checking timing by ear |
| A people button that lists who is connected by role | A helper link so one relative can share control |
| Simple mode with only lyrics and big buttons | Keyboard shortcuts such as Space, arrows and Z |
| Installable app, offline lyrics, a screen wake lock and a connection banner | A local timing studio at `/studio/<slug>` to fix any line |
| A Credits sheet with a YouTube link for every recording | Ten aartis and bhajans from a family playlist |
| Audio from files on your own phone, held to the shared clock | A family passcode to open rooms on a private site |

## Quick start

```bash
pnpm install
pnpm build
pnpm dev:worker
```

Open http://localhost:8787 and host a pooja. [docs/SETUP.md](docs/SETUP.md) covers audio, deployment to a free Cloudflare account and the content tools.

## Lyrics only or with audio

The repository never contains recordings, and the recommended public deployment is lyrics only.

| Deployment | Audio | Command |
| --- | --- | --- |
| Public site | None. Visitors can add their own files on their own phone | `pnpm run deploy:public` |
| Private family site | Your own files from `media/` | `pnpm run deploy:family` |

[docs/SETUP.md](docs/SETUP.md) explains how to set up each one, including a prompt you can give an AI agent if you are not a developer.

## Documents

| Document | What it is for |
| --- | --- |
| [docs/SETUP.md](docs/SETUP.md) | A fresh clone to a running room and a deployment |
| [docs/ADD_AARTI.md](docs/ADD_AARTI.md) | Add a new aarti from a YouTube link with an AI agent |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Fix a lyric, add an aarti or fork it for your own family |
| [ARCHITECTURE.md](ARCHITECTURE.md) | The system and its key design decisions |
| [CREDITS.md](CREDITS.md) | Every video, artist and tool |
| [AGENTS.md](AGENTS.md) | Rules for AI agents working in the repository |
| [implementation_plan.md](implementation_plan.md) | The original plan, phases and decisions |

## Known gaps

- The lyrics are not yet checked line by line against the audio. [docs/ADD_AARTI.md](docs/ADD_AARTI.md) describes how to review and correct them, and [CONTRIBUTING.md](CONTRIBUTING.md) explains how to send a fix.
- Saved audio playing back after the network drops has not been tested on a real phone.

## License

Code is released under the MIT license. See [LICENSE](LICENSE). The recordings and their lyrics belong to their respective rights holders.
