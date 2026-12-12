import { useEffect, useRef, useState } from "react";
import { MAX_RATE, MIN_RATE, TRACK_GAP_MS, type AartiContent, type AartiMeta, type Command } from "@aarti/shared";
import type { RoomConn } from "../lib/useRoom";
import { SIZES, type Prefs, type Script, type Theme } from "../lib/prefs";
import { durationOf, loadAarti } from "../lib/content";
import { useLive, type Live } from "../lib/useLive";
import { useAudio } from "../lib/useAudio";
import { useLocalAudio, useOfflineAudio } from "../lib/offline";
import { TextControls, ViewControls } from "./Controls";
import { Setlist } from "./Setlist";
import { ShareButton } from "./Share";
import { PeopleButton } from "./People";
import { CreditsSheet } from "./Credits";
import { AudioFilesSheet } from "./AudioFiles";
import { useWakeLock } from "../lib/useWakeLock";
import { Clock, Icon, IconButton, fmt } from "./ui";

interface Props {
  conn: RoomConn;
  code: string;
  all: AartiMeta[];
  prefs: Prefs;
  update: (p: Partial<Prefs>) => void;
  /** False on a lyrics-only deployment. */
  hasAudio: boolean;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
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
  /** Called when the reader scrolls or taps the lyrics, so the folded controls can slide back. */
  onUserScroll?: () => void;
}

