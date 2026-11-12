import { useEffect, useState } from "react";
import type { AartiMeta } from "@aarti/shared";
import { loadIndex } from "./lib/content";
import { usePrefs, type Prefs } from "./lib/prefs";
import { useRoom } from "./lib/useRoom";
import { Lobby } from "./components/Lobby";
import { Stage } from "./components/Stage";
import { Studio } from "./Studio";

const CODE_RE = /^\/r\/([A-Za-z2-9]{5})\/?$/;
// NOTE: The timing studio plays ungated audio, which only the local development Worker allows.
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);

function Home({ onOpen }: { onOpen: (code: string) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/room", { method: "POST" });
      const { code: c, hostToken } = (await r.json()) as { code: string; hostToken: string };
      localStorage.setItem(`aarti-host-${c}`, hostToken);
      onOpen(c);
    } catch {
      setError("Could not create a room. Check your connection and try again.");
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-6 px-6 py-10">
      <div>
        <p className="text-6xl font-extrabold text-accent">ॐ</p>
        <h1 className="mt-2 text-4xl font-extrabold leading-tight">Aarti Sangam</h1>
        <p className="mt-2 text-lg text-dim">One screen of lyrics for the whole family, on every phone, in step with the aarti.</p>
      </div>
      <button type="button" disabled={busy} onClick={create} className="h-14 rounded-2xl bg-accent text-xl font-extrabold text-on-accent disabled:opacity-60">
        {busy ? "Creating room" : "Host a pooja"}
      </button>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (/^[A-Za-z2-9]{5}$/.test(code)) onOpen(code.toUpperCase());
        }}
      >
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={5} inputMode="text" autoCapitalize="characters" aria-label="Room code" placeholder="Room code" className="h-14 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-4 text-center text-2xl font-extrabold tracking-[0.3em] placeholder:text-base placeholder:font-semibold placeholder:tracking-normal" />
        <button type="submit" disabled={code.length !== 5} className="h-14 rounded-2xl border border-line bg-surface px-6 text-lg font-extrabold disabled:opacity-40">Join</button>
      </form>
      {error && <p role="alert" className="text-accent">{error}</p>}
    </main>
  );
}

function Room({ code, onHome, prefs, update }: { code: string; onHome: () => void; prefs: Prefs; update: (p: Partial<Prefs>) => void }) {
  const conn = useRoom(code);
  const [all, setAll] = useState<AartiMeta[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    loadIndex().then((i) => setAll(i.aartis)).catch((e: Error) => setFailed(e.message));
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
  if (!conn.room || !all) return <p className="p-6 text-dim">Joining room {code}</p>;
  return conn.room.status === "lobby" ? (
    <Lobby conn={conn} code={code} all={all} prefs={prefs} update={update} />
  ) : (
    <Stage conn={conn} code={code} all={all} prefs={prefs} update={update} />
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
  return match ? <Room key={match[1]} code={(match[1] as string).toUpperCase()} onHome={() => go("/")} prefs={prefs} update={update} /> : <Home onOpen={(c) => go(`/r/${c}`)} />;
}
