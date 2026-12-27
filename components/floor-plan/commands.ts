import type { IconType } from "react-icons";
import {
  TbArrowBarToRight, TbArrowsJoin, TbBoxMultiple, TbClipboard, TbCopy, TbCut, TbEyeOff, TbFlipHorizontal, TbFlipVertical,
  TbLayersSelectedBottom, TbLayoutAlignBottom, TbLayoutAlignCenter, TbLayoutAlignLeft, TbLayoutAlignMiddle, TbLayoutAlignRight,
  TbLayoutAlignTop, TbLayoutDistributeHorizontal, TbLayoutDistributeVertical, TbLock, TbLockOpen, TbRotateClockwise,
  TbSlice, TbStack2, TbStackPop, TbSwitchHorizontal, TbSwitchVertical, TbTrash,
} from "react-icons/tb";
import { axisOf } from "@/lib/floor-plan/geometry/walls";
import { boxOf, type Box, type Pt } from "@/lib/floor-plan/geometry/vec";
import { elementPoints, selectionBox } from "@/lib/floor-plan/model/derive";
import { editableIds, extendWall, flipElements, joinWalls, moveElements, patchElements, rotateElements, splitWall } from "@/lib/floor-plan/model/ops";
import type { El, Floor, Wall } from "@/lib/floor-plan/model/schema";
import { currentFloor, useStudio } from "@/lib/floor-plan/store";

/** Commands on the selection. The toolbar, the menu, and the keyboard share them. */
export interface Command {
  id: string;
  label: string;
  icon: IconType;
  keys?: string;
  group: "edit" | "turn" | "wall" | "opening" | "align" | "order" | "state";
  /** Shown in the floating toolbar, not only in the menu. */
  pinned?: boolean;
  danger?: boolean;
  run(): void;
}

const store = () => useStudio.getState();

/** Edits the unlocked part of the selection as one undo step. */
export function change(fn: (f: Floor, ids: string[]) => Floor | null, failure?: string) {
  const s = store();
  const floor = currentFloor();
  const ids = editableIds(s.project, floor, s.selection);
  if (!ids.length) {
    if (s.selection.length) s.toast("This object is locked");
    return;
  }
  const next = fn(floor, ids);
  if (next) s.edit(() => next);
  else if (failure) s.toast(failure, "error");
}

function pivot(floor: Floor, ids: string[]): Pt {
  const only = ids.length === 1 ? floor.elements.find((e) => e.id === ids[0]) : undefined;
  if (only?.type === "item" || only?.type === "note") return { x: only.x, y: only.y };
  const b = selectionBox(floor, ids);
  return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
}

export const rotateSelection = (deg: number) => change((f, ids) => rotateElements(f, ids, deg, pivot(f, ids)));
export const flipSelection = (axis: "x" | "y") => change((f, ids) => flipElements(f, ids, axis, pivot(f, ids)));

export function nudge(dx: number, dy: number) {
  change((f, ids) => moveElements(f, ids, { x: dx, y: dy }));
}

type Side = "left" | "centre" | "right" | "top" | "middle" | "bottom";
const movable = (e: El) => e.type === "item" || e.type === "note" || e.type === "wall" || e.type === "line" || e.type === "zone" || e.type === "land";

function boxes(floor: Floor, ids: string[]): [string, Box][] {
  const wanted = new Set(ids);
  return floor.elements.filter((e) => wanted.has(e.id) && movable(e)).map((e) => [e.id, boxOf(elementPoints(floor, e))]);
}

export const align = (side: Side) => change((floor, ids) => {
  const all = selectionBox(floor, ids);
  return boxes(floor, ids).reduce((f, [id, b]) => {
    const d = { x: 0, y: 0 };
    if (side === "left") d.x = all.x0 - b.x0;
    else if (side === "right") d.x = all.x1 - b.x1;
    else if (side === "centre") d.x = (all.x0 + all.x1 - b.x0 - b.x1) / 2;
    else if (side === "top") d.y = all.y0 - b.y0;
    else if (side === "bottom") d.y = all.y1 - b.y1;
    else d.y = (all.y0 + all.y1 - b.y0 - b.y1) / 2;
    return moveElements(f, [id], d, false);
  }, floor);
});

