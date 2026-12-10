import { DurableObject } from "cloudflare:workers";
import type { Guard } from "./guard";
import {
  applyCommand,
  newRoom,
  nextAdvanceAt,
  type ClientMsg,
  type Command,
  type RoomState,
  type RosterRole,
  type ServerMsg,
} from "@aarti/shared";

export interface Env {
  ROOMS: DurableObjectNamespace<RoomDO>;
  /** Per client counters for lockouts and rate limits. */
  GUARD: DurableObjectNamespace<Guard>;
  ASSETS: Fetcher;
  /** When set, creating a room needs this passcode. Joining a room never does. */
  FAMILY_PASSCODE?: string;
  PASSCODE_HINT?: string;
}

interface Secrets {
  hostToken: string;
  helperToken: string;
}

interface Attachment {
  id: string | null;
}

const IDLE_EXPIRY_MS = 12 * 60 * 60 * 1000;
const MAX_MESSAGE_BYTES = 8 * 1024;
// NOTE: A family room has a few dozen phones at most, so these caps are generous for real use and stop a flood.
const MAX_SOCKETS = 80;
const BURST_WINDOW_MS = 5_000;
const BURST_DROP = 40;
const BURST_CLOSE = 120;

const COMMAND_KINDS = new Set(["setlist", "start", "play", "pause", "seek", "next", "prev", "goto", "rate", "offset", "guestpause"]);

function parse(raw: string | ArrayBuffer): ClientMsg | null {
  if (typeof raw !== "string" || raw.length > MAX_MESSAGE_BYTES) return null;
  try {
    const m = JSON.parse(raw) as ClientMsg;
    if (m.t === "join" && typeof m.id === "string" && m.id.length <= 64) return m;
    if (m.t === "ping" && typeof m.c === "number") return m;
    if (m.t === "cmd" && COMMAND_KINDS.has((m.cmd as Command | undefined)?.k ?? "")) return m;
  } catch {
    // NOTE: Malformed JSON is dropped silently because there is nothing useful to tell the sender.
  }
  return null;
}

/** One room. State lives in SQLite-backed storage so it survives hibernation and eviction. */
export class RoomDO extends DurableObject<Env> {
  private async load(): Promise<RoomState | undefined> {
    return this.ctx.storage.get<RoomState>("state");
  }

  private send(ws: WebSocket, msg: ServerMsg) {
    ws.send(JSON.stringify(msg));
  }

  /** Who is connected, by role. The socket that is closing is left out. */
  private roles(state: RoomState, exclude?: WebSocket): RosterRole[] {
    const out: RosterRole[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const id = (ws.deserializeAttachment() as Attachment | null)?.id;
      if (!id) continue;
      out.push(id === state.hostId ? "host" : state.coHosts.includes(id) ? "helper" : "guest");
    }
    return out;
  }

