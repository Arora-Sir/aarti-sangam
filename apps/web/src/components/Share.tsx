import { useState } from "react";
import type { RoomConn } from "../lib/useRoom";
import { Icon, QrCode } from "./ui";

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
