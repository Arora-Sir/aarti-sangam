import type { AartiContent, AartiMeta, ContentIndex, LineTiming } from "@aarti/shared";

const cache = new Map<string, Promise<AartiContent>>();

export const loadIndex = (): Promise<ContentIndex> =>
  fetch("/content/index.json").then((r) => {
    if (!r.ok) throw new Error("Content index missing. Run pnpm sync-content.");
    return r.json() as Promise<ContentIndex>;
  });

const lines = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);

export function loadAarti(meta: AartiMeta): Promise<AartiContent> {
  let hit = cache.get(meta.slug);
  if (!hit) {
    const base = `/content/${meta.slug}`;
    hit = Promise.all([
      fetch(`${base}/lyrics.hi.txt`).then((r) => r.text()),
      fetch(`${base}/lyrics.roman.txt`).then((r) => (r.ok ? r.text() : "")),
      fetch(`${base}/timings.json`).then((r) => r.json() as Promise<{ lines: LineTiming[] }>),
    ]).then(([hi, roman, t]) => ({ meta, lines: lines(hi), roman: lines(roman), timings: t.lines }));
    cache.set(meta.slug, hit);
  }
  return hit;
}

/** Track length for scheduling. Falls back to the last timed line when ffprobe was unavailable at build time. */
export const durationOf = (m: AartiMeta, timings?: LineTiming[]): number =>
  m.durationMs ?? Math.round(((timings?.at(-1)?.e ?? 300) + 8) * 1000);
