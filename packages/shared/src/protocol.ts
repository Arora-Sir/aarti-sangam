// Wire protocol shared by the browser and the room Durable Object.
// NOTE: Every timestamp named *ServerMs is on the server clock and every *MediaMs is a position inside the current track.

// NOTE: The roster carries roles only. Device ids stay on the server because the id is what proves who the host is.
export type RosterRole = "host" | "helper" | "guest";

export type Status = "lobby" | "playing" | "paused" | "ended";

export interface Track {
  slug: string;
  durationMs: number;
}

export interface RoomState {
  code: string;
  setlist: Track[];
  index: number;
  status: Status;
  // NOTE: Position is anchorMediaMs plus the server time elapsed since anchorServerMs while status is playing.
  anchorServerMs: number;
  anchorMediaMs: number;
  hostId: string | null;
  coHosts: string[];
  version: number;
  // NOTE: Playback speed. Absent in rooms created before speed existed, which means 1.
  rate?: number;
  // NOTE: When the host shares lyrics timing, every device uses offsetMs instead of its own preference.
  offsetShared?: boolean;
  offsetMs?: number;
  // NOTE: When the host allows it, a guest can pause the audio on their own phone from the lock screen or notification shade. Otherwise the audio restarts in step.
  guestPause?: boolean;
}

export type Command =
  | { k: "setlist"; setlist: Track[] }
  | { k: "start" }
  | { k: "play" }
  | { k: "pause" }
  | { k: "seek"; ms: number }
  | { k: "next" }
  | { k: "prev" }
  | { k: "goto"; index: number }
  | { k: "rate"; rate: number }
  | { k: "offset"; ms: number; shared: boolean }
  | { k: "guestpause"; on: boolean };

export type ClientMsg =
  | { t: "join"; id: string; hostToken?: string; helperToken?: string }
  | { t: "ping"; c: number }
  | { t: "cmd"; cmd: Command };

export type ServerMsg =
  // helperToken is sent to the host only, who can share it so a relative can control playback too.
  | { t: "welcome"; you: string; state: RoomState; now: number; peers: number; roles: RosterRole[]; helperToken?: string }
  | { t: "pong"; c: number; s: number }
  | { t: "state"; state: RoomState; now: number }
  | { t: "peers"; n: number; roles: RosterRole[] }
  | { t: "error"; msg: string };

/** Silence between the end of one aarti and the start of the next. */
export const TRACK_GAP_MS = 4000;
/** Longest single track a room accepts. It matches the idle expiry, so a very long recording still fits. */
export const MAX_TRACK_MS = 12 * 60 * 60 * 1000;

// NOTE: Playback speed is for checking lyric timing by ear and for slow reading practice.
export const MAX_RATE = 4;
export const MIN_RATE = 0.5;
