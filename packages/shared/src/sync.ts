import { MAX_RATE, MAX_TRACK_MS, MIN_RATE, TRACK_GAP_MS, type Command, type RoomState } from "./protocol";

export interface ClockSample {
  rtt: number;
  offset: number;
}

/** One ping round trip. offset is serverTime minus clientTime, assuming the reply took half the round trip. */
export function sampleFromPing(sentAt: number, receivedAt: number, serverMs: number): ClockSample {
  const rtt = receivedAt - sentAt;
  return { rtt, offset: serverMs + rtt / 2 - receivedAt };
}

/** The lowest round trip is the least distorted by queueing, so its offset is the most trustworthy. */
export function bestOffset(samples: ClockSample[]): number {
  if (samples.length === 0) return 0;
  return samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset;
}

export function positionMs(s: Pick<RoomState, "status" | "anchorServerMs" | "anchorMediaMs" | "rate">, serverNow: number): number {
  return s.status === "playing" ? s.anchorMediaMs + (serverNow - s.anchorServerMs) * (s.rate ?? 1) : s.anchorMediaMs;
}

/** Index of the last line whose start is at or before posMs, or -1 before the first line. */
export function activeLine(startsMs: number[], posMs: number): number {
  let lo = 0;
  let hi = startsMs.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((startsMs[mid] as number) <= posMs) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

export type DriftAction = { kind: "none" } | { kind: "rate"; rate: number } | { kind: "seek" };

/** Audio element drift ladder. driftMs is audioPosition minus expectedPosition, so positive means the audio is ahead. */
export function driftAction(driftMs: number, nudging = false): DriftAction {
  const abs = Math.abs(driftMs);
  // NOTE: Hysteresis. A nudge starts at 150 ms but only ends below 60 ms, so the rate does not flip back and forth around one threshold, which is audible as warble.
  if (abs < (nudging ? 60 : 150)) return { kind: "none" };
  if (abs <= 500) return { kind: "rate", rate: driftMs > 0 ? 0.985 : 1.015 };
  return { kind: "seek" };
}

export function currentDuration(s: RoomState): number {
  return s.setlist[s.index]?.durationMs ?? 0;
}

/** Server time at which a playing track should hand over to the next one, or null when nothing is scheduled. */
export function nextAdvanceAt(s: RoomState): number | null {
  if (s.status !== "playing") return null;
  return s.anchorServerMs + (currentDuration(s) + TRACK_GAP_MS - s.anchorMediaMs) / (s.rate ?? 1);
}

export type Reduced = { ok: true; state: RoomState } | { ok: false; error: string };

const fail = (error: string): Reduced => ({ ok: false, error });

/** Pure room state machine. actor "system" is the alarm that advances finished tracks. */
export function applyCommand(state: RoomState, cmd: Command, actor: string, now: number): Reduced {
  const isHost = actor === state.hostId;
  const canControl = isHost || state.coHosts.includes(actor) || actor === "system";
  // NOTE: When the host allows it, any device may pause and resume the room. Everything else stays with the host and helpers.
  const guestOk = state.guestPause === true && (cmd.k === "pause" || cmd.k === "play");
  if (!canControl && !guestOk) return fail("Only the host can do that");
  const bump = (patch: Partial<RoomState>): Reduced => ({ ok: true, state: { ...state, ...patch, version: state.version + 1 } });
  const pos = positionMs(state, now);
  const dur = currentDuration(state);

  switch (cmd.k) {
    case "setlist": {
      if (!Array.isArray(cmd.setlist) || cmd.setlist.length > 20) return fail("Too many aartis");
      // NOTE: A slug and a duration come from a connected device, so both are checked before they reach the shared clock.
      const valid = cmd.setlist.every((t) => typeof t?.slug === "string" && /^[a-z0-9-]{1,64}$/.test(t.slug) && Number.isFinite(t.durationMs) && t.durationMs >= 1000 && t.durationMs <= MAX_TRACK_MS);
      if (!valid) return fail("Invalid aarti list");
      const current = state.setlist[state.index]?.slug;
      const keep = current ? cmd.setlist.findIndex((t) => t.slug === current) : -1;
      if (state.status === "lobby" || keep === -1) {
        const status = state.status === "lobby" ? "lobby" : "paused";
        return bump({ setlist: cmd.setlist, index: 0, status, anchorServerMs: now, anchorMediaMs: 0 });
      }
      // The track being sung survives a reorder so playback is not interrupted.
      return bump({ setlist: cmd.setlist, index: keep, anchorServerMs: now, anchorMediaMs: Math.min(pos, dur) });
    }
    case "start":
      if (state.setlist.length === 0) return fail("Pick at least one aarti");
      return bump({ status: "playing", index: 0, anchorServerMs: now, anchorMediaMs: 0 });
    case "play":
      if (state.status === "lobby" || state.status === "ended") return fail("Nothing to resume");
      return bump({ status: "playing", anchorServerMs: now });
    case "pause":
      if (state.status !== "playing") return fail("Not playing");
      return bump({ status: "paused", anchorServerMs: now, anchorMediaMs: Math.min(pos, dur) });
    case "seek":
      if (state.status === "lobby") return fail("Start the pooja first");
      if (!Number.isFinite(cmd.ms)) return fail("Invalid position");
      return bump({ anchorServerMs: now, anchorMediaMs: Math.max(0, Math.min(cmd.ms, dur)), status: state.status === "ended" ? "paused" : state.status });
    case "rate": {
      if (!Number.isFinite(cmd.rate)) return fail("Invalid speed");
      const rate = Math.min(MAX_RATE, Math.max(MIN_RATE, cmd.rate));
      // NOTE: Re-anchoring at the current position keeps everyone on the same spot when the speed changes.
      return bump({ rate, anchorServerMs: now, anchorMediaMs: state.status === "playing" ? Math.min(pos, dur + TRACK_GAP_MS) : state.anchorMediaMs });
    }
    case "offset": {
      if (!Number.isFinite(cmd.ms)) return fail("Invalid timing");
      return bump({ offsetMs: Math.min(1000, Math.max(-1000, Math.round(cmd.ms))), offsetShared: cmd.shared === true });
    }
    case "guestpause":
      return bump({ guestPause: cmd.on === true });
    case "next":
    case "prev":
    case "goto": {
      if (state.status === "lobby") return fail("Start the pooja first");
      if (cmd.k === "goto" && !Number.isInteger(cmd.index)) return fail("Invalid position");
      let target = cmd.k === "next" ? state.index + 1 : cmd.k === "prev" ? (pos > 3000 ? state.index : state.index - 1) : cmd.index;
      target = Math.max(0, target);
      if (target >= state.setlist.length) return bump({ status: "ended", index: state.setlist.length - 1, anchorServerMs: now, anchorMediaMs: dur });
      const status = state.status === "paused" ? "paused" : "playing";
      return bump({ index: target, status, anchorServerMs: now, anchorMediaMs: 0 });
    }
  }
}

export function newRoom(code: string, hostId: string | null): RoomState {
  return { code, setlist: [], index: 0, status: "lobby", anchorServerMs: 0, anchorMediaMs: 0, hostId, coHosts: [], version: 0 };
}
