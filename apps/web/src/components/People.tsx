import { useEffect, useState } from "react";
import type { RoomConn } from "../lib/useRoom";
import { Icon, IconButton } from "./ui";

const ROLE_LABEL = { host: "Host", helper: "Helper", guest: "Guest" } as const;

/** The people count as a button. It opens a short list of who is connected, by role. Names are never collected. */
export function PeopleButton({ conn }: { conn: RoomConn }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const count = (r: keyof typeof ROLE_LABEL) => conn.roles.filter((x) => x === r).length;
  const mine = conn.isHost ? "host" : conn.isController ? "helper" : "guest";
  return (
    <>
      <button type="button" aria-label={`${conn.peers} connected. Show who is here`} onClick={() => setOpen(true)} className="flex items-center gap-1 rounded-lg px-1 py-0.5 text-dim">
        <Icon name="users" size={16} />
        <span className="font-semibold tabular-nums">{conn.peers}</span>
      </button>
      {open && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onClick={() => setOpen(false)}>
          <div className="w-full max-w-sm rounded-t-3xl bg-bg p-4 sm:rounded-3xl" role="dialog" aria-label="Who is in this room" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-2xl font-extrabold">In this room</h2>
              <IconButton label="Close" onClick={() => setOpen(false)}><Icon name="x" /></IconButton>
            </div>
            <ul className="flex flex-col gap-2">
              {(["host", "helper", "guest"] as const).map((r) => (
                <li key={r} className="flex items-center justify-between rounded-2xl border border-line bg-surface px-4 py-3 text-lg font-semibold">
                  <span>{ROLE_LABEL[r]}{count(r) === 1 || r === "guest" ? "" : "s"}{r === "guest" && count(r) !== 1 ? "s" : ""}</span>
                  <span className="tabular-nums text-accent">{count(r)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-dim">You are {mine === "host" ? "the host" : mine === "helper" ? "a helper" : "a guest"}. Every phone or laptop counts once.</p>
          </div>
        </div>
      )}
    </>
  );
}
