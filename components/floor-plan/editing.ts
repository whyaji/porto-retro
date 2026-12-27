import { patchElements } from "@/lib/floor-plan/model/ops";
import type { El, Floor } from "@/lib/floor-plan/model/schema";
import { useStudio } from "@/lib/floor-plan/store";

/** Helpers shared by the property fields. */

/** The shared value of a property, or null when the objects differ. */
export function common<T, V>(list: T[], get: (t: T) => V): V | null {
  const first = get(list[0]);
  return list.every((t) => get(t) === first) ? first : null;
}

export const store = () => useStudio.getState();

/** A live edit starts a drag, so a slider makes one undo step. */
export function live(fn: (f: Floor) => Floor) {
  if (!store().base) store().startDrag();
  store().preview(fn);
}
export const done = () => store().endDrag();

/** Edits typed elements. Each change replaces only the given properties. */
export function editor<T extends El>(els: T[]) {
  const ids = els.map((e) => e.id);
  const wrap = (fn: (e: T) => Partial<T>) => (f: Floor) => patchElements(f, ids, (e) => ({ ...e, ...fn(e as T) }) as El);
  return {
    set: (p: Partial<T>) => store().edit(wrap(() => p)),
    each: (fn: (e: T) => Partial<T>) => store().edit(wrap(fn)),
    live: (p: Partial<T>) => live(wrap(() => p)),
  };
}

export const toggleLayout = () =>
  store().setView((s) => ({ ...s, canvas: { ...s.canvas, layout: !s.canvas.layout } }));
