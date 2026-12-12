import { useEffect, useMemo, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { mergeOrder, type AartiMeta } from "@aarti/shared";
import { Icon, fmt } from "./ui";

const ORDER_KEY = "aarti-order";

function readOrder(): string[] {
  try {
    return JSON.parse(localStorage.getItem(ORDER_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

interface RowProps {
  meta: AartiMeta;
  checked: boolean;
  canEdit: boolean;
  current: boolean;
  onToggle: () => void;
  /** Set for a ticked row the host may open, so a tap on its title plays that aarti now. */
  onOpen?: () => void;
}

function Row({ meta, checked, canEdit, current, onToggle, onOpen }: RowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: meta.slug, disabled: !canEdit });
  const names = (
    <>
      <span className={`block truncate text-lg font-semibold leading-tight ${checked ? "text-fg" : "text-dim"}`}>{meta.titleHi}</span>
      <span className="block truncate text-sm text-dim">
        {meta.titleEn}
        {meta.kind === "bhajan" && <span className="ml-2 rounded-md bg-accent-soft px-1.5 py-0.5 text-xs font-semibold text-accent">Chalisa</span>}
      </span>
    </>
  );
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-2 rounded-2xl border px-2 py-2 ${current ? "border-accent bg-accent-soft" : checked ? "border-line bg-surface" : "border-dashed border-line opacity-60"} ${isDragging ? "z-10 shadow-lg" : ""}`}
    >
      {canEdit ? (
        <button type="button" aria-label={`Drag to reorder ${meta.titleEn}`} className="flex h-11 w-9 touch-none items-center justify-center text-dim" {...attributes} {...listeners}>
          <Icon name="grip" />
        </button>
      ) : (
        <span className="w-2" />
      )}
      {canEdit && <input type="checkbox" checked={checked} onChange={onToggle} aria-label={`Include ${meta.titleEn}`} className="h-6 w-6 accent-[var(--accent)]" />}
      {onOpen ? (
        <button type="button" onClick={onOpen} aria-label={`Go to ${meta.titleEn}`} aria-current={current ? "true" : undefined} className="min-w-0 flex-1 rounded-xl py-1 text-left">
          {names}
        </button>
      ) : (
        <div className="min-w-0 flex-1">{names}</div>
      )}
      <span className="pr-1 text-sm tabular-nums text-dim">{meta.durationMs ? fmt(meta.durationMs) : ""}</span>
    </li>
  );
}

interface Props {
  all: AartiMeta[];
  selected: string[];
  canEdit: boolean;
  currentSlug?: string;
  onChange: (slugs: string[]) => void;
  /** When given, the host can tap a ticked aarti to jump straight to it. */
  onOpen?: (slug: string) => void;
}

/** Pick and reorder aartis in one list. Every row can be dragged, and unticked rows stay dimmed in their place. */
export function Setlist({ all, selected, canEdit, currentSlug, onChange, onOpen }: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const allSlugs = useMemo(() => all.map((m) => m.slug), [all]);
  const bySlug = useMemo(() => new Map(all.map((m) => [m.slug, m])), [all]);
  const [order, setOrder] = useState(() => mergeOrder(readOrder(), selected, allSlugs));

  const selectedKey = selected.join(",");
  useEffect(() => {
    setOrder((o) => mergeOrder(o, selected, allSlugs));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey, allSlugs]);

  const commit = (nextOrder: string[], nextSelected: Set<string>) => {
    setOrder(nextOrder);
    try {
      localStorage.setItem(ORDER_KEY, JSON.stringify(nextOrder));
    } catch {
      // NOTE: Storage can be blocked in private browsing, and the order then lasts for the session only.
    }
    onChange(nextOrder.filter((s) => nextSelected.has(s)));
  };
  const toggle = (slug: string) => {
    const next = new Set(selected);
    if (!next.delete(slug)) next.add(slug);
    commit(order, next);
  };
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    commit(arrayMove(order, order.indexOf(String(e.active.id)), order.indexOf(String(e.over.id))), new Set(selected));
  };

  // Guests see only what is selected, in the room's order.
  const rows = canEdit ? order : selected;
  const sel = new Set(selected);
  return (
    <>
      {canEdit && onOpen && <p className="mb-2 text-sm text-dim">Tap an aarti to play it now. Drag the handle to change the order.</p>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={rows} strategy={verticalListSortingStrategy}>
          <ol className="flex flex-col gap-2">
            {rows.map((slug) => {
              const meta = bySlug.get(slug);
              return meta ? (
                <Row key={slug} meta={meta} checked={sel.has(slug)} canEdit={canEdit} current={slug === currentSlug} onToggle={() => toggle(slug)} onOpen={canEdit && onOpen && sel.has(slug) ? () => onOpen(slug) : undefined} />
              ) : null;
            })}
          </ol>
        </SortableContext>
      </DndContext>
    </>
  );
}
