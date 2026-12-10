import { useEffect, useState } from "react";
import type { AartiMeta } from "@aarti/shared";
import { loadIndex } from "./lib/content";
import { startHostAudio, usePrefs, type Prefs } from "./lib/prefs";
import { useRoom } from "./lib/useRoom";
import { Lobby } from "./components/Lobby";
import { Stage } from "./components/Stage";
import { Icon } from "./components/ui";
import { CreditsSheet } from "./components/Credits";
import { Studio } from "./Studio";

import { REPO_URL } from "./config";

const CODE_RE = /^\/r\/([A-Za-z2-9]{5})\/?$/;
// NOTE: The timing studio plays ungated audio, which only the local development Worker allows.
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);

function Home({ onOpen, update }: { onOpen: (code: string) => void; update: (patch: Partial<Prefs>) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsPasscode, setNeedsPasscode] = useState(false);
  const [hint, setHint] = useState("");
  const [passcode, setPasscode] = useState(() => localStorage.getItem("aarti-passcode") ?? "");
  const [credits, setCredits] = useState<AartiMeta[] | null>(null);

  useEffect(() => {
    fetch("/api/config").then((r) => r.json() as Promise<{ passcode: boolean; hint?: string }>).then((c) => {
      setNeedsPasscode(c.passcode);
      setHint(c.hint ?? "");
    }).catch(() => undefined);
  }, []);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/room", { method: "POST", headers: passcode ? { "x-passcode": passcode } : {} });
      if (r.status === 429) {
        const wait = Math.max(1, Math.ceil(Number(r.headers.get("retry-after") ?? "60") / 60));
        setError(`Too many tries. Please wait about ${wait} ${wait === 1 ? "minute" : "minutes"} and try again.`);
        setBusy(false);
        return;
      }
      if (r.status === 401) {
        setError("That family passcode is not right.");
        setBusy(false);
        return;
      }
      localStorage.setItem("aarti-passcode", passcode);
      const { code: c, hostToken } = (await r.json()) as { code: string; hostToken: string };
      localStorage.setItem(`aarti-host-${c}`, hostToken);
      startHostAudio(update);
      onOpen(c);
    } catch {
      setError("Could not create a room. Check your connection and try again.");
      setBusy(false);
    }
  };

  const chips = ["Scan to join", "Lyrics in step", "Works offline"];
  return (
    <main className="relative mx-auto flex min-h-full max-w-md flex-col justify-center gap-7 overflow-hidden px-6 py-10">
      <div aria-hidden="true" className="breathe pointer-events-none absolute -top-20 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full" style={{ background: "radial-gradient(circle, var(--accent-soft) 0%, transparent 70%)" }} />
      <div className="rise relative">
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-line bg-surface text-5xl font-extrabold text-accent shadow-lg">ॐ</div>
        <h1 className="mt-5 text-4xl font-extrabold leading-tight">Aarti Sangam</h1>
        <p className="mt-2 text-lg text-dim">One screen of lyrics for the whole family, on every phone, in step with the aarti.</p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {chips.map((c) => (
            <li key={c} className="rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold text-dim">{c}</li>
          ))}
        </ul>
      </div>
      <div className="rise relative flex flex-col gap-3" style={{ animationDelay: "0.12s" }}>
        {needsPasscode && (
          <input value={passcode} onChange={(e) => setPasscode(e.target.value)} type="password" autoComplete="off" aria-label="Family passcode" placeholder="Family passcode to host" className="h-12 rounded-2xl border border-line bg-surface px-4 text-center text-lg font-semibold" />
        )}
        {needsPasscode && hint && <p className="text-center text-sm text-dim">Hint: {hint}</p>}
        <button type="button" disabled={busy || (needsPasscode && !passcode)} onClick={create} className="h-14 rounded-2xl bg-accent text-xl font-extrabold text-on-accent shadow-lg transition-transform active:scale-[0.98] disabled:opacity-60">
          {busy ? "Creating room" : "Host a pooja"}
        </button>
        <form
          className="flex gap-2 rounded-3xl border border-line bg-surface p-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (/^[A-Za-z2-9]{5}$/.test(code)) onOpen(code.toUpperCase());
          }}
        >
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={5} inputMode="text" autoCapitalize="characters" aria-label="Room code" placeholder="Room code" className="h-12 min-w-0 flex-1 rounded-2xl bg-bg px-4 text-center text-2xl font-extrabold tracking-[0.3em] placeholder:text-base placeholder:font-semibold placeholder:tracking-normal" />
          <button type="submit" disabled={code.length !== 5} className="h-12 rounded-2xl bg-fg px-6 text-lg font-extrabold text-bg disabled:opacity-30">Join</button>
        </form>
        {error && <p role="alert" className="text-accent">{error}</p>}
      </div>
      <footer className="rise relative flex flex-col gap-3 border-t border-line pt-5" style={{ animationDelay: "0.24s" }}>
        <a href={REPO_URL} target="_blank" rel="noreferrer" className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface text-base font-extrabold">
          <span className="text-accent"><Icon name="star" size={20} /></span>
          Star on GitHub
        </a>
        <p className="text-center text-sm text-dim">Free and open source. A star helps other families find it.</p>
        <nav className="flex justify-center gap-5 text-sm font-semibold text-dim">
          <button type="button" className="underline-offset-4 hover:underline" onClick={() => void loadIndex().then((i) => setCredits(i.aartis))}>Credits</button>
          <a className="underline-offset-4 hover:underline" href={`${REPO_URL}/blob/main/CONTRIBUTING.md`} target="_blank" rel="noreferrer">Contribute</a>
          <a className="underline-offset-4 hover:underline" href={`${REPO_URL}/issues/new/choose`} target="_blank" rel="noreferrer">Fix a lyric</a>
        </nav>
      </footer>
      {credits && <CreditsSheet all={credits} onClose={() => setCredits(null)} />}
    </main>
  );
}

