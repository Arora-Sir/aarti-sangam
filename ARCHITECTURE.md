# Architecture

Status: implemented. Update this file in the same change as any code that alters these decisions.

## Overview

Aarti Sangam is a single Cloudflare Worker. It serves the React PWA as static assets, exposes a small room API, and routes each room's WebSocket to its own Durable Object. A room holds a shared playback anchor. Every device turns that anchor into the same lyric position using a measured clock offset.

```
Phone / TV / laptop (PWA)
   |  HTTPS: app shell, lyrics JSON, mp3 (room-token gated)
   |  WebSocket: join, ping, state, commands
   v
Cloudflare Worker (aarti.example.com)
   |-- static assets: apps/web build, content/aartis JSON, media/*.mp3
   |-- /api/room: create room, returns code
   '-- /ws/<code>  ->  RoomDO (one per room, SQLite storage, hibernating)
```

## Modules

- **apps/web.** Lobby, stage, phone view, studio route, reading controls, service worker. Holds only per-device preferences in local storage.
- **apps/worker.** Request routing, room creation, token check for media, and the RoomDO class that owns room state and broadcasts changes.
- **packages/shared.** Message types, JSON schemas for aartis and timings, and the pure functions for clock offset, current position and line lookup, so the browser and the Durable Object use identical math.
- **tools.** Python scripts for download, vocal separation, forced alignment and validation. They run on the owner machine and never ship to the browser.
- **content/aartis.** One folder per aarti holding metadata, corrected lyrics, an optional Roman line file and timings.

## Data flow

1. The host creates a room. The Worker returns a four to six character code and the Durable Object starts in lobby status.
2. Guests open the link or scan the QR. Each client pings eight times, keeps the lowest round-trip sample and computes its server clock offset.
3. The host selects and orders aartis. Each change bumps the room version and is broadcast.
4. On Start, the Durable Object stamps an anchor with its own server time and the media time zero, then broadcasts state.
5. Every client computes position from the anchor and its clock offset, finds the current sung line by binary search over the timings, and renders it with context lines.
6. Devices with audio on compare the audio element with the computed position and correct drift as described below.

## Key design decisions

- **Anchor instead of a tick stream.** The server sends state only when something changes, so a reconnecting phone needs a single message to be correct. A tick stream would need replay and ordering logic.
- **Lyrics follow the computed clock, not the audio element.** Lyrics-only devices and audio devices show the same line, and a stalled audio element cannot freeze the lyrics.
- **Drift correction ladder.** Under 80 ms nothing happens, up to 300 ms playbackRate shifts by 3 percent, beyond that the player seeks. This avoids audible seeks for small errors.
- **Per-device lyric offset.** Bluetooth speakers add 100 to 300 ms of delay, so each person can move lyrics earlier or later by up to 500 ms.
- **Audio-only media.** Eight-K source videos are far too large for phones and the free tier, and the labels' videos already carry their own lyric overlays.
- **No media in the repository.** The repo holds only code, lyrics, timings and credits. A private deployment adds the mp3 files from the owner machine.
- **Durable Object per room with hibernation.** Idle rooms cost nothing and the single-threaded object removes the need for locks when applying host commands.
- **Human-corrected lyrics as the source of truth.** The PDF text extracts with broken glyphs and mixes spelling variants, so a reviewed text file per aarti replaces it.
- **Forced alignment with a studio fallback.** Automatic timing is checked against a waveform and any line can be retimed by tapping, so a poor alignment never blocks a track.
- **Host-only transport.** Guests change how they see the lyrics but not what plays, which prevents accidental skips during the pooja. A host can switch on one exception, a guest pause and resume button for the whole room, and seek, skip and speed stay with the host.
- **Helper link instead of per-guest promotion.** The host shares a second secret link and anyone who joins with it may control playback. This avoids listing and naming guests in the room.
- **Alarm-driven hand over.** The Durable Object sets an alarm for the end of the current track plus the gap and advances the room itself, so playback continues even if the host phone sleeps.
- **Media gated by room code.** The Worker serves `/media/*` only with a live room code in the query string, which keeps the audio off the open web.
- **Range requests handled in the Worker.** iOS Safari needs 206 responses for audio and the asset binding returned the whole file, so the Worker slices the bytes itself.
- **Abuse limits per client address.** A `Guard` Durable Object per address counts wrong passcodes (8 in 15 minutes locks the address for 15 minutes, even for the right passcode), room creations (20 per hour) and lookups and socket joins that name a room that does not exist (30 per minute, valid joins and reconnects never count). The key is the connecting address with IPv6 grouped by /64, so a private window or cleared storage does not reset it. The pure counting logic lives in `packages/shared/src/guard.ts` with tests.
- **Passcode compared by digest.** Both secrets are hashed with SHA-256 before the comparison, so neither the content nor the length of the real passcode shows in timing.
- **Room hardening.** A room accepts at most 80 sockets and drops or closes a socket that floods it. Commands validate slugs, durations and positions before they reach the shared clock. Socket upgrades and room creation refuse a request whose Origin names another site.
- **Security headers.** Static files skip the Worker, so `scripts/sync-content.mjs` writes a `_headers` file with a strict Content-Security-Policy, frame denial, no sniffing and a no-referrer policy. The Worker adds the same headers to its own responses.
- **Float32 alignment.** Half precision produced a degenerate alignment on the development GPU, so the pipeline always runs in float32.

## Constraints and trade-offs

- A room needs internet for sync. After first load the app keeps lyrics offline and a device falls back to its local clock until the connection returns.
- Free-plan Durable Objects allow 100,000 requests and 13,000 GB-s per day. WebSocket message accounting on the free plan is unclear in the docs, so the load test measures it.
- Forced alignment on sung Hindi is unproven until the Phase 1 spike finishes.
- The MMS alignment model is licensed CC-BY-NC, so the tools are for non-commercial use.
