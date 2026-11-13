import { useEffect, useState } from "react";
import type { RoomConn } from "../lib/useRoom";
import { Icon, IconButton, QrCode } from "./ui";

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      <Icon name={done ? "check" : "copy"} size={18} />
      {done ? "Copied" : label}
    </button>
  );
}

/** QR code, room code and links. The helper link is shown to the host only. */
export function Share({ conn, code }: { conn: RoomConn; code: string }) {
  const link = `${location.origin}/r/${code}`;
  const helper = conn.isHost && conn.helperToken ? `${link}?h=${conn.helperToken}` : null;
  return (
    <section className="flex flex-col items-center gap-3 rounded-3xl border border-line bg-surface p-4 sm:flex-row sm:items-center sm:gap-5">
      <QrCode text={link} />
      <div className="flex flex-col items-center gap-2 sm:items-start">
        <div className="text-sm font-semibold text-dim">Room code</div>
        <div className="text-5xl font-extrabold tracking-[0.2em] text-accent">{code}</div>
        <div className="flex flex-wrap justify-center gap-2">
          <CopyButton text={link} label="Copy link" />
          {helper && <CopyButton text={helper} label="Copy helper link" />}
        </div>
        {helper && <p className="max-w-xs text-sm text-dim">A helper link lets one relative pause, skip and reorder too.</p>}
      </div>
    </section>
  );
}

/** The one place to invite people. A button that opens the QR code, room code and links. */
export function ShareButton({ conn, code, label = false }: { conn: RoomConn; code: string; label?: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <>
      {label ? (
        <button type="button" aria-label="Invite: show QR code and link" onClick={() => setOpen(true)} className="flex h-11 items-center gap-2 rounded-2xl border border-accent bg-accent-soft px-3 font-extrabold text-accent">
          <Icon name="qr" size={20} />
          <span className="max-[419px]:hidden">Invite</span>
        </button>
      ) : (
        <IconButton label="Invite: show QR code and link" onClick={() => setOpen(true)}><Icon name="qr" /></IconButton>
      )}
      {open && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" onClick={() => setOpen(false)}>
          <div className="w-full max-w-md rounded-3xl bg-bg p-4" role="dialog" aria-label="Invite to this room" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-2xl font-extrabold">Invite</h2>
              <IconButton label="Close" onClick={() => setOpen(false)}><Icon name="x" /></IconButton>
            </div>
            <Share conn={conn} code={code} />
          </div>
        </div>
      )}
    </>
  );
}
