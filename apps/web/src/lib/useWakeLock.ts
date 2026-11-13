import { useEffect } from "react";

/** Keeps the screen awake while the lyrics are on screen. The lock drops when the tab hides, so it is taken again on return. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const take = () => {
      if (document.visibilityState !== "visible" || sentinel) return;
      navigator.wakeLock.request("screen").then((s) => {
        if (cancelled) return void s.release();
        sentinel = s;
        s.addEventListener("release", () => {
          sentinel = null;
        });
      }).catch(() => undefined);
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", take);
      void sentinel?.release();
    };
  }, [active]);
}