/** Equal gaps between the objects. The outer two stay in place. */
export const distribute = (axis: "x" | "y") => change((floor, ids) => {
  const [lo, hi] = axis === "x" ? (["x0", "x1"] as const) : (["y0", "y1"] as const);
  const list = boxes(floor, ids).sort((m, n) => m[1][lo] + m[1][hi] - n[1][lo] - n[1][hi]);
  if (list.length < 3) return null;
  const span = list[list.length - 1][1][hi] - list[0][1][lo];
  const gap = (span - list.reduce((s, [, b]) => s + b[hi] - b[lo], 0)) / (list.length - 1);
  let at = list[0][1][lo];
  return list.reduce((f, [id, b]) => {
    const d = at - b[lo];
    at += b[hi] - b[lo] + gap;
    return moveElements(f, [id], axis === "x" ? { x: d, y: 0 } : { x: 0, y: d }, false);
  }, floor);
}, "Select at least three objects");

const reorder = (front: boolean) => change((f, ids) => {
  const chosen = new Set(ids);
  const picked = f.elements.filter((e) => chosen.has(e.id));
  const rest = f.elements.filter((e) => !chosen.has(e.id));
  return { ...f, elements: front ? [...rest, ...picked] : [...picked, ...rest] };
});

/** Works on locked objects too, so it can unlock them. */
export function toggleLock() {
  const s = store();
  const chosen = new Set(s.selection);
  const locked = !currentFloor().elements.filter((e) => chosen.has(e.id)).every((e) => e.locked);
  s.edit((f) => patchElements(f, chosen, (e) => ({ ...e, locked })));
}

export function hideSelection() {
  const s = store();
  const chosen = new Set(s.selection);
  if (!chosen.size) return;
  s.edit((f) => patchElements(f, chosen, (e) => ({ ...e, hidden: true })));
  s.select([]);
  s.toast("Hidden. Show it again from the Layers panel");
}

export function cut() {
  const s = store();
  if (s.copy()) s.remove();
}

const flipOpening = (part: "hinge" | "side") => change((f, ids) =>
  patchElements(f, ids, (e) => {
    if (e.type !== "opening") return e;
    return part === "side" ? { ...e, side: e.side === 1 ? -1 : 1 } : { ...e, hinge: e.hinge === "left" ? "right" : "left" };
  }));

const oneWall = (floor: Floor, ids: string[]): Wall | null => {
  const walls = floor.elements.filter((e): e is Wall => e.type === "wall" && ids.includes(e.id));
  return walls.length === 1 ? walls[0] : null;
};

