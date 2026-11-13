import { DurableObject } from "cloudflare:workers";
import {
  applyCommand,
  newRoom,
  nextAdvanceAt,
  type ClientMsg,
  type Command,
  type RoomState,
  type ServerMsg,
} from "@aarti/shared";

export interface Env {
  ROOMS: DurableObjectNamespace<RoomDO>;
  ASSETS: Fetcher;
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

const COMMAND_KINDS = new Set(["setlist", "start", "play", "pause", "seek", "next", "prev", "goto", "rate"]);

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
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id: null } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const msg = parse(raw);
    if (!msg) return;
    if (msg.t === "ping") return this.send(ws, { t: "pong", c: msg.c, s: Date.now() });
    let state = await this.load();
    if (!state) return;
    const att = (ws.deserializeAttachment() as Attachment | null) ?? { id: null };
    const now = Date.now();

    if (msg.t === "join") {
      const secrets = (await this.ctx.storage.get<Secrets>("secrets")) as Secrets;
      ws.serializeAttachment({ id: msg.id } satisfies Attachment);
      const isHost = msg.hostToken !== undefined && msg.hostToken === secrets.hostToken;
      const isHelper = msg.helperToken !== undefined && msg.helperToken === secrets.helperToken;
      if (isHost && state.hostId !== msg.id) state = { ...state, hostId: msg.id, version: state.version + 1 };
      if (isHelper && !state.coHosts.includes(msg.id)) state = { ...state, coHosts: [...state.coHosts, msg.id], version: state.version + 1 };
      await this.ctx.storage.put("state", state);
      this.send(ws, { t: "welcome", you: msg.id, state, now, peers: this.ctx.getWebSockets().length, helperToken: isHost ? secrets.helperToken : undefined });
      this.broadcast({ t: "peers", n: this.ctx.getWebSockets().length });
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

  async webSocketClose(): Promise<void> {
    // NOTE: getWebSockets still lists the closing socket inside this handler, so the count is reduced by one.
    this.broadcast({ t: "peers", n: Math.max(0, this.ctx.getWebSockets().length - 1) });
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
