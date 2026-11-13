// Shapes of the files the content pipeline writes under content/aartis/<slug>/.

export interface AartiMeta {
  slug: string;
  youtubeId: string;
  pdfNumber: string;
  titleHi: string;
  titleEn: string;
  artist: string;
  channel: string;
  kind: "aarti" | "bhajan";
  audio: string;
  durationMs: number | null;
  lineCount: number;
  lyricsReviewed: boolean;
}

export interface WordTiming {
  t: string;
  s: number;
  e: number;
}

export interface LineTiming {
  i: number;
  s: number;
  e: number;
  w: WordTiming[];
}

/** One aarti ready to render. Times are in seconds, matching the aligner output. */
export interface AartiContent {
  meta: AartiMeta;
  lines: string[];
  roman: string[];
  timings: LineTiming[];
}

export interface ContentIndex {
  aartis: AartiMeta[];
  // NOTE: False on a lyrics-only deployment, where the audio controls are hidden.
  hasAudio?: boolean;
}
