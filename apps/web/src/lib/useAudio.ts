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
  const connRef = useRef(conn);
  connRef.current = conn;
  // NOTE: Time of the last pause or play this hook issued itself, so the element events it causes are not mistaken for the system media controls.
  const ownAt = useRef(0);
  // NOTE: Set when this device was paused from outside the page, which keeps the sync loop from restarting the audio until the room itself pauses.
  const held = useRef(false);
  const [heldUi, setHeldUi] = useState(false);
  const setHeld = useCallback((v: boolean) => {
    held.current = v;
    setHeldUi(v);
  }, []);

  if (!el.current && typeof Audio !== "undefined") {
    el.current = new Audio();
    el.current.preload = "auto";
  }

  /** Must run inside a tap. iOS only lets an audio element play later if it was started by a user gesture once. */
  const unlock = useCallback(() => {
    const a = el.current;
    if (!a) return;
    ownAt.current = Date.now();
    a.play().then(() => {
      ownAt.current = Date.now();
      a.pause();
    }).catch(() => undefined);
    setBlocked(false);
  }, []);

  // NOTE: The lock screen, a headset button or the notification shade pause the element directly. A host or helper pauses the whole room, anyone else pauses only this device.
  useEffect(() => {
    const a = el.current;
    if (!a) return;
    const external = () => Date.now() - ownAt.current > 1000;
    const onPause = () => {
      if (!external() || a.ended || connRef.current.room?.status !== "playing") return;
      if (connRef.current.isController) connRef.current.send({ k: "pause" });
      // NOTE: A guest pause only sticks when the host allows it. Otherwise the sync loop restarts the audio so every phone stays in step.
      else if (connRef.current.room?.guestPause) setHeld(true);
    };
    const onPlay = () => {
      if (!external()) return;
      setHeld(false);
      const c = connRef.current;
      if (c.isController && c.room?.status === "paused") c.send({ k: "play" });
    };
    a.addEventListener("pause", onPause);
    a.addEventListener("play", onPlay);
    return () => {
      a.removeEventListener("pause", onPause);
      a.removeEventListener("play", onPlay);
    };
  }, [setHeld]);

  useEffect(() => {
    const a = el.current;
    if (!a || !slug) return;
    let blobUrl: string | null = null;
    let cancelled = false;
    // NOTE: A device that saved the audio plays the local copy, so playback survives the wifi dropping mid-pooja.
    void savedAudioUrl(slug).then((local) => {
      if (cancelled) return;
      blobUrl = local;
      setHeld(false);
      ownAt.current = Date.now();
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
      ownAt.current = Date.now();
      a.pause();
      return;
    }
    const timer = setInterval(() => {
      if (!room || !slug || !a.getAttribute("src")) return;
      const expectedMs = positionMs(room, serverNow());
      if (room.status !== "playing" || expectedMs < 0 || expectedMs >= durationMs) {
        // NOTE: A pause from outside the page lasts until the room pauses or the track changes, then the next play resumes normally.
        if (room.status !== "playing" && held.current) setHeld(false);
        if (!a.paused) {
          ownAt.current = Date.now();
          a.pause();
        }
        return;
      }
      if (a.paused) {
        if (held.current) return;
        a.currentTime = expectedMs / 1000;
        a.playbackRate = room.rate ?? 1;
        ownAt.current = Date.now();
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

  /** Ends a pause that came from outside the page. Runs from a tap, and the sync loop then restarts the audio at the room position. */
  const resume = useCallback(() => setHeld(false), [setHeld]);

  /** Pauses only this phone, from the on-screen button. The pause lasts until resume, a new track or the room pausing. */
  const pauseHere = useCallback(() => {
    const a = el.current;
    if (!a) return;
    ownAt.current = Date.now();
    a.pause();
    setHeld(true);
  }, [setHeld]);

  return { blocked, unlock, held: heldUi, resume, pauseHere };
}