/** Scrolling lyrics. The current line is centred, the lines before and after stay readable, and the sung words fill with the accent. */
function LyricsView({ content, live, script, onSeekLine, onUserScroll }: LyricsProps) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const [detached, setDetached] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const detach = () => {
    onUserScroll?.();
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
      <div className="h-full overflow-y-auto px-5 py-[30dvh] text-center short:py-[22dvh]" onWheel={detach} onTouchMove={detach} onClick={onSeekLine ? undefined : onUserScroll}>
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

export function Stage({ conn, code, all, prefs, update, hasAudio }: Props) {
  const room = conn.room;
  const [menu, setMenu] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [timingOpen, setTimingOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [audioFilesOpen, setAudioFilesOpen] = useState(false);
  useWakeLock(!!room);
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

  // NOTE: A host who shares the timing overrides each device preference, so one slider can line up every screen.
  const sharedOffset = room?.offsetShared ?? false;
  const effOffset = sharedOffset ? room?.offsetMs ?? 0 : prefs.offsetMs;
  const setOffset = (ms: number) => (sharedOffset && conn.isController ? conn.send({ k: "offset", ms, shared: true }) : update({ offsetMs: ms }));
  const live = useLive(conn, content?.timings, effOffset);
  const duration = track?.durationMs ?? 0;
  const local = useLocalAudio();
  // NOTE: Audio is available from the server on a family deployment, or from files on this device anywhere.
  const audioReady = hasAudio || local.slugs.length > 0;
  // NOTE: Guests get a pause button only while the host has switched it on, and only while there is something to pause or resume.
  const guestTransport = !conn.isController && room?.guestPause === true && (room.status === "playing" || room.status === "paused");
  const audio = useAudio(conn, code, track?.slug, duration, prefs.audio && audioReady, hasAudio, local.slugs.join(","));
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
  // NOTE: A swipe up on the footer, started on the grab handle or anywhere in the bar, brings the reading buttons back like a tap does. A swipe down folds them away again.
  const swipeFrom = useRef<number | null>(null);
  const showTools = () => {
    setTools(true);
    setPoke((n) => n + 1);
  };
  const status = room?.status;
  useEffect(() => {
    // NOTE: Pausing or opening a dialog never pops the controls back up, because the lyrics would jump while the host reaches for a button.
    if (status !== "playing" || menu || !tools) return;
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
    showTools();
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
    if (k === "a" && audioReady) return act(toggleAudio);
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
  // NOTE: Goto acts like next and previous, so a paused room stays paused at the start of that aarti and a playing room keeps playing.
  const openAarti = (slug: string) => {
    const index = room.setlist.findIndex((t) => t.slug === slug);
    if (index < 0 || index === room.index) return;
    jump(`Jumped to ${all.find((m) => m.slug === slug)?.titleEn ?? "another aarti"}`, { k: "goto", index });
  };
  const pushSetlist = (slugs: string[]) =>
    conn.send({ k: "setlist", setlist: slugs.map((s) => ({ slug: s, durationMs: durationOf(all.find((m) => m.slug === s) as AartiMeta) })) });

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <aside className="hidden w-80 shrink-0 flex-col gap-4 overflow-y-auto border-r border-line p-5 lg:flex">
        <div className="text-sm font-semibold text-dim">Room {code}</div>
        <Setlist all={all} selected={room.setlist.map((t) => t.slug)} canEdit={conn.isController} currentSlug={meta.slug} onChange={pushSetlist} onOpen={openAarti} />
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
              <div className="flex flex-col items-end leading-tight">
                <span className="whitespace-nowrap text-sm font-semibold"><Clock /></span>
                <span className="text-sm"><PeopleButton conn={conn} /></span>
              </div>
              <ShareButton conn={conn} code={code} />
              {prefs.simple && <IconButton label="Menu" onClick={() => setMenu(true)}><Icon name="list" /></IconButton>}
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

        {conn.status !== "open" && (
          <div role="status" className="mx-3 mt-1 rounded-xl bg-accent px-3 py-2 text-center text-sm font-extrabold text-on-accent">
            Connection lost. Trying again. The lyrics may be out of step until it returns.
          </div>
        )}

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
            <LyricsView content={content} live={live} script={prefs.script} onSeekLine={conn.isController ? seekLine : undefined} onUserScroll={showTools} />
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
            {speed !== 1 && !conn.isController && <div className="rounded-full bg-accent-soft px-4 py-1.5 text-sm font-extrabold text-accent shadow">Speed {speed}x</div>}
            {room.status === "paused" && <div className="rounded-full bg-surface px-4 py-1.5 text-sm font-semibold text-dim shadow ring-1 ring-line">{conn.isController || room.guestPause ? "Paused" : "Paused by host"}</div>}
            {conn.error && <div role="alert" className="rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-on-accent shadow">{conn.error}</div>}
            {audio.failed && prefs.audio && (
              <button type="button" onClick={audio.retry} className="pointer-events-auto rounded-full bg-accent px-4 py-1.5 text-sm font-extrabold text-on-accent shadow">Audio could not load. Tap to retry</button>
            )}
            {audio.blocked && !audio.failed && prefs.audio && (
              <button type="button" onClick={audio.start} className="pointer-events-auto rounded-full bg-accent px-4 py-1.5 text-sm font-extrabold text-on-accent shadow">Tap anywhere to play audio</button>
            )}
          </div>
        </div>

        <footer onPointerDown={() => setPoke((n) => n + 1)} onTouchStart={(e) => { swipeFrom.current = e.touches[0]?.clientY ?? null; }} onTouchEnd={(e) => { const from = swipeFrom.current; swipeFrom.current = null; const to = e.changedTouches[0]?.clientY; if (from === null || to === undefined) return; if (from - to > 20) showTools(); else if (to - from > 20) setTools(false); }} className={`relative touch-none border-t border-line bg-bg px-3 pb-[max(env(safe-area-inset-bottom),10px)] pt-2 short:pb-1 short:pt-1 ${prefs.simple && !conn.isController && !guestTransport ? "hidden" : ""}`}>
          {/* NOTE: On phones the transport sits above the reading buttons, which slide down out of view while the aarti plays and slide back on any scroll or touch. From the sm breakpoint everything shares one row and nothing folds. */}
          {!prefs.simple && (
            // NOTE: The handle stays in both states. Swipe up or tap shows the reading buttons, swipe down or tap folds them away.
            <button type="button" aria-label={tools ? "Hide text, theme and menu buttons" : "Show text, theme and menu buttons"} aria-expanded={tools} onClick={() => (tools ? setTools(false) : showTools())} className="mx-auto -mt-1 flex h-7 w-full items-center justify-center sm:hidden">
              <span className="h-1 w-12 rounded-full bg-dim/50" />
            </button>
          )}
          <div className="mx-auto flex max-w-3xl flex-col sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between sm:gap-3">
            {conn.isController && (
              <div className={prefs.simple ? "flex w-full justify-center" : "grid w-full grid-cols-[1fr_auto_1fr] items-center sm:order-2 sm:flex sm:w-auto sm:gap-2"}>
                {!prefs.simple && (
                  <div className="flex justify-start">
                    <button type="button" aria-label={`Lyrics timing ${effOffset} milliseconds. Tap to adjust`} onClick={() => setTimingOpen(true)} className={`h-10 min-w-12 rounded-2xl border px-2 text-sm font-extrabold tabular-nums min-[400px]:h-11 sm:h-12 ${effOffset !== 0 || sharedOffset ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-fg"}`}>
                      {effOffset === 0 ? (sharedOffset ? "All 0s" : "Sync") : `${sharedOffset ? "All " : ""}${effOffset > 0 ? "+" : ""}${(effOffset / 1000).toFixed(2)}s`}
                    </button>
                  </div>
                )}
                <div className={`flex items-center justify-center ${prefs.simple ? "gap-4" : "gap-2"}`}>
                  <IconButton label="Previous aarti" className={prefs.simple ? "h-16! min-w-16!" : ""} onClick={prevAarti}><Icon name="prev" size={prefs.simple ? 30 : 22} /></IconButton>
                  <IconButton label={playing ? "Pause" : "Play"} active className={prefs.simple ? "h-16! min-w-20!" : ""} onClick={() => conn.send({ k: playing ? "pause" : "play" })}><Icon name={playing ? "pause" : "play"} size={prefs.simple ? 34 : 26} /></IconButton>
                  <IconButton label="Next aarti" className={prefs.simple ? "h-16! min-w-16!" : ""} onClick={nextAarti}><Icon name="next" size={prefs.simple ? 30 : 22} /></IconButton>
                </div>
                {!prefs.simple && (
                  <div className="flex justify-end">
                    <button type="button" aria-label={`Playback speed ${speed}x. Tap to change`} onClick={() => setSpeedOpen(true)} className={`h-10 min-w-12 rounded-2xl border px-2 text-sm font-extrabold tabular-nums min-[400px]:h-11 sm:h-12 ${speed !== 1 ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-fg"}`}>
                      {speed}x
                    </button>
                  </div>
                )}
              </div>
            )}
            {guestTransport && (
              // NOTE: The host allowed guests to pause, so every guest gets this one button. It pauses and resumes the whole room and nothing else.
              <div className={prefs.simple ? "flex w-full justify-center" : "flex w-full justify-center sm:order-2 sm:w-auto"}>
                <IconButton label={playing ? "Pause for everyone" : "Resume for everyone"} active className={prefs.simple ? "h-16! min-w-20!" : ""} onClick={() => conn.send({ k: playing ? "pause" : "play" })}><Icon name={playing ? "pause" : "play"} size={prefs.simple ? 34 : 26} /></IconButton>
              </div>
            )}
            {!prefs.simple && (
              <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out sm:contents ${tools ? "max-sm:grid-rows-[1fr]" : "max-sm:pointer-events-none max-sm:grid-rows-[0fr] max-sm:opacity-0"}`}>
                <div className="overflow-hidden sm:contents">
                  <div className="flex gap-2 pt-2 sm:contents">
                    <TextControls prefs={prefs} update={update} />
                    <div className="flex flex-[4] gap-1.5 sm:order-3 sm:flex-none sm:gap-2">
                      <ViewControls prefs={prefs} update={update} onAudio={audioReady ? toggleAudio : undefined} audioMissing={() => setAudioFilesOpen(true)} />
                      <IconButton label="Menu" className="flex-1 sm:flex-none" onClick={() => setMenu(true)}><Icon name="list" /></IconButton>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </footer>
      </section>

      {creditsOpen && <CreditsSheet all={all} onClose={() => setCreditsOpen(false)} />}
      {audioFilesOpen && <AudioFilesSheet all={all} onClose={() => setAudioFilesOpen(false)} onChanged={() => void local.refresh()} />}

      {timingOpen && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/30 sm:items-center" onClick={() => setTimingOpen(false)}>
          <div className="w-full max-w-md rounded-t-3xl bg-bg p-4 shadow-lg sm:rounded-3xl" role="dialog" aria-label="Lyrics timing" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-2xl font-extrabold">Lyrics timing <span className="tabular-nums text-accent">{effOffset > 0 ? "+" : ""}{effOffset} ms</span></h2>
              <IconButton label="Close" onClick={() => setTimingOpen(false)}><Icon name="x" /></IconButton>
            </div>
            <input aria-label="Lyrics timing" type="range" min={-1000} max={1000} step={50} value={effOffset} onChange={(e) => setOffset(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
            <div className="mt-3 grid grid-cols-3 gap-2">
              <button type="button" onClick={() => setOffset(Math.max(-1000, effOffset - 100))} className="h-12 rounded-2xl border border-line bg-surface text-lg font-extrabold">Earlier</button>
              <button type="button" onClick={() => setOffset(0)} className="h-12 rounded-2xl border border-line bg-surface text-lg font-extrabold">Reset</button>
              <button type="button" onClick={() => setOffset(Math.min(1000, effOffset + 100))} className="h-12 rounded-2xl border border-line bg-surface text-lg font-extrabold">Later</button>
            </div>
            <label className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3">
              <span>
                <span className="block text-lg font-semibold">Use for every device</span>
                <span className="block text-sm text-dim">Everyone follows this timing and cannot change their own until you untick it.</span>
              </span>
              <input
                type="checkbox"
                checked={sharedOffset}
                onChange={(e) => {
                  if (e.target.checked) conn.send({ k: "offset", ms: prefs.offsetMs, shared: true });
                  else {
                    update({ offsetMs: effOffset });
                    conn.send({ k: "offset", ms: effOffset, shared: false });
                  }
                }}
                className="h-7 w-7 accent-[var(--accent)]"
              />
            </label>
            <p className="mt-2 text-sm text-dim">Move later if the lyrics run ahead of a Bluetooth speaker, earlier if they lag. The lyrics move while you drag.</p>
          </div>
        </div>
      )}

      {speedOpen && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setSpeedOpen(false)}>
          <div className="w-full max-w-md rounded-t-3xl bg-bg p-4 sm:rounded-3xl" role="dialog" aria-label="Playback speed" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-2xl font-extrabold">Speed <span className="tabular-nums text-accent">{speed}x</span></h2>
              <IconButton label="Close" onClick={() => setSpeedOpen(false)}><Icon name="x" /></IconButton>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {SPEEDS.map((s) => (
                <button key={s} type="button" onClick={() => conn.send({ k: "rate", rate: s })} className={`h-12 rounded-2xl border text-lg font-extrabold tabular-nums ${s === speed ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface"}`}>{s}x</button>
              ))}
            </div>
            <input aria-label="Speed" type="range" min={MIN_RATE} max={MAX_RATE} step={0.25} value={speed} onChange={(e) => conn.send({ k: "rate", rate: Number(e.target.value) })} className="mt-4 w-full accent-[var(--accent)]" />
            <p className="mt-2 text-sm text-dim">Moves the lyrics and audio on every device together. Use 1x for the pooja.</p>
          </div>
        </div>
      )}

      {menu && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setMenu(false)}>
          <div className="max-h-[88dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-bg p-4 sm:rounded-3xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Room menu">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-2xl font-extrabold">Menu</h2>
              <IconButton label="Close menu" onClick={() => setMenu(false)}><Icon name="x" /></IconButton>
            </div>
            <div className="flex flex-col gap-4">
              {offline.supported && hasAudio && (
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
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => { setMenu(false); setAudioFilesOpen(true); }} className="h-12 rounded-2xl border border-line bg-surface text-lg font-semibold">My audio</button>
                <button type="button" onClick={() => { setMenu(false); setCreditsOpen(true); }} className="h-12 rounded-2xl border border-line bg-surface text-lg font-semibold">Credits</button>
              </div>
              <label className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3">
                <span>
                  <span className="block text-lg font-semibold">Simple mode</span>
                  <span className="block text-sm text-dim">Only the lyrics{conn.isController ? " and big play, previous and next buttons" : ""}. Open this menu from the top right to switch back.</span>
                </span>
                <input type="checkbox" checked={prefs.simple} onChange={(e) => { update({ simple: e.target.checked }); if (e.target.checked) setMenu(false); }} className="h-7 w-7 accent-[var(--accent)]" />
              </label>
              {conn.isController && (
                <label className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3">
                  <span>
                    <span className="block text-lg font-semibold">Guests can pause the aarti</span>
                    <span className="block text-sm text-dim">Off keeps playback with the host. On gives every guest a pause and resume button that stops and restarts the aarti for the whole room.</span>
                  </span>
                  <input type="checkbox" checked={room.guestPause === true} onChange={(e) => conn.send({ k: "guestpause", on: e.target.checked })} className="h-7 w-7 accent-[var(--accent)]" />
                </label>
              )}
              {!conn.isController && (
              <div className="rounded-2xl border border-line bg-surface p-3">
                <label className="flex items-center justify-between text-lg font-semibold" htmlFor="offset">
                  Lyrics timing
                  <span className="tabular-nums text-dim">{effOffset > 0 ? "+" : ""}{effOffset} ms</span>
                </label>
                <input id="offset" type="range" min={-1000} max={1000} step={50} value={effOffset} disabled={sharedOffset} onChange={(e) => update({ offsetMs: Number(e.target.value) })} className="mt-2 w-full accent-[var(--accent)] disabled:opacity-50" />
                <p className="mt-1 text-sm text-dim">{sharedOffset ? "The host has set the timing for every device." : "Move later if your speaker has Bluetooth delay, earlier if the lyrics lag."}</p>
              </div>
              )}
              <div>
                <h3 className="mb-2 text-xl font-extrabold">Setlist</h3>
                <Setlist all={all} selected={room.setlist.map((t) => t.slug)} canEdit={conn.isController} currentSlug={meta.slug} onChange={pushSetlist} onOpen={(slug) => { openAarti(slug); setMenu(false); }} />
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
