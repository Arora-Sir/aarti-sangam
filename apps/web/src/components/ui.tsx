import { useEffect, useRef, useState, type ReactNode } from "react";
import QRCode from "qrcode";

const PATHS: Record<string, string> = {
  grip: "M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01",
  list: "M4 6h16M4 12h16M4 18h16",
  users: "M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M20 20v-1.5a3.5 3.5 0 0 0-2.5-3.3M15.5 4.2a3.5 3.5 0 0 1 0 6.6",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5",
  contrast: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 3v18",
  volume: "M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13",
  volumeOff: "M11 5 6 9H3v6h3l5 4zM16 9l5 6M21 9l-5 6",
  x: "M6 6l12 12M18 6 6 18",
  copy: "M9 9h10v10H9zM5 15V5h10",
  check: "M5 12l5 5L20 7",
  chevronUp: "M6 15l6-6 6 6",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
  youtube: "M3 8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM10 9l5 3-5 3z",
  qr: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM20 14v.01M14 20h3M20 17v4",
};

const FILLED: Record<string, string> = {
  play: "M7 4.5v15l13-7.5z",
  pause: "M6.5 4h4v16h-4zM13.5 4h4v16h-4z",
  next: "M5 5v14l10-7zM17 5h2.5v14H17z",
  prev: "M19 5v14L9 12zM7 5H4.5v14H7z",
};

// NOTE: The white theme shows a solid sun, which needs a filled disc and stroked rays in one icon.
const SOLID_SUN = { disc: "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10", rays: "M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" };

export function Icon({ name, size = 22 }: { name: string; size?: number }) {
    if (name === "sunSolid")
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d={SOLID_SUN.disc} fill="currentColor" />
        <path d={SOLID_SUN.rays} />
      </svg>
    );
  const filled = FILLED[name];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill={filled ? "currentColor" : "none"} stroke={filled ? "none" : "currentColor"} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={filled ?? PATHS[name]} />
    </svg>
  );
}

export function IconButton({ label, onClick, children, active = false, className = "" }: { label: string; onClick?: () => void; children: ReactNode; active?: boolean; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`flex h-10 min-w-10 items-center justify-center rounded-2xl border px-1.5 text-base font-semibold transition-colors min-[400px]:h-11 min-[400px]:min-w-11 min-[400px]:px-2 short:h-10 short:min-w-10 sm:h-12 sm:min-w-12 sm:px-3 ${active ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-fg"} ${className}`}
    >
      {children}
    </button>
  );
}

export function QrCode({ text, size = 168 }: { text: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) void QRCode.toCanvas(ref.current, text, { width: size, margin: 1, color: { dark: "#1b1712", light: "#ffffff" } });
  }, [text, size]);
  return <canvas ref={ref} width={size} height={size} className="rounded-xl bg-white" aria-label="QR code to join this room" />;
}

/** Wall clock time. The installed app runs fullscreen and hides the system status bar, so the time is shown here. */
export function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);
  return <time dateTime={now.toISOString()} className="tabular-nums">{now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true })}</time>;
}

/** A total in words, such as "1 h 5 min" or "45 min", for lists where m:ss would be unclear. */
export function fmtLong(ms: number): string {
  const min = Math.round(ms / 60000);
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}

export function fmt(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
