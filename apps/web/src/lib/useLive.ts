import { useEffect, useState } from "react";
import { activeLine, positionMs, type LineTiming } from "@aarti/shared";
import type { RoomConn } from "./useRoom";

export interface Live {
  /** Position inside the current track, in ms, after the per-device lyric offset. */
  posMs: number;
  line: number;
  word: number;
}

/** Derives the active line and word from the shared clock. State updates only when the line, word or whole second changes. */
export function useLive(conn: RoomConn, timings: LineTiming[] | undefined, offsetMs: number): Live {
  const [live, setLive] = useState<Live>({ posMs: 0, line: -1, word: -1 });
  const room = conn.room;
  const serverNow = conn.serverNow;

  useEffect(() => {
    if (!room || !timings) return;
    const starts = timings.map((l) => l.s * 1000);
    let raf = 0;
    const tick = () => {
      const posMs = positionMs(room, serverNow()) + offsetMs;
      const line = activeLine(starts, posMs);
      const words = line >= 0 ? timings[line]?.w ?? [] : [];
      let word = -1;
      for (let i = 0; i < words.length; i++) if ((words[i]?.s ?? 0) * 1000 <= posMs) word = i;
      setLive((prev) => (prev.line === line && prev.word === word && Math.floor(prev.posMs / 1000) === Math.floor(posMs / 1000) ? prev : { posMs, line, word }));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [room, timings, offsetMs, serverNow]);

  return live;
}
