import { useState } from "react";
import type { AartiMeta } from "@aarti/shared";
import { importAudio, removeImported, useLocalAudio } from "../lib/offline";
import { Icon, IconButton } from "./ui";

/** Add audio files from this device. They stay on the device and play in step with the room. */
export function AudioFilesSheet({ all, onClose, onChanged }: { all: AartiMeta[]; onClose: () => void; onChanged: () => void }) {
  const local = useLocalAudio();
  const [note, setNote] = useState<string | null>(null);

  const add = async (slug: string, file: File | undefined) => {
    if (!file) return;
    await importAudio(slug, file);
    await local.refresh();
    onChanged();
  };
  const addMany = async (files: FileList | null) => {
    if (!files) return;
    let matched = 0;
    for (const file of Array.from(files)) {
      const name = file.name.toLowerCase();
      // NOTE: A file matches when its name contains the slug, or starts with the slug number, so 01-ganesh.mp3 and 01.mp3 both work.
      const hit = all.find((m) => name.includes(m.slug)) ?? all.find((m) => name.startsWith(m.slug.slice(0, 2)));
      if (hit) {
        await importAudio(hit.slug, file);
        matched++;
      }
    }
    await local.refresh();
    onChanged();
    setNote(`${matched} of ${files.length} files matched an aarti by name.`);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={onClose}>
      <div className="flex max-h-[88dvh] w-full max-w-xl flex-col rounded-t-3xl bg-bg p-4 sm:rounded-3xl" role="dialog" aria-label="My audio" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-2xl font-extrabold">My audio</h2>
          <IconButton label="Close" onClick={onClose}><Icon name="x" /></IconButton>
        </div>
        <p className="mb-3 text-sm text-dim">
          Add the recordings you already have. The files stay on this phone and are never uploaded. The lyrics are timed to the recordings in the Credits list, so a different recording of the same aarti will drift.
        </p>
        <label className="mb-3 flex h-12 cursor-pointer items-center justify-center rounded-2xl bg-accent text-lg font-extrabold text-on-accent">
          Add several files
          <input type="file" accept="audio/*" multiple className="hidden" onChange={(e) => void addMany(e.target.files)} />
        </label>
        {note && <p role="status" className="mb-2 text-sm font-semibold text-accent">{note}</p>}
        <ul className="flex min-h-0 flex-col gap-2 overflow-y-auto">
          {all.map((m) => {
            const have = local.own.includes(m.slug);
            return (
              <li key={m.slug} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-2">
                <div className="min-w-0">
                  <div className="truncate text-lg font-semibold">{m.titleEn}</div>
                  <div className="text-sm text-dim">{have ? "On this device" : local.slugs.includes(m.slug) ? "Saved from the room" : "No file yet"}</div>
                </div>
                {have ? (
                  <button type="button" onClick={() => void removeImported(m.slug).then(local.refresh).then(onChanged)} className="h-10 rounded-xl border border-line px-3 text-sm font-semibold">Remove</button>
                ) : (
                  <label className="flex h-10 cursor-pointer items-center rounded-xl border border-accent bg-accent-soft px-3 text-sm font-extrabold text-accent">
                    Add file
                    <input type="file" accept="audio/*" className="hidden" onChange={(e) => void add(m.slug, e.target.files?.[0])} />
                  </label>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
