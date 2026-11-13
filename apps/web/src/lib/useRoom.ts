import { useCallback, useEffect, useRef, useState } from "react";
import { bestOffset, sampleFromPing, type ClientMsg, type ClockSample, type Command, type RoomState, type RosterRole, type ServerMsg } from "@aarti/shared";
import { deviceId } from "./device";

export type ConnStatus = "connecting" | "open" | "closed" | "missing";

export interface RoomConn {
  status: ConnStatus;
  room: RoomState | null;
  peers: number;
  roles: RosterRole[];
  me: string;
  isHost: boolean;
  isController: boolean;
  helperToken: string | null;
  error: string | null;
  serverNow: () => number;
  send: (cmd: Command) => void;
}

const PING_BURST = 8;
const PING_EVERY_MS = 30_000;

/** Connects to a room, keeps a measured clock offset to the server, and mirrors the shared state. */
export function useRoom(code: string): RoomConn {
  const me = useRef(deviceId()).current;
  const [status, setStatus] = useState<ConnStatus>("connecting");
  const [room, setRoom] = useState<RoomState | null>(null);
  const [peers, setPeers] = useState(0);
  const [roles, setRoles] = useState<RosterRole[]>([]);
  const [you, setYou] = useState(me);
  const [helperToken, setHelperToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const offset = useRef(0);
  const samples = useRef<ClockSample[]>([]);
  const ws = useRef<WebSocket | null>(null);

  useEffect(() => {
    let closed = false;
    let retry = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let pingTimer: ReturnType<typeof setInterval> | undefined;

    const sendRaw = (m: ClientMsg) => ws.current?.readyState === WebSocket.OPEN && ws.current.send(JSON.stringify(m));
    const ping = () => sendRaw({ t: "ping", c: Date.now() });

    const connect = () => {
      if (closed) return;
      const proto = location.protocol === "https:" ? "wss" : "ws";
      const socket = new WebSocket(`${proto}://${location.host}/ws/${code}`);
      ws.current = socket;

      socket.onopen = () => {
        retry = 0;
        setStatus("open");
        const url = new URL(location.href);
        const fromLink = url.searchParams.get("h");
        if (fromLink) {
          localStorage.setItem(`aarti-helper-${code}`, fromLink);
          url.searchParams.delete("h");
          history.replaceState(null, "", url.pathname);
        }
        sendRaw({
          t: "join",
          id: me,
          hostToken: localStorage.getItem(`aarti-host-${code}`) ?? undefined,
          helperToken: fromLink ?? localStorage.getItem(`aarti-helper-${code}`) ?? undefined,
        });
        // NOTE: A burst of pings right after joining finds a low-latency sample quickly, and a slow trickle keeps the offset fresh.
        for (let i = 0; i < PING_BURST; i++) setTimeout(ping, i * 200);
        pingTimer = setInterval(() => [0, 300, 600].forEach((d) => setTimeout(ping, d)), PING_EVERY_MS);
      };

      socket.onmessage = (ev) => {
        const m = JSON.parse(ev.data as string) as ServerMsg;
        switch (m.t) {
          case "welcome":
            // NOTE: The welcome timestamp ignores network delay, so it only seeds the offset until pings refine it.
            if (samples.current.length === 0) offset.current = m.now - Date.now();
            setRoom(m.state);
            setPeers(m.peers);
            setRoles(m.roles);
            setYou(m.you);
            setHelperToken(m.helperToken ?? null);
            break;
          case "pong": {
            samples.current = [...samples.current.slice(-15), sampleFromPing(m.c, Date.now(), m.s)];
            offset.current = bestOffset(samples.current);
            break;
          }
          case "state":
            setRoom((prev) => (prev && m.state.version < prev.version ? prev : m.state));
            break;
          case "peers":
            setPeers(m.n);
            setRoles(m.roles);
            break;
          case "error":
            setError(m.msg);
            setTimeout(() => setError(null), 4000);
            break;
        }
      };

      socket.onclose = () => {
        clearInterval(pingTimer);
        if (closed) return;
        setStatus("closed");
        retryTimer = setTimeout(connect, Math.min(8000, 500 * 2 ** retry++));
      };
    };

    fetch(`/api/room/${code}`).then((r) => {
      if (r.status === 404) setStatus("missing");
      else connect();
    }).catch(connect);

    return () => {
      closed = true;
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      ws.current?.close();
    };
  }, [code, me]);

  const send = useCallback((cmd: Command) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ t: "cmd", cmd } satisfies ClientMsg));
  }, []);
  const serverNow = useCallback(() => Date.now() + offset.current, []);

  // NOTE: The server confirms which id this device holds, because it replaces a claimed host id that has no token.
  const isHost = room?.hostId === you;
  const isController = isHost || (room?.coHosts.includes(you) ?? false);
  return { status, room, peers, roles, me: you, isHost, isController, helperToken, error, serverNow, send };
}
