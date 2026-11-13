# Setup

This guide takes a fresh clone to a running room, then to a deployment on your own free Cloudflare account. Everything is verified on Windows 11. macOS and Linux use the same commands with the usual path changes.

## Prerequisites

- Node.js 22 or newer and pnpm 10 or newer.
- A free Cloudflare account for deployment. Running locally needs no account.
- Only for adding or re-timing aartis, uv, ffmpeg and (for speed) an NVIDIA GPU with 4 GB or more of memory. A CPU also works, only slower.

## Run it locally

```bash
pnpm install
pnpm build
pnpm dev:worker
```

Open http://localhost:8787, choose Host a pooja, and open the room link in a second browser profile or device to see the sync. Use a different origin for the second profile (for example http://127.0.0.1:8787) because browsers share storage per origin, and a shared origin would make both tabs the same device.

`pnpm build` copies `content/aartis` and any `media/*.mp3` into `apps/web/public`, then builds the app into `apps/web/dist`. The Worker serves that folder. For fast front-end edits run `pnpm dev:web` in a second terminal and open http://localhost:5173, which proxies API, WebSocket and media calls to the Worker.

## Audio

The repository never contains recordings. To hear audio, place `<slug>.mp3` files in `media/` (git-ignored) before `pnpm build`. The slugs are in `tools/aartis.json`. To download them from the source videos for personal use run:

```bash
python tools/fetch.py
```

The script runs the latest yt-dlp through `uvx`. An older installed yt-dlp returns HTTP 403 from YouTube, which is why it is not used directly. Run the script with your system Python, not the `tools/.venv` interpreter, because the venv leaks into the `uvx` child process and breaks it.

A room without audio still shows synchronised lyrics. The audio toggle on each device only matters where files exist.

## Deploy to your own Cloudflare account

```bash
pnpm --filter @aarti/worker exec wrangler login
pnpm run deploy
```

Wrangler is a dev dependency of the worker package, so it is not on your PATH and always runs through pnpm. Run the login yourself. It opens a browser and no token is stored in the repository. The deployment answers on a free `workers.dev` address printed at the end. The Worker, its static assets and the room Durable Object ship together.

To use your own domain, add a route to `apps/worker/wrangler.jsonc`:

```jsonc
"routes": [{ "pattern": "aarti.example.com", "custom_domain": true }]
```

The domain must already be a Cloudflare zone on your account. Cloudflare creates the DNS record when the Worker is deployed.

To keep a private hostname out of a public fork, copy `apps/worker/wrangler.jsonc` to `apps/worker/wrangler.custom.jsonc`, add the route there, and set `"workers_dev": false` so the default `workers.dev` address stops serving. The custom file is git-ignored. Deploy it with `pnpm run deploy:custom`.

The `workers.dev` address contains the handle of the account email, so turning it off also keeps that handle out of shared links.

## Content tools

The timing pipeline runs on Python 3.12 inside `tools/.venv`. Python 3.14 has no PyTorch wheels yet.

```bash
uv venv tools/.venv --python 3.12
uv pip install --python tools/.venv/Scripts/python.exe torch torchaudio --index-url https://download.pytorch.org/whl/cu126
uv pip install --python tools/.venv/Scripts/python.exe demucs soundfile "git+https://github.com/MahmoudAshraf97/ctc-forced-aligner.git"
```

Use the default PyPI wheels instead of the `cu126` index when there is no NVIDIA GPU. On macOS and Linux the interpreter lives at `tools/.venv/bin/python`.

Alignment must run in float32. Half precision produced a degenerate alignment on a GTX 1650 Ti, and `tools/align.py` already sets it. The first start takes a few minutes because PyTorch and the alignment model load slowly.

## Verify

```bash
pnpm test
pnpm typecheck
```

`pnpm test` runs the clock, drift and room state machine tests, including a simulation of 20 devices with skewed clocks.

## Troubleshooting

- **`pnpm deploy` says it cannot deploy more than 1 project.** That is a built-in pnpm command. Use `pnpm run deploy`.
- **pnpm says build scripts are ignored.** The workspace already allows esbuild and workerd in `pnpm-workspace.yaml`. Run `pnpm install` again.
- **Vite fails to resolve workbox-window.** It is a dev dependency of the web app. Run `pnpm install`.
- **A second tab acts as the same device.** Use a different origin or a private window, as described above.
- **Audio does not start on iPhone.** The first tap on the audio toggle unlocks playback. If it still fails, tap "Tap to enable audio" in the banner.
- **Lyrics run ahead or behind a Bluetooth speaker.** Open the menu and move Lyrics timing until the lines match.