  private broadcast(msg: ServerMsg) {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) ws.send(data);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/init" && req.method === "POST") {
      const { code, hostToken } = (await req.json()) as { code: string; hostToken: string };
      await this.ctx.storage.put("state", newRoom(code, null));
      await this.ctx.storage.put<Secrets>("secrets", { hostToken, helperToken: crypto.randomUUID() });
      await this.ctx.storage.put("lastActive", Date.now());
      await this.reschedule();
      return new Response("ok");
    }
    if (url.pathname === "/exists") return new Response((await this.load()) ? "1" : "0");
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected websocket", { status: 426 });
    if (!(await this.load())) return new Response("Room not found", { status: 404 });
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) return new Response("Room is full", { status: 503 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id: null } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  // NOTE: Message counts live in memory per socket. A hibernation resets them, which is harmless because a flood keeps the room awake.
  private bursts = new Map<WebSocket, { start: number; n: number }>();

  /** True when this socket is sending faster than any real client would. A long flood closes the socket. */
  private flooding(ws: WebSocket, now: number): boolean {
    let b = this.bursts.get(ws);
    if (!b || now - b.start >= BURST_WINDOW_MS) {
      b = { start: now, n: 0 };
      this.bursts.set(ws, b);
    }
    b.n++;
    if (b.n > BURST_CLOSE) {
      ws.close(1008, "Too many messages");
      this.bursts.delete(ws);
      return true;
    }
    return b.n > BURST_DROP;
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (this.flooding(ws, Date.now())) return;
    const msg = parse(raw);
    if (!msg) return;
    if (msg.t === "ping") return this.send(ws, { t: "pong", c: msg.c, s: Date.now() });
    let state = await this.load();
    if (!state) return;
    const att = (ws.deserializeAttachment() as Attachment | null) ?? { id: null };
    const now = Date.now();

    if (msg.t === "join") {
      const secrets = (await this.ctx.storage.get<Secrets>("secrets")) as Secrets;
      const isHost = msg.hostToken !== undefined && msg.hostToken === secrets.hostToken;
      const isHelper = msg.helperToken !== undefined && msg.helperToken === secrets.helperToken;
      // NOTE: The host and helper ids are public inside the room state, so an id alone must never grant control. Without a valid token a claimed privileged id is replaced by a throwaway guest id.
      let id = msg.id;
      if (!isHost && !isHelper && (id === state.hostId || state.coHosts.includes(id))) id = `guest-${crypto.randomUUID()}`;
      ws.serializeAttachment({ id } satisfies Attachment);
      if (isHost && state.hostId !== id) state = { ...state, hostId: id, version: state.version + 1 };
      if (isHelper && !state.coHosts.includes(id)) state = { ...state, coHosts: [...state.coHosts, id], version: state.version + 1 };
      await this.ctx.storage.put("state", state);
      const roles = this.roles(state);
      this.send(ws, { t: "welcome", you: id, state, now, peers: roles.length, roles, helperToken: isHost ? secrets.helperToken : undefined });
      this.broadcast({ t: "peers", n: roles.length, roles });
      if (isHost || isHelper) this.broadcast({ t: "state", state, now });
    } else if (att.id) {
      const result = applyCommand(state, msg.cmd, att.id, now);
      if (!result.ok) return this.send(ws, { t: "error", msg: result.error });
      await this.ctx.storage.put("state", result.state);
      this.broadcast({ t: "state", state: result.state, now });
    }
    await this.ctx.storage.put("lastActive", now);
    await this.reschedule();
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.bursts.delete(ws);
    const state = await this.load();
    if (!state) return;
    // NOTE: getWebSockets still lists the closing socket inside this handler, so it is excluded from the roster.
    const roles = this.roles(state, ws);
    this.broadcast({ t: "peers", n: roles.length, roles });
  }

  /** Wake at the next track hand over or at idle expiry, whichever comes first. */
  private async reschedule(): Promise<void> {
    const state = await this.load();
    if (!state) return;
    const lastActive = (await this.ctx.storage.get<number>("lastActive")) ?? Date.now();
    const advanceAt = nextAdvanceAt(state);
    const at = Math.min(advanceAt ?? Infinity, lastActive + IDLE_EXPIRY_MS);
    await this.ctx.storage.setAlarm(at);
  }

  async alarm(): Promise<void> {
    const state = await this.load();
    if (!state) return;
    const now = Date.now();
    const lastActive = (await this.ctx.storage.get<number>("lastActive")) ?? now;
    if (now - lastActive >= IDLE_EXPIRY_MS) {
      await this.ctx.storage.deleteAll();
      return;
    }
    const due = nextAdvanceAt(state);
    if (due !== null && now >= due) {
      const result = applyCommand(state, { k: "next" }, "system", due);
      if (result.ok) {
        await this.ctx.storage.put("state", result.state);
        this.broadcast({ t: "state", state: result.state, now });
      }
    }
    await this.reschedule();
  }
}
