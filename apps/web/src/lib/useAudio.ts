import { useCallback, useEffect, useRef, useState } from "react";
import { driftAction, positionMs } from "@aarti/shared";
import type { RoomConn } from "./useRoom";

/** Plays the current track on this device and holds it to the shared clock using the drift ladder. */
export function useAudio(conn: RoomConn, code: string, slug: string | undefined, durationMs: number, enabled: boolean) {
  const el = useRef<HTMLAudioElement | null>(null);
  const [blocked, setBlocked] = useState(false);
  const room = conn.room;
  const serverNow = conn.serverNow;

  if (!el.current && typeof Audio !== "undefined") {
    el.current = new Audio();
    el.current.preload = "auto";
  }

  /** Must run inside a tap. iOS only lets an audio element play later if it was started by a user gesture once. */
  const unlock = useCallback(() => {
    const a = el.current;
    if (!a) return;
    a.play().then(() => a.pause()).catch(() => undefined);
    setBlocked(false);
  }, []);

  useEffect(() => {
    const a = el.current;
    if (!a || !slug) return;
    const src = `/media/${slug}.mp3?room=${code}`;
    if (!a.src.endsWith(src)) a.src = src;
  }, [slug, code]);

  useEffect(() => {
    const a = el.current;
    if (!a) return;
    if (!enabled) {
      a.pause();
      return;
    }
    const timer = setInterval(() => {
      if (!room || !slug) return;
      const expectedMs = positionMs(room, serverNow());
      if (room.status !== "playing" || expectedMs < 0 || expectedMs >= durationMs) {
        if (!a.paused) a.pause();
        return;
      }
      if (a.paused) {
        a.currentTime = expectedMs / 1000;
        a.play().then(() => setBlocked(false)).catch(() => setBlocked(true));
        return;
      }
      const action = driftAction(a.currentTime * 1000 - expectedMs);
      if (action.kind === "seek") a.currentTime = expectedMs / 1000;
      a.playbackRate = action.kind === "rate" ? action.rate : 1;
    }, 400);
    return () => clearInterval(timer);
  }, [enabled, room, slug, durationMs, serverNow]);

  return { blocked, unlock };
}
