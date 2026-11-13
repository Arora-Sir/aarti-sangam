import { useCallback, useEffect, useRef, useState } from "react";
import { driftAction, positionMs } from "@aarti/shared";
import type { RoomConn } from "./useRoom";
import { savedAudioUrl } from "./offline";

/** Plays the current track on this device and holds it to the shared clock using the drift ladder. */
export function useAudio(conn: RoomConn, code: string, slug: string | undefined, durationMs: number, enabled: boolean, serverAudio: boolean, localKey: string) {
  const el = useRef<HTMLAudioElement | null>(null);
  const [blocked, setBlocked] = useState(false);
  const nudging = useRef(false);
  const lastSeek = useRef(0);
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
    let blobUrl: string | null = null;
    let cancelled = false;
    // NOTE: A device that saved the audio plays the local copy, so playback survives the wifi dropping mid-pooja.
    void savedAudioUrl(slug).then((local) => {
      if (cancelled) return;
      blobUrl = local;
      // NOTE: A lyrics-only deployment has no server audio, so a track with no file on this device stays silent.
      if (local) a.src = local;
      else if (serverAudio) a.src = `/media/${slug}.mp3?room=${code}`;
      else a.removeAttribute("src");
    });
    return () => {
      cancelled = true;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [slug, code, serverAudio, localKey]);

  useEffect(() => {
    const a = el.current;
    if (!a) return;
    if (!enabled) {
      a.pause();
      return;
    }
    const timer = setInterval(() => {
      if (!room || !slug || !a.getAttribute("src")) return;
      const expectedMs = positionMs(room, serverNow());
      if (room.status !== "playing" || expectedMs < 0 || expectedMs >= durationMs) {
        if (!a.paused) a.pause();
        return;
      }
      if (a.paused) {
        a.currentTime = expectedMs / 1000;
        a.playbackRate = room.rate ?? 1;
        a.play().then(() => setBlocked(false)).catch(() => setBlocked(true));
        return;
      }
      const action = driftAction(a.currentTime * 1000 - expectedMs, nudging.current);
      // NOTE: A seek restarts the decoder and clicks audibly, so repeated seeks are spaced out and the rate nudge handles the rest.
      if (action.kind === "seek" && Date.now() - lastSeek.current > 3000) {
        a.currentTime = expectedMs / 1000;
        lastSeek.current = Date.now();
      }
      nudging.current = action.kind === "rate";
      const base = room.rate ?? 1;
      const want = action.kind === "rate" ? base * action.rate : base;
      if (a.playbackRate !== want) a.playbackRate = want;
    }, 400);
    return () => clearInterval(timer);
  }, [enabled, room, slug, durationMs, serverNow]);

  return { blocked, unlock };
}
