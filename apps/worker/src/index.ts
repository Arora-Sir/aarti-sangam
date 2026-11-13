import { RoomDO, type Env } from "./room";

export { RoomDO };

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

/** Compares two strings without leaking where they differ. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const stubFor = (code: string) => env.ROOMS.get(env.ROOMS.idFromName(code));

    if (url.pathname === "/api/config") return json({ passcode: !!env.FAMILY_PASSCODE });

    if (url.pathname === "/api/room" && req.method === "POST") {
      if (env.FAMILY_PASSCODE && !same(req.headers.get("x-passcode") ?? "", env.FAMILY_PASSCODE)) return json({ error: "passcode" }, 401);
      const code = makeCode();
      const hostToken = crypto.randomUUID();
      await stubFor(code).fetch("https://room/init", { method: "POST", body: JSON.stringify({ code, hostToken }) });
      return json({ code, hostToken });
    }

    const exists = url.pathname.match(/^\/api\/room\/([A-Z2-9]{5})$/);
    if (exists) {
      const found = (await (await stubFor(exists[1] as string).fetch("https://room/exists")).text()) === "1";
      return json({ exists: found }, found ? 200 : 404);
    }

    const ws = url.pathname.match(/^\/ws\/([A-Z2-9]{5})$/);
    if (ws) return stubFor(ws[1] as string).fetch(req);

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
  },
} satisfies ExportedHandler<Env>;
