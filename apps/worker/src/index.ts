import { CREATE_POLICY, PASSCODE_POLICY, PROBE_POLICY, clientKey } from "@aarti/shared";
import { Guard, ask } from "./guard";
import { RoomDO, type Env } from "./room";

export { Guard, RoomDO };

// NOTE: The alphabet drops 0, O, 1, I and L so a code read aloud across a room is hard to mistype.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_RE = /^[A-Z2-9]{5}$/;

function makeCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/**
 * Serves an mp3 from static assets with byte-range support.
 * NOTE: iOS Safari refuses to play audio unless the server answers Range requests with 206, and the asset binding may ignore them.
 */
async function serveMedia(req: Request, env: Env, url: URL): Promise<Response> {
  const asset = await env.ASSETS.fetch(new Request(new URL(url.pathname, url.origin)));
  if (!asset.ok) return asset;
  // NOTE: A lyrics-only build has no audio, and the single page app fallback would answer with index.html. Anything that is not audio is a plain 404.
  if (!(asset.headers.get("content-type") ?? "").startsWith("audio/")) return new Response("Not found", { status: 404 });
  const headers = new Headers({ "content-type": "audio/mpeg", "accept-ranges": "bytes", "cache-control": "private, max-age=3600" });
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (!m || (m[1] === "" && m[2] === "")) return new Response(asset.body, { headers });

  const buf = await asset.arrayBuffer();
  const size = buf.byteLength;
  const start = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
  const end = m[1] !== "" && m[2] !== "" ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) return new Response("Range not satisfiable", { status: 416, headers: { "content-range": `bytes */${size}` } });
  headers.set("content-range", `bytes ${start}-${end}/${size}`);
  headers.set("content-length", String(end - start + 1));
  return new Response(buf.slice(start, end + 1), { status: 206, headers });
}

/** Compares two secrets by their SHA-256 digests, so neither the content nor the length of the real one shows in the timing. */
async function same(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const ax = new Uint8Array(x);
  const by = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < ax.length; i++) diff |= (ax[i] as number) ^ (by[i] as number);
  return diff === 0;
}

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...extra } });

const tooMany = (retryAfterSec: number) => json({ error: "rate", retryAfterSec }, 429, { "retry-after": String(retryAfterSec) });

// NOTE: The page loads only its own scripts, styles, fonts and media. Sockets may go to any wss host because older Safari does not count wss as same origin.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; connect-src 'self' wss:; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** Adds the security headers to every ordinary response. A socket upgrade is returned untouched. */
function secure(res: Response): Response {
  if (res.status === 101) return res;
  const out = new Response(res.body, res);
  out.headers.set("content-security-policy", CSP);
  out.headers.set("x-content-type-options", "nosniff");
  out.headers.set("x-frame-options", "DENY");
  out.headers.set("referrer-policy", "no-referrer");
  out.headers.set("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=()");
  out.headers.set("cross-origin-opener-policy", "same-origin");
  out.headers.set("strict-transport-security", "max-age=31536000");
  return out;
}

/** A browser always sends Origin on a socket and on a cross site POST. Anything that names another site is refused. */
function foreignOrigin(req: Request, url: URL): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== url.host;
  } catch {
    return true;
  }
}

async function route(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const stubFor = (code: string) => env.ROOMS.get(env.ROOMS.idFromName(code));
  // NOTE: The key is the connecting address, so a private window, cleared storage or another browser does not reset a lockout.
  const client = clientKey(req.headers.get("cf-connecting-ip") ?? (url.hostname === "localhost" ? "local" : null));

  // NOTE: The hint is a deployment setting, so no family detail lives in the source code.
  if (url.pathname === "/api/config") return json({ passcode: !!env.FAMILY_PASSCODE, hint: env.PASSCODE_HINT ?? "" });

  if (url.pathname === "/api/room" && req.method === "POST") {
    if (foreignOrigin(req, url)) return json({ error: "origin" }, 403);
    if (env.FAMILY_PASSCODE) {
      const lock = await ask(env, "pw", client, "peek", PASSCODE_POLICY);
      if (!lock.allowed) return tooMany(lock.retryAfterSec);
      const given = req.headers.get("x-passcode") ?? "";
      if (given.length > 200 || !(await same(given, env.FAMILY_PASSCODE))) {
        const miss = await ask(env, "pw", client, "hit", PASSCODE_POLICY);
        return miss.allowed ? json({ error: "passcode" }, 401) : tooMany(miss.retryAfterSec);
      }
    }
    const made = await ask(env, "make", client, "hit", CREATE_POLICY);
    if (!made.allowed) return tooMany(made.retryAfterSec);
    const code = makeCode();
    const hostToken = crypto.randomUUID();
    await stubFor(code).fetch("https://room/init", { method: "POST", body: JSON.stringify({ code, hostToken }) });
    return json({ code, hostToken });
  }

  const exists = url.pathname.match(/^\/api\/room\/([A-Z2-9]{5})$/);
  const ws = url.pathname.match(/^\/ws\/([A-Z2-9]{5})$/);
  if (exists || ws) {
    // NOTE: Looking up a code and joining a socket are the two ways to test a guess, so both share one limit per client.
    // NOTE: Only a code that names no room counts against the limit. A phone that reconnects to a live room is never slowed down, however often it does.
    const probe = await ask(env, "probe", client, "peek", PROBE_POLICY);
    if (!probe.allowed) return tooMany(probe.retryAfterSec);
  }
  if (exists) {
    const found = (await (await stubFor(exists[1] as string).fetch("https://room/exists")).text()) === "1";
    if (!found) await ask(env, "probe", client, "hit", PROBE_POLICY);
    return json({ exists: found }, found ? 200 : 404);
  }
  if (ws) {
    if (foreignOrigin(req, url)) return new Response("Forbidden", { status: 403 });
    const res = await stubFor(ws[1] as string).fetch(req);
    if (res.status === 404) await ask(env, "probe", client, "hit", PROBE_POLICY);
    return res;
  }

  if (url.pathname.startsWith("/media/")) {
    // NOTE: Audio is only served while a live room code accompanies the request, which keeps the files off the open web.
    // NOTE: Local development skips the gate so the timing studio can play audio without a room. A deployed Worker never sees these hostnames.
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    const code = (url.searchParams.get("room") ?? "").toUpperCase();
    if (!local) {
      if (!CODE_RE.test(code)) return new Response("Forbidden", { status: 403 });
      const found = (await (await stubFor(code).fetch("https://room/exists")).text()) === "1";
      if (!found) return new Response("Forbidden", { status: 403 });
    }
    return serveMedia(req, env, url);
  }

  return env.ASSETS.fetch(req);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    return secure(await route(req, env));
  },
} satisfies ExportedHandler<Env>;
