import { useEffect, useRef, useState } from "react";
import type { AartiMeta } from "@aarti/shared";
import type { RoomConn } from "../lib/useRoom";
import type { Prefs } from "../lib/prefs";
import { durationOf } from "../lib/content";
import { Setlist } from "./Setlist";
import { ShareButton } from "./Share";
import { PeopleButton } from "./People";
import { CreditsSheet } from "./Credits";
import { AudioFilesSheet } from "./AudioFiles";
import { ViewControls } from "./Controls";
import { fmtLong } from "./ui";

interface Props {
  conn: RoomConn;
  code: string;
  all: AartiMeta[];
  prefs: Prefs;
  update: (p: Partial<Prefs>) => void;
}

export function Lobby({ conn, code, all, prefs, update }: Props) {
  const room = conn.room;
  const seeded = useRef(false);
  const [credits, setCredits] = useState(false);
  const [files, setFiles] = useState(false);
  const selected = room?.setlist.map((t) => t.slug) ?? [];
  const bySlug = new Map(all.map((m) => [m.slug, m]));

  const push = (slugs: string[]) =>
    conn.send({ k: "setlist", setlist: slugs.map((s) => ({ slug: s, durationMs: durationOf(bySlug.get(s) as AartiMeta) })) });

  // A fresh room starts with every aarti selected in the family PDF order, so the host only unticks what to skip.
  useEffect(() => {
    if (conn.isController && room && room.setlist.length === 0 && all.length > 0 && !seeded.current) {
      seeded.current = true;
      push(all.map((m) => m.slug));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conn.isController, room?.setlist.length, all.length]);

  const total = selected.reduce((sum, s) => sum + durationOf(bySlug.get(s) as AartiMeta), 0);

  return (
    <main className="mx-auto flex min-h-full w-full max-w-2xl flex-col gap-4 px-4 pb-32">
      <header className="sticky top-0 z-20 -mx-4 flex items-center justify-between gap-2 border-b border-line bg-bg/95 px-4 pb-3 pt-[max(env(safe-area-inset-top),12px)] backdrop-blur">
        <div className="min-w-0">
          <h1 className="whitespace-nowrap text-2xl font-extrabold leading-none">Aarti Sangam</h1>
          <p className="mt-1 truncate text-sm text-dim">{conn.isController ? "Choose and order the aartis" : "Waiting for the host"}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <PeopleButton conn={conn} />
          <ShareButton conn={conn} code={code} label />
          <ViewControls prefs={prefs} update={update} script={false} />
        </div>
      </header>

      <div className="flex items-baseline justify-between px-1">
        <h2 className="text-xl font-extrabold">Today's pooja</h2>
        <span className="text-dim">
          {selected.length} selected, {fmtLong(total)}
        </span>
      </div>
      <Setlist all={all} selected={selected} canEdit={conn.isController} onChange={push} />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setFiles(true)} className="h-12 rounded-2xl border border-line bg-surface text-base font-semibold">My audio</button>
        <button type="button" onClick={() => setCredits(true)} className="h-12 rounded-2xl border border-line bg-surface text-base font-semibold">Credits</button>
      </div>
      {credits && <CreditsSheet all={all} onClose={() => setCredits(false)} />}
      {files && <AudioFilesSheet all={all} onClose={() => setFiles(false)} onChanged={() => undefined} />}

      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-bg/95 px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 backdrop-blur">
        <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2">
          {conn.isController ? (
            <button type="button" disabled={selected.length === 0} onClick={() => conn.send({ k: "start" })} className="h-14 min-w-0 flex-1 rounded-2xl bg-accent px-5 text-lg font-extrabold text-on-accent disabled:opacity-40 ">
              Start pooja
            </button>
          ) : (
            <span className="min-w-0 flex-1 text-center text-dim">Host will start soon</span>
          )}
        </div>
      </div>
      {conn.error && <div role="alert" className="fixed left-1/2 top-4 -translate-x-1/2 rounded-xl bg-accent px-4 py-2 font-semibold text-on-accent">{conn.error}</div>}
    </main>
  );
}
