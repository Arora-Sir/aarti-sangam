import type { AartiMeta } from "@aarti/shared";
import { REPO_URL } from "../config";
import { Icon, IconButton } from "./ui";

/** Every recording used, with its artist and channel and a link to the original video. */
export function CreditsSheet({ all, onClose }: { all: AartiMeta[]; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={onClose}>
      <div className="flex max-h-[88dvh] w-full max-w-xl flex-col rounded-t-3xl bg-bg p-4 sm:rounded-3xl" role="dialog" aria-label="Credits" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-2xl font-extrabold">Credits</h2>
          <IconButton label="Close" onClick={onClose}><Icon name="x" /></IconButton>
        </div>
        <p className="mb-3 text-sm text-dim">
          The words are traditional devotional texts. The recordings belong to their artists and labels. Tap the YouTube icon to listen at the source.
        </p>
        <ul className="flex min-h-0 flex-col gap-2 overflow-y-auto">
          {all.map((m) => (
            <li key={m.slug} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
              <div className="min-w-0">
                <div className="truncate text-lg font-semibold">{m.titleEn}</div>
                <div className="truncate text-sm text-dim">{m.artist}, {m.channel}</div>
              </div>
              <a href={`https://www.youtube.com/watch?v=${m.youtubeId}`} target="_blank" rel="noreferrer" aria-label={`Open ${m.titleEn} on YouTube`} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-line text-accent">
                <Icon name="youtube" />
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-dim">
          To ask for a recording to be removed, or to correct a credit,{" "}
          <a className="font-semibold text-accent underline" href={`${REPO_URL}/issues/new/choose`} target="_blank" rel="noreferrer">open an issue</a>{" "}
          or write to <a className="font-semibold text-accent underline" href="mailto:contact@mohitarora.me">contact@mohitarora.me</a>.
        </p>
      </div>
    </div>
  );
}
