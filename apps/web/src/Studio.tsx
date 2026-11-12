import { useEffect, useRef, useState } from "react";
import { activeLine, type AartiContent, type AartiMeta, type LineTiming } from "@aarti/shared";
import { loadAarti, loadIndex } from "./lib/content";

const t1 = (n: number) => Math.round(n * 100) / 100;
const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

/** Moves a line and its words by delta seconds so the word spacing stays intact. */
function shifted(l: LineTiming, delta: number): LineTiming {
  return { ...l, s: t1(l.s + delta), e: t1(l.e + delta), w: l.w.map((w) => ({ ...w, s: t1(w.s + delta), e: t1(w.e + delta) })) };
}

/**
 * Local timing editor. Play the audio, press Enter as each line begins to stamp it, or nudge a line by a tenth of a second.
 * The result downloads as timings.json, which replaces the file in content/aartis/<slug>.
 */
export function Studio({ slug, onBack }: { slug: string; onBack: () => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [metas, setMetas] = useState<AartiMeta[]>([]);
  const [content, setContent] = useState<AartiContent | null>(null);
  const [timings, setTimings] = useState<LineTiming[]>([]);
  const [now, setNow] = useState(0);
  const [sel, setSel] = useState(0);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    void loadIndex().then(async (i) => {
      setMetas(i.aartis);
      const meta = i.aartis.find((m) => m.slug === slug);
      if (meta) {
        const c = await loadAarti(meta);
        setContent(c);
        setTimings(c.timings);
      }
    });
  }, [slug]);

  useEffect(() => {
    const id = setInterval(() => setNow(audio.current?.currentTime ?? 0), 80);
    return () => clearInterval(id);
  }, []);

  const edit = (i: number, delta: number, fromHere = false) => {
    setDirty(true);
    setTimings((ts) => ts.map((l, j) => (j === i || (fromHere && j > i) ? shifted(l, delta) : l)));
  };
  const stamp = (i: number) => edit(i, now - (timings[i]?.s ?? 0));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === "Space") {
        e.preventDefault();
        const a = audio.current;
        if (a) void (a.paused ? a.play() : a.pause());
      } else if (e.code === "Enter") {
        e.preventDefault();
        stamp(sel);
        setSel((s) => Math.min(timings.length - 1, s + 1));
      } else if (e.code === "ArrowDown") setSel((s) => Math.min(timings.length - 1, s + 1));
      else if (e.code === "ArrowUp") setSel((s) => Math.max(0, s - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const download = () => {
    const blob = new Blob([JSON.stringify({ lines: timings })], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "timings.json";
    a.click();
    setDirty(false);
  };

  const active = activeLine(timings.map((l) => l.s), now);
  const meta = metas.find((m) => m.slug === slug);

  return (
    <main className="mx-auto flex min-h-full max-w-3xl flex-col gap-3 px-4 pb-24 pt-4">
      <header className="sticky top-0 z-10 -mx-4 flex flex-col gap-2 border-b border-line bg-bg px-4 pb-3 pt-2">
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={onBack} className="rounded-xl border border-line bg-surface px-3 py-2 font-semibold">Back</button>
          <h1 className="min-w-0 flex-1 truncate text-xl font-extrabold">Timing studio: {meta?.titleEn ?? slug}</h1>
          <button type="button" onClick={download} className={`rounded-xl px-3 py-2 font-extrabold ${dirty ? "bg-accent text-on-accent" : "border border-line bg-surface"}`}>Download timings</button>
        </div>
        <audio ref={audio} controls src={`/media/${slug}.mp3?room=studio`} className="w-full" />
        <div className="flex flex-wrap items-center gap-2 text-sm text-dim">
          <span>Speed</span>
          {[0.75, 1].map((r) => (
            <button key={r} type="button" onClick={() => { if (audio.current) audio.current.playbackRate = r; }} className="rounded-lg border border-line bg-surface px-2 py-1 font-semibold text-fg">{r}x</button>
          ))}
          <span className="ml-auto">Space plays, Enter stamps the selected line at the playhead and moves down.</span>
        </div>
      </header>

      {!content && <p className="text-dim">Loading. Run pnpm build first if nothing appears.</p>}
      <ol className="flex flex-col gap-1">
        {content?.lines.map((text, i) => {
          const l = timings[i];
          if (!l) return null;
          return (
            <li key={i} className={`flex items-center gap-2 rounded-xl border px-2 py-1 ${i === sel ? "border-accent" : "border-line"} ${i === active ? "bg-accent-soft" : ""}`} onClick={() => setSel(i)}>
              <button type="button" className="w-16 shrink-0 text-left font-semibold tabular-nums text-accent" onClick={() => { if (audio.current) audio.current.currentTime = Math.max(0, l.s - 0.3); }}>{clock(l.s)}</button>
              <span className="min-w-0 flex-1 text-lg leading-tight">{text}</span>
              <button type="button" aria-label="Earlier by 0.1 seconds" className="rounded-lg border border-line px-2 py-1" onClick={() => edit(i, -0.1)}>-0.1</button>
              <button type="button" aria-label="Later by 0.1 seconds" className="rounded-lg border border-line px-2 py-1" onClick={() => edit(i, 0.1)}>+0.1</button>
              <button type="button" aria-label="Shift this and every later line by 0.5 seconds" className="hidden rounded-lg border border-line px-2 py-1 sm:block" onClick={() => edit(i, 0.5, true)}>+0.5 all</button>
              <button type="button" className="rounded-lg bg-surface px-2 py-1 font-semibold" onClick={() => stamp(i)}>Now</button>
            </li>
          );
        })}
      </ol>
    </main>
  );
}
