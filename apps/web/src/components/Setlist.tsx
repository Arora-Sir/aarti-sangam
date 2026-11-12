import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { AartiMeta } from "@aarti/shared";
import { Icon, fmt } from "./ui";

interface RowProps {
  meta: AartiMeta;
  checked: boolean;
  sortable: boolean;
  canEdit: boolean;
  current: boolean;
  onToggle: () => void;
}

function Row({ meta, checked, sortable, canEdit, current, onToggle }: RowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: meta.slug, disabled: !sortable || !canEdit });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-2 rounded-2xl border px-2 py-2 ${current ? "border-accent bg-accent-soft" : checked ? "border-line bg-surface" : "border-dashed border-line"} ${isDragging ? "z-10 opacity-90 shadow-lg" : ""}`}
    >
      {sortable && canEdit ? (
        <button type="button" aria-label={`Drag to reorder ${meta.titleEn}`} className="flex h-11 w-9 touch-none items-center justify-center text-dim" {...attributes} {...listeners}>
          <Icon name="grip" />
        </button>
      ) : (
        <span className="w-2" />
      )}
      {canEdit && (
        <input type="checkbox" checked={checked} onChange={onToggle} aria-label={`Include ${meta.titleEn}`} className="h-6 w-6 accent-[var(--accent)]" />
      )}
      <div className="min-w-0 flex-1">
        <div className={`truncate text-lg font-semibold leading-tight ${checked || !canEdit ? "text-fg" : "text-dim"}`}>{meta.titleHi}</div>
        <div className="truncate text-sm text-dim">
          {meta.titleEn}
          {meta.kind === "bhajan" && <span className="ml-2 rounded-md bg-accent-soft px-1.5 py-0.5 text-xs font-semibold text-accent">Chalisa</span>}
        </div>
      </div>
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
}

/** Pick and reorder aartis. Selected aartis are draggable by their handle, the rest sit below with a checkbox. */
export function Setlist({ all, selected, canEdit, currentSlug, onChange }: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const bySlug = new Map(all.map((m) => [m.slug, m]));
  const chosen = selected.map((s) => bySlug.get(s)).filter((m): m is AartiMeta => !!m);
  const rest = all.filter((m) => !selected.includes(m.slug));

  const toggle = (slug: string) => onChange(selected.includes(slug) ? selected.filter((s) => s !== slug) : [...selected, slug]);
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    onChange(arrayMove(selected, selected.indexOf(String(e.active.id)), selected.indexOf(String(e.over.id))));
  };

  return (
    <div className="flex flex-col gap-3">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={selected} strategy={verticalListSortingStrategy}>
          <ol className="flex flex-col gap-2">
            {chosen.map((m) => (
              <Row key={m.slug} meta={m} checked sortable canEdit={canEdit} current={m.slug === currentSlug} onToggle={() => toggle(m.slug)} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {canEdit && rest.length > 0 && (
        <>
          <div className="px-1 text-sm font-semibold text-dim">Not in this pooja</div>
          <ul className="flex flex-col gap-2">
            {rest.map((m) => (
              <Row key={m.slug} meta={m} checked={false} sortable={false} canEdit current={false} onToggle={() => toggle(m.slug)} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
