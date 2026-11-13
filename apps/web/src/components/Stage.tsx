import { useEffect, useRef, useState } from "react";
import { MAX_RATE, MIN_RATE, TRACK_GAP_MS, type AartiContent, type AartiMeta, type Command } from "@aarti/shared";
import type { RoomConn } from "../lib/useRoom";
import { SIZES, type Prefs, type Script, type Theme } from "../lib/prefs";
import { durationOf, loadAarti } from "../lib/content";
import { useLive, type Live } from "../lib/useLive";
import { useAudio } from "../lib/useAudio";
import { useOfflineAudio } from "../lib/offline";
import { TextControls, ViewControls } from "./Controls";
import { Setlist } from "./Setlist";
import { ShareButton } from "./Share";
import { Clock, Icon, IconButton, fmt } from "./ui";

interface Props {
  conn: RoomConn;
  code: string;
  all: AartiMeta[];
  prefs: Prefs;
  update: (p: Partial<Prefs>) => void;
}

const UNDO_MS = 7000;
const TOOLS_HIDE_MS = 8000;
const THEMES: Theme[] = ["white", "light", "dark", "black"];
const SCRIPTS: Script[] = ["both", "hi", "roman"];

function opacityFor(d: number): number {
  if (d === 0) return 1;
  if (d < 0) return d === -1 ? 0.5 : 0.28;
  if (d <= 3) return 0.85;
  return d <= 6 ? 0.55 : 0.28;
}

interface LyricsProps {
  content: AartiContent;
  live: Live;
  script: Script;
  /** Present for the host and helpers. Tapping a line then moves everyone to it. */
  onSeekLine?: (i: number) => void;
}

/** Scrolling lyrics. The current line is centred, the lines before and after stay readable, and the sung words fill with the accent. */
function LyricsView({ content, live, script, onSeekLine }: LyricsProps) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const [detached, setDetached] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const detach = () => {
    setDetached(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDetached(false), 10_000);
  };

  useEffect(() => {
    if (detached) return;
    refs.current[Math.max(0, live.line)]?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [live.line, detached, content]);

  return (
    <div className="relative min-h-0 flex-1">
      <div className="h-full overflow-y-auto px-5 py-[30dvh] text-center short:py-[22dvh]" onWheel={detach} onTouchMove={detach}>
        {content.lines.map((text, i) => {
          const d = i - live.line;
          const active = d === 0;
          const words = text.split(" ");
          const timed = content.timings[i]?.w.length === words.length;
          return (
            <div
              key={i}
              ref={(el) => {
                refs.current[i] = el;
              }}
              role={onSeekLine ? "button" : undefined}
              title={onSeekLine ? "Jump everyone to this line" : undefined}
              onClick={onSeekLine ? () => { setDetached(false); onSeekLine(i); } : undefined}
              className={`mx-auto my-3 max-w-3xl short:my-2 ${onSeekLine ? "cursor-pointer" : ""}`}
              style={{ opacity: opacityFor(live.line === -1 ? i + 1 : d) }}
            >
              {script !== "roman" && (
                <p className="lyric" style={{ transform: active ? "scale(1.04)" : "scale(1)" }}>
                  {words.map((w, wi) => (
                    <span key={wi} className={active && (!timed || wi <= live.word) ? "text-accent" : "text-fg"}>
                      {w}{" "}
                    </span>
                  ))}
                </p>
              )}
              {script !== "hi" && content.roman[i] && <p className={`lyric-roman ${active ? "text-accent" : "text-dim"}`}>{content.roman[i]}</p>}
            </div>
          );
        })}
      </div>
      {detached && (
        <button type="button" onClick={() => setDetached(false)} className="absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full bg-accent px-5 py-2 text-base font-extrabold text-on-accent shadow-lg">
          Back to live
        </button>
      )}
    </div>
  );
}

