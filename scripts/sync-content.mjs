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

// NOTE: A private family site asks search engines to skip it. The Worker serves these static files straight from the assets layer.
const publicDir = join(root, "apps", "web", "public");
if (process.argv.includes("--noindex")) {
  writeFileSync(join(publicDir, "robots.txt"), ["User-agent: *", "Disallow: /", ""].join("\n"));
  writeFileSync(join(publicDir, "_headers"), ["/*", "  X-Robots-Tag: noindex, nofollow", ""].join("\n"));
  console.log("search engines: asked to skip this site (--noindex)");
} else {
  rmSync(join(publicDir, "robots.txt"), { force: true });
  rmSync(join(publicDir, "_headers"), { force: true });
}
