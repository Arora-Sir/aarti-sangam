// Copies content/aartis and any local audio into apps/web/public so Vite and the Worker can serve them.
// Audio comes from media/*.mp3, which is git-ignored. A fork without audio still builds and shows lyrics.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "content", "aartis");
const out = join(root, "apps", "web", "public", "content");
const mediaSrc = join(root, "media");
const mediaOut = join(root, "apps", "web", "public", "media");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const aartis = [];
for (const slug of readdirSync(src).sort()) {
  const metaPath = join(src, slug, "meta.json");
  if (!existsSync(metaPath)) continue;
  mkdirSync(join(out, slug), { recursive: true });
  for (const f of ["meta.json", "lyrics.hi.txt", "lyrics.roman.txt", "timings.json"]) {
    if (existsSync(join(src, slug, f))) cpSync(join(src, slug, f), join(out, slug, f));
  }
  aartis.push(JSON.parse(readFileSync(metaPath, "utf8")));
}
console.log(`content: ${aartis.length} aartis`);

let hasAudio = false;
rmSync(mediaOut, { recursive: true, force: true });
const noAudio = process.argv.includes("--no-audio");
if (noAudio) {
  console.log("media: skipped (--no-audio), lyrics only");
} else if (existsSync(mediaSrc)) {
  mkdirSync(mediaOut, { recursive: true });
  let n = 0;
  for (const f of readdirSync(mediaSrc).filter((f) => f.endsWith(".mp3"))) {
    cpSync(join(mediaSrc, f), join(mediaOut, f));
    n++;
  }
  console.log(`media: ${n} files`);
  hasAudio = n > 0;
} else {
  console.log("media: none (lyrics only)");
}
// NOTE: The index records whether audio shipped, so a lyrics-only deployment hides the audio controls.
writeFileSync(join(out, "index.json"), JSON.stringify({ aartis, hasAudio }));

// NOTE: The Worker serves static files straight from the assets layer without running its code, so their security headers live in a generated _headers file.
const publicDir = join(root, "apps", "web", "public");
const csp = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; connect-src 'self' wss:; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const headers = [
  "/*",
  `  Content-Security-Policy: ${csp}`,
  "  X-Content-Type-Options: nosniff",
  "  X-Frame-Options: DENY",
  "  Referrer-Policy: no-referrer",
  "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()",
  "  Cross-Origin-Opener-Policy: same-origin",
  "  Strict-Transport-Security: max-age=31536000",
];
// NOTE: A private family site also asks search engines to skip it.
// NOTE: A public site welcomes search engines, keeps them off the API and media paths, and lists its page when --site=https://host is given.
const site = process.argv.find((a) => a.startsWith("--site="))?.slice(7).replace(/\/$/, "");
if (process.argv.includes("--noindex")) {
  writeFileSync(join(publicDir, "robots.txt"), ["User-agent: *", "Disallow: /", ""].join("\n"));
  rmSync(join(publicDir, "sitemap.xml"), { force: true });
  headers.push("  X-Robots-Tag: noindex, nofollow");
  console.log("search engines: asked to skip this site (--noindex)");
} else {
  const robots = ["User-agent: *", "Allow: /", "Disallow: /api/", "Disallow: /media/"];
  if (site) {
    robots.push("", `Sitemap: ${site}/sitemap.xml`);
    writeFileSync(join(publicDir, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${site}/</loc></url>\n</urlset>\n`);
  } else {
    rmSync(join(publicDir, "sitemap.xml"), { force: true });
  }
  writeFileSync(join(publicDir, "robots.txt"), [...robots, ""].join("\n"));
  console.log(site ? `search engines: welcome, sitemap for ${site}` : "search engines: welcome, no sitemap (no --site)");
}
writeFileSync(join(publicDir, "_headers"), [...headers, ""].join("\n"));