/** Shown while the socket opens and the first room state arrives. A glowing om with rings spreading from it and three dots. */
function Joining({ code }: { code: string }) {
  return (
    <main role="status" aria-live="polite" className="relative mx-auto flex min-h-full max-w-md flex-col items-center justify-center gap-7 overflow-hidden px-6 text-center">
      <div className="relative flex h-44 w-44 items-center justify-center">
        {[0, 0.9, 1.8].map((d) => (
          <span key={d} aria-hidden="true" className="ripple absolute inset-0 rounded-full border-2 border-accent" style={{ animationDelay: `${d}s` }} />
        ))}
        <div className="breathe relative flex h-24 w-24 items-center justify-center rounded-3xl border border-line bg-surface text-6xl font-extrabold text-accent shadow-lg">ॐ</div>
      </div>
      <div className="rise">
        <h1 className="text-2xl font-extrabold">Joining the pooja</h1>
        <p className="mt-1 text-dim">
          Room <span className="font-extrabold tracking-[0.25em] text-fg">{code}</span>
        </p>
      </div>
      <div aria-hidden="true" className="flex gap-2">
        {[0, 0.2, 0.4].map((d) => (
          <span key={d} className="dot h-2.5 w-2.5 rounded-full bg-accent" style={{ animationDelay: `${d}s` }} />
        ))}
      </div>
    </main>
  );
}

function Room({ code, onHome, prefs, update }: { code: string; onHome: () => void; prefs: Prefs; update: (p: Partial<Prefs>) => void }) {
  const conn = useRoom(code);
  const [all, setAll] = useState<AartiMeta[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [hasAudio, setHasAudio] = useState(true);

  useEffect(() => {
    loadIndex().then((i) => {
      setAll(i.aartis);
      setHasAudio(i.hasAudio ?? true);
    }).catch((e: Error) => setFailed(e.message));
  }, []);

  if (conn.status === "missing")
    return (
      <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-4 px-6 text-center">
        <h1 className="text-3xl font-extrabold">Room not found</h1>
        <p className="text-dim">The code {code} is not active. Rooms close after 12 hours of silence.</p>
        <button type="button" onClick={onHome} className="h-12 rounded-2xl bg-accent text-lg font-extrabold text-on-accent">Back to start</button>
      </main>
    );
  if (failed) return <p role="alert" className="p-6 text-accent">{failed}</p>;
  if (!conn.room || !all) return <Joining code={code} />;
  return conn.room.status === "lobby" ? (
    <Lobby conn={conn} code={code} all={all} prefs={prefs} update={update} />
  ) : (
    <Stage conn={conn} code={code} all={all} prefs={prefs} update={update} hasAudio={hasAudio} />
  );
}

export function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const onPop = () => setPath(location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = (to: string) => {
    history.pushState(null, "", to);
    setPath(to);
  };
  const match = CODE_RE.exec(path);
  const studio = /^\/studio\/([a-z0-9-]+)\/?$/.exec(path);
  // NOTE: Preferences are applied here so the home screen follows the saved theme as well.
  const { prefs, update } = usePrefs();
  if (studio && LOCAL) return <Studio slug={studio[1] as string} onBack={() => go("/")} />;
  return match ? <Room key={match[1]} code={(match[1] as string).toUpperCase()} onHome={() => go("/")} prefs={prefs} update={update} /> : <Home onOpen={(c) => go(`/r/${c}`)} update={update} />;
}