export function Stage({ conn, code, all, prefs, update }: Props) {
  const room = conn.room;
  const [menu, setMenu] = useState(false);
  const [content, setContent] = useState<AartiContent | null>(null);
  const track = room?.setlist[room.index];
  const meta = all.find((m) => m.slug === track?.slug);
  const upcoming = room ? all.find((m) => m.slug === room.setlist[room.index + 1]?.slug) : undefined;

  useEffect(() => {
    setContent(null);
    if (meta) void loadAarti(meta).then(setContent);
    // NOTE: The next aarti is fetched ahead of time so the hand over shows lyrics immediately.
    if (upcoming) void loadAarti(upcoming);
  }, [meta?.slug, upcoming?.slug]); // eslint-disable-line react-hooks/exhaustive-deps

  const live = useLive(conn, content?.timings, prefs.offsetMs);
  const duration = track?.durationMs ?? 0;
  const audio = useAudio(conn, code, track?.slug, duration, prefs.audio);
  const offline = useOfflineAudio(room?.setlist.map((t) => t.slug) ?? [], code);

  const toggleAudio = () => {
    if (!prefs.audio) audio.unlock();
    update({ audio: !prefs.audio });
  };
  // Host mistakes are easy on a phone, so every jump keeps a snapshot and offers a few seconds to undo it.
  const [undo, setUndo] = useState<{ label: string; at: { index: number; posMs: number } } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const roomRef = useRef(room);
  roomRef.current = room;
  const liveRef = useRef(live);
  liveRef.current = live;
  const jump = (label: string, cmd: Command) => {
    if (!room) return;
    setUndo({ label, at: { index: room.index, posMs: Math.round(liveRef.current.posMs) } });
    clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndo(null), UNDO_MS);
    conn.send(cmd);
  };
  const doUndo = () => {
    if (!undo) return;
    // NOTE: Goto resets the position to the start of that aarti, so the seek that follows puts everyone back at the exact spot.
    if (roomRef.current && roomRef.current.index !== undo.at.index) conn.send({ k: "goto", index: undo.at.index });
    conn.send({ k: "seek", ms: undo.at.posMs });
    clearTimeout(undoTimer.current);
    setUndo(null);
  };
  useEffect(() => () => clearTimeout(undoTimer.current), []);
  const seekLine = (i: number) => {
    const start = content?.timings[i]?.s;
    if (start !== undefined) jump("Jumped to another line", { k: "seek", ms: Math.max(0, Math.round(start * 1000) - 150) });
  };
  const nextAarti = () => jump("Skipped to the next aarti", { k: "next" });
  const prevAarti = () => jump(liveRef.current.posMs > 3000 ? "Restarted this aarti" : "Went to the previous aarti", { k: "prev" });

  // Reading buttons fold away while the aarti plays so the lyrics get the room. Transport stays, and any touch on the footer brings them back.
  const [tools, setTools] = useState(true);
  const [poke, setPoke] = useState(0);
  const status = room?.status;
  useEffect(() => {
    if (status !== "playing" || menu) return setTools(true);
    if (!tools) return;
    const id = setTimeout(() => setTools(false), TOOLS_HIDE_MS);
    return () => clearTimeout(id);
  }, [status, menu, tools, poke]);

  // Keyboard shortcuts. Transport keys only act for the host and helpers, reading keys act for everyone.
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    const t = e.target as HTMLElement | null;
    if (t && (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || t.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey || !room) return;
    const k = e.key.toLowerCase();
    const line = live.line;
    const lines = content?.timings.length ?? 0;
    const act = (fn: () => void) => {
      e.preventDefault();
      fn();
    };
    if (conn.isController) {
      if (k === " ") return act(() => conn.send({ k: room.status === "playing" ? "pause" : "play" }));
      if (k === "arrowright" || k === "n") return act(nextAarti);
      if (k === "arrowleft" || k === "p") return act(prevAarti);
      if (k === "z") return act(doUndo);
      if (k === "arrowdown" || k === "j") return act(() => seekLine(Math.min(lines - 1, line + 1)));
      if (k === "arrowup" || k === "k") return act(() => seekLine(Math.max(0, line - 1)));
    }
    if (k === "+" || k === "=") return act(() => update({ size: Math.min(SIZES.length - 1, prefs.size + 1) }));
    if (k === "-" || k === "_") return act(() => update({ size: Math.max(0, prefs.size - 1) }));
    if (k === "b") return act(() => update({ bold: !prefs.bold }));
    if (k === "t") return act(() => update({ theme: THEMES[(THEMES.indexOf(prefs.theme) + 1) % THEMES.length] as Theme }));
    if (k === "s") return act(() => update({ script: SCRIPTS[(SCRIPTS.indexOf(prefs.script) + 1) % SCRIPTS.length] as Script }));
    if (k === "a") return act(toggleAudio);
    if (k === "m") return act(() => setMenu((v) => !v));
    if (k === "escape") setMenu(false);
  };
  useEffect(() => {
    const down = (e: KeyboardEvent) => keys.current(e);
    // NOTE: A focused button would otherwise also click on the Space keyup and toggle whatever was last tapped.
    const up = (e: KeyboardEvent) => {
      if (e.key === " " && (e.target as HTMLElement | null)?.tagName === "BUTTON") e.preventDefault();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  if (!room || !meta) return null;
  const playing = room.status === "playing";
  const ended = room.status === "ended";
  const inGap = playing && live.posMs > duration;
  const speed = room.rate ?? 1;
  const gapLeft = Math.max(0, Math.ceil((duration + TRACK_GAP_MS - live.posMs) / 1000 / speed));
  const fraction = duration > 0 ? Math.min(1, Math.max(0, live.posMs / duration)) : 0;

  const seekBar = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!conn.isController) return;
    const rect = e.currentTarget.getBoundingClientRect();
    jump("Jumped in the timeline", { k: "seek", ms: Math.round(((e.clientX - rect.left) / rect.width) * duration) });
  };
  const pushSetlist = (slugs: string[]) =>
    conn.send({ k: "setlist", setlist: slugs.map((s) => ({ slug: s, durationMs: durationOf(all.find((m) => m.slug === s) as AartiMeta) })) });

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <aside className="hidden w-80 shrink-0 flex-col gap-4 overflow-y-auto border-r border-line p-5 lg:flex">
        <div className="text-sm font-semibold text-dim">Room {code}</div>
        <Setlist all={all} selected={room.setlist.map((t) => t.slug)} canEdit={conn.isController} currentSlug={meta.slug} onChange={pushSetlist} />
      </aside>

      <section className="flex min-h-0 flex-1 flex-col">
        <header className="px-4 pb-1 pt-[max(env(safe-area-inset-top),10px)] short:pb-0 short:pt-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-extrabold leading-tight short:text-lg">{meta.titleHi}</h1>
              <p className="truncate text-sm text-dim short:text-xs">
                {meta.titleEn} · {room.index + 1} of {room.setlist.length}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2 text-dim">
              {conn.status !== "open" && <span className="rounded-lg bg-accent-soft px-2 py-1 text-xs font-semibold text-accent">Reconnecting</span>}
              <div className="flex flex-col items-end leading-tight">
                <span className="whitespace-nowrap text-sm font-semibold"><Clock /></span>
                <span className="flex items-center gap-1 text-sm" title="Devices in this room"><Icon name="users" size={15} /><span className="font-semibold tabular-nums">{conn.peers}</span></span>
              </div>
              <ShareButton conn={conn} code={code} />
            </div>
          </div>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraction * 100)} onClick={seekBar} className={`mt-2 h-2 rounded-full bg-line short:mt-1 short:h-1.5 ${conn.isController ? "cursor-pointer" : ""}`}>
            <div className="h-full rounded-full bg-accent" style={{ width: `${fraction * 100}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-xs tabular-nums text-dim short:hidden">
            <span>{fmt(live.posMs)}</span>
            <span>{fmt(duration)}</span>
          </div>
        </header>

        <div className="relative flex min-h-0 flex-1 flex-col">
          {ended ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="text-4xl font-extrabold">ॐ</p>
              <p className="text-2xl font-extrabold">Aarti complete</p>
              <p className="text-dim">Thank you for joining.</p>
              {conn.isController && (
                <button type="button" onClick={() => conn.send({ k: "goto", index: 0 })} className="h-12 rounded-2xl bg-accent px-6 text-lg font-extrabold text-on-accent">Start again</button>
              )}
            </div>
          ) : content ? (
            <LyricsView content={content} live={live} script={prefs.script} onSeekLine={conn.isController ? seekLine : undefined} />
          ) : (
            <div className="flex flex-1 items-center justify-center text-dim">Loading lyrics</div>
          )}

          {/* NOTE: Status chips float over the lyrics so they never push the lines or the controls around. */}
          <div className="pointer-events-none absolute inset-x-3 bottom-2 flex flex-col items-center gap-1.5">
            {undo && (
              <button type="button" onClick={doUndo} className="pointer-events-auto flex items-center gap-3 rounded-full bg-fg py-1.5 pl-4 pr-2 text-sm font-semibold text-bg shadow-lg">
                {undo.label}
                <span className="rounded-full bg-accent px-3 py-1 font-extrabold text-on-accent">Undo</span>
              </button>
            )}
            {inGap && upcoming && <div className="rounded-full bg-accent-soft px-4 py-1.5 text-center text-sm font-semibold text-accent shadow">Next: {upcoming.titleHi} in {gapLeft}s</div>}
            {speed !== 1 && <div className="rounded-full bg-accent-soft px-4 py-1.5 text-sm font-extrabold text-accent shadow">Speed {speed}x</div>}
            {room.status === "paused" && <div className="rounded-full bg-surface px-4 py-1.5 text-sm font-semibold text-dim shadow ring-1 ring-line">{conn.isController ? "Paused" : "Paused by host"}</div>}
            {conn.error && <div role="alert" className="rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-on-accent shadow">{conn.error}</div>}
            {audio.blocked && prefs.audio && (
              <button type="button" onClick={audio.unlock} className="pointer-events-auto rounded-full bg-accent px-4 py-1.5 text-sm font-extrabold text-on-accent shadow">Tap to enable audio</button>
            )}
          </div>
        </div>

        <footer onPointerDown={() => setPoke((n) => n + 1)} className="border-t border-line bg-bg px-3 pb-[max(env(safe-area-inset-bottom),10px)] pt-2 short:pb-1 short:pt-1">
          {/* NOTE: On phones the transport sits on its own row above the corner controls because one row of nine buttons overflows 375 px. */}
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-3 gap-y-2 short:flex-nowrap">
            <div className={tools ? "contents" : "hidden"}><TextControls prefs={prefs} update={update} /></div>
            {conn.isController && (
              <div className="order-first flex w-full items-center justify-center gap-2 sm:order-none sm:w-auto short:order-none short:w-auto">
                <IconButton label="Previous aarti" onClick={prevAarti}><Icon name="prev" /></IconButton>
                <IconButton label={playing ? "Pause" : "Play"} active onClick={() => conn.send({ k: playing ? "pause" : "play" })}><Icon name={playing ? "pause" : "play"} size={26} /></IconButton>
                <IconButton label="Next aarti" onClick={nextAarti}><Icon name="next" /></IconButton>
              </div>
            )}
            <div className={tools ? "flex flex-1 gap-1.5 sm:flex-none sm:gap-2" : "hidden"}>
              <ViewControls prefs={prefs} update={update} onAudio={toggleAudio} />
              <IconButton label="Menu" className="flex-1 sm:flex-none" onClick={() => setMenu(true)}><Icon name="list" /></IconButton>
            </div>
            {!tools && (
              <button type="button" aria-label="Show text, theme and menu buttons" onClick={() => setTools(true)} className="order-last flex h-8 w-full items-center justify-center gap-1 rounded-full border border-line bg-surface text-sm font-semibold text-dim short:w-auto short:px-3">
                <Icon name="chevronUp" size={18} />
                Controls
              </button>
            )}
          </div>
        </footer>
      </section>

      {menu && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setMenu(false)}>
          <div className="max-h-[88dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-bg p-4 sm:rounded-3xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Room menu">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-2xl font-extrabold">Menu</h2>
              <IconButton label="Close menu" onClick={() => setMenu(false)}><Icon name="x" /></IconButton>
            </div>
            <div className="flex flex-col gap-4">
              {offline.supported && (
                <div className="rounded-2xl border border-line bg-surface p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-lg font-semibold">Save audio for offline</div>
                      <div className="text-sm text-dim">
                        {offline.busy
                          ? `Saving ${offline.busy.done} of ${offline.busy.total}`
                          : offline.failed
                            ? "Could not save. Check your connection and try again."
                            : `${offline.saved.length} of ${room.setlist.length} saved on this device`}
                      </div>
                    </div>
                    <button type="button" disabled={!!offline.busy || offline.saved.length === room.setlist.length} onClick={() => void offline.save()} className="rounded-xl bg-accent px-3 py-2 font-extrabold text-on-accent disabled:opacity-40">Save</button>
                  </div>
                  {offline.saved.length > 0 && !offline.busy && (
                    <button type="button" onClick={() => void offline.clear()} className="mt-2 text-sm font-semibold text-dim underline">Remove saved audio</button>
                  )}
                </div>
              )}
              {conn.isController && (
                <div className="rounded-2xl border border-line bg-surface p-3">
                  <label className="flex items-center justify-between text-lg font-semibold" htmlFor="speed">
                    Playback speed
                    <span className="tabular-nums text-dim">{speed}x</span>
                  </label>
                  <input id="speed" type="range" min={MIN_RATE} max={MAX_RATE} step={0.5} value={speed} onChange={(e) => conn.send({ k: "rate", rate: Number(e.target.value) })} className="mt-2 w-full accent-[var(--accent)]" />
                  <div className="mt-1 flex items-center justify-between text-sm text-dim">
                    <span>Moves everyone together. Use it to check lyrics against the audio.</span>
                    {speed !== 1 && <button type="button" onClick={() => conn.send({ k: "rate", rate: 1 })} className="font-semibold underline">Reset</button>}
                  </div>
                </div>
              )}
              <div className="rounded-2xl border border-line bg-surface p-3">
                <label className="flex items-center justify-between text-lg font-semibold" htmlFor="offset">
                  Lyrics timing
                  <span className="tabular-nums text-dim">{prefs.offsetMs > 0 ? "+" : ""}{prefs.offsetMs} ms</span>
                </label>
                <input id="offset" type="range" min={-1000} max={1000} step={50} value={prefs.offsetMs} onChange={(e) => update({ offsetMs: Number(e.target.value) })} className="mt-2 w-full accent-[var(--accent)]" />
                <p className="mt-1 text-sm text-dim">Move later if your speaker has Bluetooth delay, earlier if the lyrics lag.</p>
              </div>
              <div>
                <h3 className="mb-2 text-xl font-extrabold">Setlist</h3>
                <Setlist all={all} selected={room.setlist.map((t) => t.slug)} canEdit={conn.isController} currentSlug={meta.slug} onChange={pushSetlist} />
              </div>
              <p className="hidden text-sm text-dim sm:block">
                Keys: Space play or pause, Z undo, arrows skip aarti or line, plus and minus text size, B bold, T theme, S script, A audio, M menu.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
