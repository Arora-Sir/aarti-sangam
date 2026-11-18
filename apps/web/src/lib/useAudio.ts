import { useCallback, useEffect, useRef, useState } from "react";
import { driftAction, positionMs } from "@aarti/shared";
import type { RoomConn } from "./useRoom";
import { savedAudioUrl } from "./offline";

/** Plays the current track on this device and holds it to the shared clock using the drift ladder. */
export function useAudio(conn: RoomConn, code: string, slug: string | undefined, durationMs: number, enabled: boolean, serverAudio: boolean, localKey: string) {
  const el = useRef<HTMLAudioElement | null>(null);
  const [blocked, setBlocked] = useState(false);
  // NOTE: Set when the audio file itself cannot load, for example when the connection drops. A tap then reloads the file instead of retrying a play that cannot work.
  const [failed, setFailed] = useState(false);
  const nudging = useRef(false);
  const lastSeek = useRef(0);
  const room = conn.room;
  const serverNow = conn.serverNow;
  const connRef = useRef(conn);
  connRef.current = conn;
  // NOTE: Time of the last pause or play this hook issued itself, so the element events it causes are not mistaken for the system media controls.
  const ownAt = useRef(0);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  // NOTE: Set while this device waits for the room to confirm a pause or a resume it asked for.
  const awaiting = useRef<{ status: "paused" | "playing"; until: number } | null>(null);
  // NOTE: Set when the sync loop starts the audio, so the first moment of real playback can be checked against the room clock.
  const resync = useRef(false);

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

  /** Starts the audio at the room position from inside a tap. Used when a refresh left the browser refusing sound until the page is touched. */
  const start = useCallback(() => {
    const a = el.current;
    const c = connRef.current;
    if (!a || !c.room || c.room.status !== "playing") return unlock();
    a.currentTime = positionMs(c.room, c.serverNow()) / 1000;
    ownAt.current = Date.now();
    resync.current = true;
    a.play().then(() => setBlocked(false)).catch(() => setBlocked(true));
  }, [unlock]);

  // NOTE: After a refresh the browser blocks sound until a real tap or key press. The first tap or key while blocked only starts the audio. It is swallowed before anything else sees it, so it cannot jump the room to a lyric line or press a button. A scroll or swipe never counts, and if the audio still cannot start, the next tap behaves normally.
  useEffect(() => {
    if (!blocked) return;
    const swallow = (e: Event) => {
      e.stopPropagation();
      e.preventDefault();
      start();
    };
    document.addEventListener("click", swallow, { capture: true, once: true });
    document.addEventListener("keydown", swallow, { capture: true, once: true });
    return () => {
      document.removeEventListener("click", swallow, { capture: true });
      document.removeEventListener("keydown", swallow, { capture: true });
    };
  }, [blocked, start]);

  // NOTE: The lock screen, a headset button or the notification shade pause the element directly. That pauses the whole room for a host, a helper and any guest the host allowed. Otherwise the sync loop restarts the audio so the phone stays in step.
  useEffect(() => {
    const a = el.current;
    if (!a) return;
    const external = () => Date.now() - ownAt.current > 1000;
    const allowed = () => connRef.current.isController || connRef.current.room?.guestPause === true;
    const onPause = () => {
      if (!external() || a.ended || connRef.current.room?.status !== "playing" || !allowed()) return;
      // NOTE: The room answers a moment later. Until it does, the sync loop must not see a paused element in a playing room and start it again.
      awaiting.current = { status: "paused", until: Date.now() + 3000 };
      connRef.current.send({ k: "pause" });
    };
    const onPlay = () => {
      if (!external()) return;
      // NOTE: With the audio switched off here, the element keeps its media notification. A play from the lock screen must not start sound that the room clock is not driving.
      if (!enabledRef.current) {
        ownAt.current = Date.now();
        a.pause();
        return;
      }
      if (!allowed() || connRef.current.room?.status !== "paused") return;
      const c = connRef.current;
      // NOTE: A resume from the lock screen continues from where this element stopped. The room resumes from its own paused position, so start from that one.
      if (c.room) a.currentTime = positionMs(c.room, c.serverNow()) / 1000;
      awaiting.current = { status: "playing", until: Date.now() + 3000 };
      c.send({ k: "play" });
    };
    // NOTE: Starting after a seek takes a moment on a phone, so the first position is a little late. The audio is buffered by then, and a second seek lands almost at once, which closes the gap now instead of through a slow speed nudge.
    const onPlaying = () => {
      setFailed(false);
      if (!resync.current) return;
      resync.current = false;
      const c = connRef.current;
      if (!c.room || c.room.status !== "playing") return;
      const expected = positionMs(c.room, c.serverNow());
      if (Math.abs(a.currentTime * 1000 - expected) > 100) a.currentTime = expected / 1000;
    };
    a.addEventListener("pause", onPause);
    a.addEventListener("play", onPlay);
    const onError = () => setFailed(true);
    a.addEventListener("playing", onPlaying);
    a.addEventListener("error", onError);
    return () => {
      a.removeEventListener("pause", onPause);
      a.removeEventListener("play", onPlay);
      a.removeEventListener("playing", onPlaying);
      a.removeEventListener("error", onError);
    };
  }, []);

  // NOTE: The lock screen and the notification act through the media session. Handling the actions here means a press on a phone that is not driven by the room does nothing to the sound, instead of fighting the element. The state shown on the notification follows the room.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    const act = (status: "paused" | "playing", k: "play" | "pause") => () => {
      const c = connRef.current;
      if (!enabledRef.current || c.room?.status !== status) return;
      if (!c.isController && c.room.guestPause !== true) return;
      c.send({ k });
    };
    try {
      ms.setActionHandler("play", act("paused", "play"));
      ms.setActionHandler("pause", act("playing", "pause"));
    } catch {
      // NOTE: A browser that lacks the media session actions keeps the element level handling above.
    }
    return () => {
      try {
        ms.setActionHandler("play", null);
        ms.setActionHandler("pause", null);
      } catch {
        // NOTE: Nothing to undo when the actions were never accepted.
      }
    };
  }, []);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = enabled && room ? (room.status === "playing" ? "playing" : "paused") : "none";
  }, [enabled, room?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const a = el.current;
    if (!a || !slug) return;
    let blobUrl: string | null = null;
    let cancelled = false;
    // NOTE: A device that saved the audio plays the local copy, so playback survives the wifi dropping mid-pooja.
    void savedAudioUrl(slug).then((local) => {
      if (cancelled) return;
      blobUrl = local;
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
      const wait = awaiting.current;
      if (wait) {
        // NOTE: This device just asked the room to pause or resume. Hold still until the room agrees or three seconds pass.
        if (room.status === wait.status || Date.now() > wait.until) awaiting.current = null;
        else return;
      }
      const expectedMs = positionMs(room, serverNow());
      if (room.status !== "playing" || expectedMs < 0 || expectedMs >= durationMs) {
        if (!a.paused) {
          ownAt.current = Date.now();
          a.pause();
        }
        return;
      }
      if (a.paused) {
        a.currentTime = expectedMs / 1000;
        a.playbackRate = room.rate ?? 1;
        ownAt.current = Date.now();
        resync.current = true;
        a.play().then(() => setBlocked(false)).catch((e: unknown) => (e as Error).name === "NotAllowedError" ? setBlocked(true) : (e as Error).name === "NotSupportedError" && setFailed(true));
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

  /** Loads the audio file again. Runs from a tap, and the sync loop then starts it at the room position. */
  const retry = useCallback(() => {
    const a = el.current;
    if (!a) return;
    setFailed(false);
    ownAt.current = Date.now();
    a.load();
  }, []);

  return { blocked, failed, unlock, start, retry };
}
