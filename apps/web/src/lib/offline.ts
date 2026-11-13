import { useCallback, useEffect, useState } from "react";

const CACHE = "aarti-audio";
// NOTE: Files a person adds from their own phone live in a separate cache, so Remove saved audio never deletes them.
const OWN = "aarti-own-audio";
const keyFor = (slug: string) => `/media/${slug}.mp3`;

/**
 * Saved audio plays from a blob URL instead of the network.
 * NOTE: A service worker cannot replay cached audio because Cache.put refuses the 206 partial responses an audio element asks for.
 * NOTE: Storing the whole file and handing the element a blob URL avoids range requests entirely.
 */
export async function savedAudioUrl(slug: string): Promise<string | null> {
  if (!("caches" in window)) return null;
  const hit = (await (await caches.open(OWN)).match(keyFor(slug))) ?? (await (await caches.open(CACHE)).match(keyFor(slug)));
  return hit ? URL.createObjectURL(await hit.blob()) : null;
}

/** Stores a file the person chose on this device. It never leaves the device. */
export async function importAudio(slug: string, file: File): Promise<void> {
  await (await caches.open(OWN)).put(keyFor(slug), new Response(file, { headers: { "content-type": file.type || "audio/mpeg" } }));
}

export async function removeImported(slug: string): Promise<void> {
  await (await caches.open(OWN)).delete(keyFor(slug));
}

async function slugsIn(name: string): Promise<string[]> {
  if (!("caches" in window)) return [];
  const keys = await (await caches.open(name)).keys();
  return keys.map((r) => /\/media\/(.+)\.mp3$/.exec(new URL(r.url).pathname)?.[1]).filter((s): s is string => !!s);
}

/** Slugs that have audio on this device, from either cache. */
export function useLocalAudio() {
  const [slugs, setSlugs] = useState<string[]>([]);
  const [own, setOwn] = useState<string[]>([]);
  const refresh = useCallback(async () => {
    const [a, b] = await Promise.all([slugsIn(OWN), slugsIn(CACHE)]);
    setOwn(a);
    setSlugs([...new Set([...a, ...b])].sort());
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { slugs, own, refresh };
}

export function useOfflineAudio(slugs: string[], code: string) {
  const [saved, setSaved] = useState<string[]>([]);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const wanted = slugs.join(",");

  const refresh = useCallback(async () => {
    if (!("caches" in window)) return;
    const cache = await caches.open(CACHE);
    const keys = (await cache.keys()).map((r) => new URL(r.url).pathname);
    setSaved(slugs.filter((s) => keys.includes(keyFor(s))));
  }, [slugs]);

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);

  const save = useCallback(async () => {
    const cache = await caches.open(CACHE);
    const todo = slugs.filter((s) => !saved.includes(s));
    setFailed(false);
    setBusy({ done: 0, total: todo.length });
    try {
      for (const [i, slug] of todo.entries()) {
        const res = await fetch(`${keyFor(slug)}?room=${code}`);
        if (!res.ok) throw new Error(String(res.status));
        await cache.put(keyFor(slug), res);
        setBusy({ done: i + 1, total: todo.length });
      }
    } catch {
      setFailed(true);
    }
    setBusy(null);
    await refresh();
  }, [slugs, saved, code, refresh]);

  const clear = useCallback(async () => {
    await caches.delete(CACHE);
    await refresh();
  }, [refresh]);

  return { supported: "caches" in window, saved, busy, failed, save, clear };
}
