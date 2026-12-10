import { useCallback, useEffect, useState } from "react";

export type Theme = "white" | "light" | "dark" | "black";
export type Script = "hi" | "roman" | "both";

export interface Prefs {
  size: number;
  bold: boolean;
  theme: Theme;
  script: Script;
  offsetMs: number;
  audio: boolean;
  /** Only the transport buttons and the lyrics, for older relatives and children. */
  simple: boolean;
}

/** Lyric font sizes in rem, from compact phone reading to a TV across the room. */
export const SIZES = [1.15, 1.4, 1.7, 2.05, 2.5, 3.0, 3.7];

const THEME_COLOR: Record<Theme, string> = { white: "#ffffff", light: "#fbf6ea", dark: "#1b1712", black: "#000000" };
const KEY = "aarti-prefs";
const DEFAULTS: Prefs = { size: 2, bold: false, theme: "light", script: "both", offsetMs: 0, audio: false, simple: false };

const HOSTED_KEY = "aarti-hosted";

/** A first time host starts with audio on. A later choice to mute is kept. */
export function startHostAudio(update: (patch: Partial<Prefs>) => void) {
  try {
    if (localStorage.getItem(HOSTED_KEY)) return;
    localStorage.setItem(HOSTED_KEY, "1");
  } catch {
    // NOTE: With storage blocked the host turns audio on with the speaker button.
    return;
  }
  // NOTE: The change goes through the live preferences, so the speaker button shows it without a reload.
  update({ audio: true });
}

function read(): Prefs {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>;
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    return { ...DEFAULTS, theme: prefersDark ? "dark" : "light", ...stored };
  } catch {
    return DEFAULTS;
  }
}

/** Reading preferences live on the device and never travel through the room. */
export function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs>(read);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = prefs.theme;
    // NOTE: The browser or installed app paints its status bar with this colour, so it must follow the page theme.
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[prefs.theme]);
    root.style.setProperty("--lyric-size", `${(SIZES[prefs.size] ?? 1.7) * (prefs.bold ? 0.94 : 1)}rem`);
    root.style.setProperty("--lyric-weight", prefs.bold ? "800" : "500");
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      // NOTE: Storage can be blocked in private browsing, and the preferences simply last for the session.
    }
  }, [prefs]);

  const update = useCallback((patch: Partial<Prefs>) => setPrefs((p) => ({ ...p, ...patch })), []);
  return { prefs, update };
}
