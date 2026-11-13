// Wire protocol shared by the browser and the room Durable Object.
// NOTE: Every timestamp named *ServerMs is on the server clock and every *MediaMs is a position inside the current track.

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
  | { k: "rate"; rate: number };

export type ClientMsg =
  | { t: "join"; id: string; hostToken?: string; helperToken?: string }
  | { t: "ping"; c: number }
  | { t: "cmd"; cmd: Command };

export type ServerMsg =
  // helperToken is sent to the host only, who can share it so a relative can control playback too.
  | { t: "welcome"; you: string; state: RoomState; now: number; peers: number; helperToken?: string }
  | { t: "pong"; c: number; s: number }
  | { t: "state"; state: RoomState; now: number }
  | { t: "peers"; n: number }
  | { t: "error"; msg: string };

/** Silence between the end of one aarti and the start of the next. */
export const TRACK_GAP_MS = 4000;

// NOTE: Fast playback is for checking lyric timing by ear. Set this to 2 for the public release.
export const MAX_RATE = 10;
export const MIN_RATE = 0.5;
