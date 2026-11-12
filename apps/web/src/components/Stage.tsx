import { useEffect, useRef, useState } from "react";
import { TRACK_GAP_MS, type AartiContent, type AartiMeta } from "@aarti/shared";
import type { RoomConn } from "../lib/useRoom";
import type { Prefs } from "../lib/prefs";
import { durationOf, loadAarti } from "../lib/content";
import { useLive, type Live } from "../lib/useLive";
import { useAudio } from "../lib/useAudio";
import { TextControls, ViewControls } from "./Controls";
import { Setlist } from "./Setlist";
import { Share } from "./Share";
import { Icon, IconButton, QrCode, fmt } from "./ui";

interface Props {
  conn: RoomConn;
  code: string;
  all: AartiMeta[];
  prefs: Prefs;
  update: (p: Partial<Prefs>) => void;
}

function opacityFor(d: number): number {
  if (d === 0) return 1;
  if (d < 0) return d === -1 ? 0.5 : 0.28;
  if (d <= 3) return 0.85;
  return d <= 6 ? 0.55 : 0.28;
}

/** Scrolling lyrics. The current line is centred, the lines before and after stay readable, and the sung words fill with the accent. */
function LyricsView({ content, live, script }: { content: AartiContent; live: Live; script: Prefs["script"] }) {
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
    const target = refs.current[Math.max(0, live.line)];
    target?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [live.line, detached, content]);

  return (
    <div className="relative min-h-0 flex-1">
      <div className="h-full overflow-y-auto px-5 py-[30dvh] text-center" onWheel={detach} onTouchMove={detach} aria-live="off">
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
              className="mx-auto my-3 max-w-3xl"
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
        <button type="button" onClick={() => setDetached(false)} className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-accent px-5 py-2 text-base font-extrabold text-on-accent shadow-lg">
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

  if (!room || !meta) return null;
  const playing = room.status === "playing";
  const ended = room.status === "ended";
  const inGap = playing && live.posMs > duration;
  const gapLeft = Math.max(0, Math.ceil((duration + TRACK_GAP_MS - live.posMs) / 1000));
  const fraction = duration > 0 ? Math.min(1, Math.max(0, live.posMs / duration)) : 0;

  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!conn.isController) return;
    const rect = e.currentTarget.getBoundingClientRect();
    conn.send({ k: "seek", ms: Math.round(((e.clientX - rect.left) / rect.width) * duration) });
  };
  const toggleAudio = () => {
    if (!prefs.audio) audio.unlock();
    update({ audio: !prefs.audio });
  };
  const pushSetlist = (slugs: string[]) =>
    conn.send({ k: "setlist", setlist: slugs.map((s) => ({ slug: s, durationMs: durationOf(all.find((m) => m.slug === s) as AartiMeta) })) });

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <aside className="hidden w-80 shrink-0 flex-col gap-4 overflow-y-auto border-r border-line p-5 lg:flex">
        <div>
          <div className="text-sm font-semibold text-dim">Room {code}</div>
          <div className="mt-2"><QrCode text={`${location.origin}/r/${code}`} size={140} /></div>
        </div>
        <Setlist all={all} selected={room.setlist.map((t) => t.slug)} canEdit={conn.isController} currentSlug={meta.slug} onChange={pushSetlist} />
      </aside>

      <section className="flex min-h-0 flex-1 flex-col">
        <header className="px-4 pb-2 pt-[max(env(safe-area-inset-top),12px)]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-extrabold leading-tight">{meta.titleHi}</h1>
              <p className="truncate text-sm text-dim">
                {meta.titleEn} · {room.index + 1} of {room.setlist.length}
              </p>
            </div>
            <div className="flex items-center gap-3 text-dim">
              {conn.status !== "open" && <span className="rounded-lg bg-accent-soft px-2 py-1 text-xs font-semibold text-accent">Reconnecting</span>}
              <span className="flex items-center gap-1"><Icon name="users" size={18} /><span className="font-semibold tabular-nums">{conn.peers}</span></span>
            </div>
          </div>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraction * 100)} onClick={seek} className={`mt-2 h-2 rounded-full bg-line ${conn.isController ? "cursor-pointer" : ""}`}>
            <div className="h-2 rounded-full bg-accent" style={{ width: `${fraction * 100}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-xs tabular-nums text-dim">
            <span>{fmt(live.posMs)}</span>
            <span>{fmt(duration)}</span>
          </div>
        </header>

        {ended ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
            <p className="text-4xl font-extrabold">ॐ</p>
            <p className="text-2xl font-extrabold">Aarti complete</p>
            <p className="text-dim">Thank you for joining.</p>
            {conn.isController && (
              <button type="button" onClick={() => conn.send({ k: "goto", index: 0 })} className="h-12 rounded-2xl bg-accent px-6 text-lg font-extrabold text-on-accent">Start again</button>
            )}
          </div>
        ) : content ? (
          <LyricsView content={content} live={live} script={prefs.script} />
        ) : (
          <div className="flex flex-1 items-center justify-center text-dim">Loading lyrics</div>
        )}

        {inGap && upcoming && (
          <div className="mx-4 mb-2 rounded-2xl bg-accent-soft px-4 py-2 text-center font-semibold text-accent">
            Next: {upcoming.titleHi} in {gapLeft}s
          </div>
        )}
        {room.status === "paused" && <div className="mx-4 mb-2 rounded-2xl bg-surface px-4 py-2 text-center font-semibold text-dim">Paused by host</div>}
        {audio.blocked && prefs.audio && (
          <button type="button" onClick={audio.unlock} className="mx-4 mb-2 rounded-2xl bg-accent px-4 py-2 font-extrabold text-on-accent">Tap to enable audio</button>
        )}
        {conn.error && <div role="alert" className="mx-4 mb-2 rounded-2xl bg-accent px-4 py-2 text-center font-semibold text-on-accent">{conn.error}</div>}

        <footer className="border-t border-line bg-bg px-3 pb-[max(env(safe-area-inset-bottom),10px)] pt-2">
          {/* NOTE: On phones the transport sits on its own row above the corner controls because one row of eight buttons overflows 375 px. */}
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2">
            <TextControls prefs={prefs} update={update} />
            <div className="order-first flex w-full items-center justify-center gap-2 sm:order-none sm:w-auto">
              {conn.isController ? (
                <>
                  <IconButton label="Previous" onClick={() => conn.send({ k: "prev" })}><Icon name="prev" /></IconButton>
                  <IconButton label={playing ? "Pause" : "Play"} active onClick={() => conn.send({ k: playing ? "pause" : "play" })}><Icon name={playing ? "pause" : "play"} size={26} /></IconButton>
                  <IconButton label="Next" onClick={() => conn.send({ k: "next" })}><Icon name="next" /></IconButton>
                </>
              ) : (
                <IconButton label={prefs.audio ? "Audio on this device is on" : "Audio on this device is off"} active={prefs.audio} onClick={toggleAudio}>
                  <Icon name={prefs.audio ? "volume" : "volumeOff"} />
                </IconButton>
              )}
            </div>
            <div className="flex gap-2">
              <ViewControls prefs={prefs} update={update} />
              <IconButton label="Menu" onClick={() => setMenu(true)}><Icon name="list" /></IconButton>
            </div>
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
              {conn.isController && (
                <div className="rounded-2xl border border-line bg-surface p-3">
                  <button type="button" onClick={toggleAudio} className="flex w-full items-center gap-3 text-left">
                    <Icon name={prefs.audio ? "volume" : "volumeOff"} />
                    <span className="flex-1 text-lg font-semibold">Play audio on this device</span>
                    <span className={`rounded-lg px-2 py-1 text-sm font-extrabold ${prefs.audio ? "bg-accent text-on-accent" : "bg-line text-dim"}`}>{prefs.audio ? "On" : "Off"}</span>
                  </button>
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
              <Share conn={conn} code={code} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