export function commandsFor(els: El[]): Command[] {
  const s = store();
  const out: Command[] = [];
  const add = (group: Command["group"], id: string, label: string, icon: IconType, run: () => void, more: Partial<Command> = {}) =>
    out.push({ group, id, label, icon, run, ...more });
  const walls = els.filter((e) => e.type === "wall");
  const openings = els.filter((e) => e.type === "opening");
  const free = els.filter(movable);

  const copyable = els.some((e) => e.type !== "land");
  if (copyable) {
    add("edit", "cut", "Cut", TbCut, cut, { keys: "Ctrl+X" });
    add("edit", "copy", "Copy", TbCopy, () => { s.copy(); }, { keys: "Ctrl+C" });
  }
  if (s.clipboard.length) add("edit", "paste", "Paste", TbClipboard, () => s.paste(), { keys: "Ctrl+V" });
  if (!els.length) return out;
  if (copyable) add("edit", "duplicate", "Duplicate", TbStack2, s.duplicate, { keys: "Ctrl+D", pinned: true });
  add("edit", "delete", "Delete", TbTrash, s.remove, { keys: "Del", pinned: true, danger: true });

  if (free.length) {
    add("turn", "rotate", "Rotate 90°", TbRotateClockwise, () => rotateSelection(90), { keys: "R", pinned: true });
    add("turn", "flip-x", "Flip horizontally", TbFlipHorizontal, () => flipSelection("x"), { keys: "X", pinned: true });
    add("turn", "flip-y", "Flip vertically", TbFlipVertical, () => flipSelection("y"), { keys: "Y", pinned: true });
  }
  if (openings.length) {
    add("opening", "hinge", "Swap hinge side", TbSwitchHorizontal, () => flipOpening("hinge"), { keys: "F", pinned: true });
    add("opening", "side", "Open to the other side", TbSwitchVertical, () => flipOpening("side"), { keys: "Shift+F", pinned: true });
  }
  if (walls.length === 1 && els.length === 1) {
    add("wall", "split", "Split in the middle", TbSlice, () => change((f, ids) => {
      const w = oneWall(f, ids);
      return w && splitWall(f, w.id, axisOf(w).length / 2);
    }), { pinned: true });
    add("wall", "extend", "Extend to the next wall", TbArrowBarToRight, () => change((f, ids) => {
      const w = oneWall(f, ids);
      return w && extendWall(f, w);
    }, "There is no wall ahead of either end"), { pinned: true });
  }
  if (walls.length === 2 && els.length === 2) {
    add("wall", "join", "Join into one wall", TbArrowsJoin, () => change((f, ids) => {
      const [m, n] = f.elements.filter((e): e is Wall => e.type === "wall" && ids.includes(e.id));
      return m && n ? joinWalls(f, m, n) : null;
    }, "Only touching walls in one line can be joined"), { pinned: true });
  }
  if (free.length > 1) {
    add("align", "left", "Align left", TbLayoutAlignLeft, () => align("left"), { pinned: true });
    add("align", "centre", "Align centres", TbLayoutAlignCenter, () => align("centre"), { pinned: true });
    add("align", "right", "Align right", TbLayoutAlignRight, () => align("right"), { pinned: true });
    add("align", "top", "Align top", TbLayoutAlignTop, () => align("top"), { pinned: true });
    add("align", "middle", "Align middles", TbLayoutAlignMiddle, () => align("middle"), { pinned: true });
    add("align", "bottom", "Align bottom", TbLayoutAlignBottom, () => align("bottom"), { pinned: true });
  }
  if (free.length > 2) {
    add("align", "spread-x", "Space evenly across", TbLayoutDistributeVertical, () => distribute("x"), { pinned: true });
    add("align", "spread-y", "Space evenly down", TbLayoutDistributeHorizontal, () => distribute("y"), { pinned: true });
  }
  if (els.some((e) => ["item", "line", "note", "zone"].includes(e.type))) {
    add("order", "front", "Bring to front", TbStackPop, () => reorder(true), { keys: "]" });
    add("order", "back", "Send to back", TbLayersSelectedBottom, () => reorder(false), { keys: "[" });
  }
  if (els.length > 1) add("state", "group", "Group", TbBoxMultiple, s.group, { keys: "Ctrl+G", pinned: true });
  if (els.some((e) => e.groupId)) add("state", "ungroup", "Ungroup", TbStackPop, s.ungroup, { keys: "Ctrl+Shift+G", pinned: true });
  const locked = els.every((e) => e.locked);
  add("state", "lock", locked ? "Unlock" : "Lock", locked ? TbLockOpen : TbLock, toggleLock, { keys: "Ctrl+L", pinned: true });
  add("state", "hide", "Hide", TbEyeOff, hideSelection, { keys: "Ctrl+H" });
  return out;
}

export function runCommand(id: string): boolean {
  const chosen = new Set(store().selection);
  const command = commandsFor(currentFloor().elements.filter((e) => chosen.has(e.id))).find((c) => c.id === id);
  command?.run();
  return Boolean(command);
}
