/**
 * Full order of every aarti, selected or not. Unselected aartis keep their slot, and the selected ones fill the remaining
 * slots in the room's order. That is what lets a ticked-off aarti come back to the exact place it left.
 */
export function mergeOrder(prev: string[], selected: string[], all: string[]): string[] {
  const sel = new Set(selected);
  const base = [...new Set([...prev.filter((s) => all.includes(s)), ...all])];
  const queue = selected.filter((s) => base.includes(s));
  return base.map((s) => (sel.has(s) ? (queue.shift() as string) : s));
}
