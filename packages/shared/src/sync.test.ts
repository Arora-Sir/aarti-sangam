import { describe, expect, it } from "vitest";
import {
  activeLine,
  applyCommand,
  bestOffset,
  driftAction,
  newRoom,
  nextAdvanceAt,
  positionMs,
  sampleFromPing,
  type RoomState,
} from "./index";

const tracks = [
  { slug: "a", durationMs: 100_000 },
  { slug: "b", durationMs: 60_000 },
];

function lobby(): RoomState {
  return newRoom("ABCD", "host");
}

function apply(s: RoomState, cmd: Parameters<typeof applyCommand>[1], actor: string, now: number): RoomState {
  const r = applyCommand(s, cmd, actor, now);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

describe("clock", () => {
  it("recovers the offset from a symmetric round trip", () => {
    // Client clock is 5000 ms behind the server. One way takes 40 ms.
    const sentAt = 1000;
    const serverMs = 1040 + 5000;
    const receivedAt = 1080;
    const s = sampleFromPing(sentAt, receivedAt, serverMs);
    expect(s.rtt).toBe(80);
    expect(s.offset).toBeCloseTo(5000, 5);
  });

  it("trusts the lowest round trip", () => {
    expect(bestOffset([{ rtt: 200, offset: 4900 }, { rtt: 30, offset: 5000 }, { rtt: 90, offset: 5100 }])).toBe(5000);
  });

  it("keeps simulated clients within 150 ms of each other despite skew and jitter", () => {
    const serverNow = 1_000_000;
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const state = { status: "playing" as const, anchorServerMs: serverNow - 20_000, anchorMediaMs: 0 };
    const positions = Array.from({ length: 20 }, () => {
      const skew = Math.round((rand() - 0.5) * 20_000);
      const samples = Array.from({ length: 8 }, () => {
        const up = 20 + rand() * 120;
        const down = 20 + rand() * 120;
        const sentAt = serverNow + skew - 5000;
        const serverAtReply = sentAt - skew + up;
        return sampleFromPing(sentAt, sentAt + up + down, serverAtReply);
      });
      const clientNow = serverNow + skew;
      return positionMs(state, clientNow + bestOffset(samples));
    });
    expect(Math.max(...positions) - Math.min(...positions)).toBeLessThan(150);
  });
});

describe("lines and drift", () => {
  const starts = [1000, 5000, 9000];
  it("finds the active line", () => {
    expect(activeLine(starts, 0)).toBe(-1);
    expect(activeLine(starts, 1000)).toBe(0);
    expect(activeLine(starts, 8999)).toBe(1);
    expect(activeLine(starts, 99999)).toBe(2);
  });

  it("runs the clock faster and hands over sooner at a higher rate", () => {
  const base = { ...newRoom("ABCDE", "h"), setlist: [{ slug: "a", durationMs: 60_000 }], status: "playing" as const, hostId: "h", anchorServerMs: 1000, anchorMediaMs: 0 };
  const fast = applyCommand(base, { k: "rate", rate: 4 }, "h", 11_000);
  expect(fast.ok && fast.state.anchorMediaMs).toBe(10_000);
  if (!fast.ok) return;
  expect(positionMs(fast.state, 16_000)).toBe(30_000);
  expect(nextAdvanceAt(fast.state)).toBe(11_000 + (64_000 - 10_000) / 4);
  expect(applyCommand(base, { k: "rate", rate: 999 }, "h", 2000).ok).toBe(true);
  expect(applyCommand(base, { k: "rate", rate: 2 }, "guest", 2000).ok).toBe(false);
});

it("lets the host share a lyrics offset and keeps guests out", () => {
  const base = { ...newRoom("ABCDE", "h"), setlist: [{ slug: "a", durationMs: 60_000 }], status: "playing" as const, hostId: "h" };
  const on = applyCommand(base, { k: "offset", ms: 5000, shared: true }, "h", 0);
  expect(on.ok && [on.state.offsetMs, on.state.offsetShared]).toEqual([1000, true]);
  const off = applyCommand(base, { k: "offset", ms: -150, shared: false }, "h", 0);
  expect(off.ok && [off.state.offsetMs, off.state.offsetShared]).toEqual([-150, false]);
  expect(applyCommand(base, { k: "offset", ms: 100, shared: true }, "guest", 0).ok).toBe(false);
});

it("ignores small drift, nudges rate for medium, seeks for large", () => {
    expect(driftAction(100)).toEqual({ kind: "none" });
    expect(driftAction(200)).toEqual({ kind: "rate", rate: 0.985 });
    expect(driftAction(-200)).toEqual({ kind: "rate", rate: 1.015 });
    expect(driftAction(-700)).toEqual({ kind: "seek" });
    expect(driftAction(100, true)).toEqual({ kind: "rate", rate: 0.985 });
    expect(driftAction(40, true)).toEqual({ kind: "none" });
  });
});

describe("room state machine", () => {
  it("rejects commands from guests", () => {
    const r = applyCommand(lobby(), { k: "start" }, "guest", 0);
    expect(r.ok).toBe(false);
  });

  it("starts, pauses at the right position and resumes", () => {
    let s = apply(lobby(), { k: "setlist", setlist: tracks }, "host", 0);
    s = apply(s, { k: "start" }, "host", 1000);
    expect(positionMs(s, 4000)).toBe(3000);
    s = apply(s, { k: "pause" }, "host", 4000);
    expect(s.anchorMediaMs).toBe(3000);
    expect(positionMs(s, 99_000)).toBe(3000);
    s = apply(s, { k: "play" }, "host", 10_000);
    expect(positionMs(s, 12_000)).toBe(5000);
  });

  it("keeps the current track when the setlist is reordered during playback", () => {
    let s = apply(lobby(), { k: "setlist", setlist: tracks }, "host", 0);
    s = apply(s, { k: "start" }, "host", 0);
    s = apply(s, { k: "setlist", setlist: [tracks[1]!, tracks[0]!] }, "host", 10_000);
    expect(s.index).toBe(1);
    expect(positionMs(s, 10_000)).toBe(10_000);
  });

  it("schedules the hand over after the track plus the gap and ends after the last track", () => {
    let s = apply(lobby(), { k: "setlist", setlist: tracks }, "host", 0);
    s = apply(s, { k: "start" }, "host", 0);
    expect(nextAdvanceAt(s)).toBe(100_000 + 4000);
    s = apply(s, { k: "next" }, "system", 104_000);
    expect(s.index).toBe(1);
    s = apply(s, { k: "next" }, "system", 170_000);
    expect(s.status).toBe("ended");
  });

  it("lets helpers control playback but not guests", () => {
    let s = apply(lobby(), { k: "setlist", setlist: tracks }, "host", 0);
    s = { ...s, coHosts: ["helper"] };
    expect(applyCommand(s, { k: "start" }, "guest", 0).ok).toBe(false);
    s = apply(s, { k: "start" }, "helper", 0);
    expect(s.status).toBe("playing");
  });

  it("prev restarts the track after three seconds and goes back before that", () => {
    let s = apply(lobby(), { k: "setlist", setlist: tracks }, "host", 0);
    s = apply(s, { k: "start" }, "host", 0);
    s = apply(s, { k: "next" }, "host", 1000);
    s = apply(s, { k: "prev" }, "host", 9000);
    expect(s.index).toBe(1);
    s = apply(s, { k: "prev" }, "host", 10_000);
    expect(s.index).toBe(0);
  });
});

describe("input checks", () => {
  const bad = (setlist: unknown) => applyCommand(lobby(), { k: "setlist", setlist } as never, "host", 0);

  it("rejects a setlist with an odd slug or duration", () => {
    expect(bad([{ slug: "../x", durationMs: 60_000 }]).ok).toBe(false);
    expect(bad([{ slug: "a", durationMs: Number.NaN }]).ok).toBe(false);
    expect(bad([{ slug: "a", durationMs: 99_999_999_999 }]).ok).toBe(false);
    expect(bad("nope").ok).toBe(false);
  });

  it("rejects a seek or goto that is not a number", () => {
    let s = apply(lobby(), { k: "setlist", setlist: tracks }, "host", 0);
    s = apply(s, { k: "start" }, "host", 0);
    expect(applyCommand(s, { k: "seek", ms: Number.NaN }, "host", 10).ok).toBe(false);
    expect(applyCommand(s, { k: "goto", index: 1.5 }, "host", 10).ok).toBe(false);
  });
});

describe("long tracks", () => {
  it("accepts a three hour recording", () => {
    const r = applyCommand(lobby(), { k: "setlist", setlist: [{ slug: "long-one", durationMs: 3 * 60 * 60 * 1000 }] }, "host", 0);
    expect(r.ok).toBe(true);
  });
});

describe("guests pausing the room", () => {
  const playing = () => {
    let s = apply(lobby(), { k: "setlist", setlist: tracks }, "host", 0);
    s = apply(s, { k: "start" }, "host", 0);
    return s;
  };

  it("lets a guest pause and resume only when the host allows it", () => {
    const s = playing();
    expect(applyCommand(s, { k: "pause" }, "guest", 1000).ok).toBe(false);
    const allowed = apply(s, { k: "guestpause", on: true }, "host", 500);
    const paused = applyCommand(allowed, { k: "pause" }, "guest", 1000);
    expect(paused.ok && paused.state.status).toBe("paused");
    if (!paused.ok) return;
    const resumed = applyCommand(paused.state, { k: "play" }, "guest", 2000);
    expect(resumed.ok && resumed.state.status).toBe("playing");
  });

  it("keeps skip, seek and speed with the host even when guests may pause", () => {
    const allowed = apply(playing(), { k: "guestpause", on: true }, "host", 500);
    for (const cmd of [{ k: "next" }, { k: "prev" }, { k: "seek", ms: 5000 }, { k: "rate", rate: 2 }, { k: "goto", index: 1 }, { k: "guestpause", on: false }] as const) {
      expect(applyCommand(allowed, cmd, "guest", 1000).ok).toBe(false);
    }
  });
});

describe("guest pause setting", () => {
  it("lets the host switch it and keeps guests out", () => {
    const on = applyCommand(lobby(), { k: "guestpause", on: true }, "host", 0);
    expect(on.ok && on.state.guestPause).toBe(true);
    expect(applyCommand(lobby(), { k: "guestpause", on: true }, "guest", 0).ok).toBe(false);
  });
});
