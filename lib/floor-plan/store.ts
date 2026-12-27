import { create } from "zustand";
import type { CatalogItem } from "./catalog/furniture";
import type { Pt } from "./geometry/vec";
import { roomFaces, shownFloor } from "./model/derive";
import { makeProject } from "./model/factory";
import { cloneElements, editableIds, mapFloor, removeElements } from "./model/ops";
import type { El, Floor, Project, Room, Settings, Wall } from "./model/schema";

export type ToolId =
  | "select" | "pan" | "wall" | "arc" | "room" | "split" | "opening" | "item"
  | "dimension" | "measure" | "note" | "line" | "land" | "zone";

export type ViewMode = "2d" | "split" | "3d";

/** Settings of the next wall. */
export type WallPen = Pick<Wall, "thickness" | "kind" | "construction" | "finish" | "align"> & { presetId: string };

export interface Toast {
  id: number;
  text: string;
  tone: "info" | "error" | "success";
}

export type Dialog = "projects" | "settings" | "export" | "import" | "shortcuts" | "custom-item" | null;
export type SaveState = "saved" | "saving" | "dirty" | "error";

interface State {
  project: Project;
  past: Project[];
  future: Project[];
  /** Project before the current drag, so the drag becomes one undo step. */
  base: Project | null;
  floorId: string;
  selection: string[];
  roomId: string | null;
  tool: ToolId;
  wallPen: WallPen | null;
  openingStyle: string;
  placing: CatalogItem | null;
  placingRot: number;
  furnitureStyle: string;
  /** Kind of the next outdoor area, and of the next room drawn with the room tool. */
  zoneCategory: string;
  roomCategory: string;
  /** Land and outdoor areas are drawn as a rectangle, or corner by corner. */
  areaShape: "rect" | "free";
  dimMode: "aligned" | "horizontal" | "vertical";
  view: ViewMode;
  clipboard: El[];
  dialog: Dialog;
  toasts: Toast[];
  save: SaveState;
  ready: boolean;
  favorites: string[];
  customItems: CatalogItem[];
}

interface Actions {
  load(project: Project, floorId?: string): void;
  /** One undoable edit of the whole project. */
  commit(fn: (p: Project) => Project): void;
  /** One undoable edit of the open floor. */
  edit(fn: (f: Floor) => Floor): void;
  /** Preview an edit while dragging. Always starts from the drag's start. */
  preview(fn: (f: Floor) => Floor): void;
  previewProject(fn: (p: Project) => Project): void;
  startDrag(): void;
  endDrag(): void;
  cancelDrag(): void;
  undo(): void;
  redo(): void;
  /** Changes how things are shown. Not part of the undo history. */
  setView(fn: (s: Settings) => Settings): void;
  setLayer(id: string, patch: Partial<Project["layers"][number]>): void;
  /** Shows or hides a whole floor in 3D. */
  showFloor(id: string, visible: boolean): void;
  select(ids: string[], roomId?: string | null): void;
  selectAll(): void;
  setTool(tool: ToolId, extra?: Partial<Pick<State, "wallPen" | "openingStyle" | "placing" | "placingRot">>): void;
  openFloor(id: string): void;
  remove(): void;
  copy(): boolean;
  paste(at?: Pt): void;
  duplicate(): void;
  group(): void;
  ungroup(): void;
  editRoom(id: string, fn: (r: Room) => Room): void;
  toast(text: string, tone?: Toast["tone"]): void;
  dismiss(id: number): void;
  set(patch: Partial<State>): void;
}

const HISTORY = 100;
let toastId = 0;

/** Undo restores the drawing but keeps the current display options. */
const keepView = (target: Project, current: Project): Project => ({
  ...target,
  settings: {
    ...target.settings,
    snap: current.settings.snap,
    canvas: current.settings.canvas,
    display: current.settings.display,
  },
});

const stamp = (p: Project): Project => ({ ...p, updatedAt: Date.now() });

export const useStudio = create<State & Actions>()((set, get) => {
  const floorOr = (p: Project, id: string) => (p.floors.some((f) => f.id === id) ? id : p.floors[0].id);

  /** Drops selected ids that no longer exist after the project changes. */
  const settle = (project: Project, floorId: string) => {
    const id = floorOr(project, floorId);
    const floor = project.floors.find((f) => f.id === id)!;
    const alive = new Set(floor.elements.map((e) => e.id));
    const { selection, roomId } = get();
    const kept = selection.filter((s) => alive.has(s));
    return {
      project,
      floorId: id,
      selection: kept.length === selection.length ? selection : kept,
      roomId: roomId && floor.rooms.some((r) => r.id === roomId) ? roomId : null,
    };
  };

  const initial = makeProject("Untitled plan");

  return {
    project: initial,
    past: [],
    future: [],
    base: null,
    floorId: initial.floors[0].id,
    selection: [],
    roomId: null,
    tool: "select",
    wallPen: null,
    openingStyle: "single",
    placing: null,
    placingRot: 0,
    furnitureStyle: "modern",
    zoneCategory: "garden",
    roomCategory: "custom",
    areaShape: "rect",
    dimMode: "aligned",
    view: "2d",
    clipboard: [],
    dialog: null,
    toasts: [],
    save: "saved",
    ready: false,
    favorites: [],
    customItems: [],

    load: (project, floorId) =>
      set({
        project, past: [], future: [], base: null, selection: [], roomId: null, tool: "select",
        floorId: floorOr(project, floorId ?? project.floors[0].id), save: "saved",
      }),

    commit: (fn) => {
      const { project, past, floorId } = get();
      const next = fn(project);
      if (next === project) return;
      set({ ...settle(stamp(next), floorId), past: [...past, project].slice(-HISTORY), future: [], base: null });
    },
    edit: (fn) => get().commit((p) => mapFloor(p, get().floorId, fn)),

    startDrag: () => set({ base: get().project }),
    preview: (fn) => get().previewProject((p) => mapFloor(p, get().floorId, fn)),
    previewProject: (fn) => {
      const { base, floorId } = get();
      if (base) set(settle(fn(base), floorId));
    },
    endDrag: () => {
      const { base, project, past } = get();
      if (!base) return;
      set(base === project
        ? { base: null }
        : { base: null, project: stamp(project), past: [...past, base].slice(-HISTORY), future: [] });
    },
    cancelDrag: () => {
      const { base, floorId } = get();
      if (base) set({ ...settle(base, floorId), base: null });
    },

    undo: () => {
      const { past, project, future, floorId, base } = get();
      if (base) return get().cancelDrag();
      if (!past.length) return;
      const target = stamp(keepView(past[past.length - 1], project));
      set({ ...settle(target, floorId), past: past.slice(0, -1), future: [project, ...future] });
    },
    redo: () => {
      const { past, project, future, floorId } = get();
      if (!future.length) return;
      const target = stamp(keepView(future[0], project));
      set({ ...settle(target, floorId), past: [...past, project], future: future.slice(1) });
    },

    setView: (fn) => {
      const { project, base } = get();
      if (base) return;
      set({ project: stamp({ ...project, settings: fn(project.settings) }) });
    },
    setLayer: (id, patch) => {
      const { project } = get();
      set({ project: stamp({ ...project, layers: project.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) }) });
    },

    showFloor: (id, visible) => {
      const { project } = get();
      set({ project: stamp({ ...project, floors: project.floors.map((f) => (f.id === id ? { ...f, visible } : f)) }) });
    },

    select: (ids, roomId = null) => set({ selection: ids, roomId }),
    selectAll: () => {
      const { project } = get();
      const shown = new Set(project.layers.filter((l) => l.visible && !l.locked).map((l) => l.id));
      set({ selection: currentFloor().elements.filter((e) => !e.hidden && !e.locked && shown.has(e.layerId)).map((e) => e.id), roomId: null, tool: "select" });
    },
    setTool: (tool, extra) =>
      set({ tool, ...extra, ...(tool === "select" || tool === "pan" ? {} : { selection: [], roomId: null }) }),
    openFloor: (id) => set({ floorId: id, selection: [], roomId: null }),

    remove: () => {
      const { project, selection } = get();
      const ids = editableIds(project, currentFloor(), selection);
      if (ids.length) get().edit((f) => removeElements(f, ids));
      if (ids.length < selection.length) get().toast("Locked objects were not changed", "info");
    },
    copy: () => {
      const chosen = new Set(get().selection);
      const clipboard = currentFloor().elements.filter((e) => chosen.has(e.id));
      if (clipboard.length) set({ clipboard });
      return clipboard.length > 0;
    },
    paste: () => {
      const { clipboard } = get();
      if (clipboard.length) insert(clipboard);
    },
    duplicate: () => {
      const chosen = new Set(get().selection);
      const els = currentFloor().elements.filter((e) => chosen.has(e.id));
      if (els.length) insert(els);
    },
    group: () => {
      const { selection } = get();
      if (selection.length < 2) return;
      const groupId = `g${Date.now().toString(36)}`;
      const chosen = new Set(selection);
      get().edit((f) => ({ ...f, elements: f.elements.map((e) => (chosen.has(e.id) ? { ...e, groupId } : e)) }));
    },
    ungroup: () => {
      const chosen = new Set(get().selection);
      get().edit((f) => ({ ...f, elements: f.elements.map((e) => (chosen.has(e.id) && e.groupId ? { ...e, groupId: null } : e)) }));
    },

    editRoom: (id, fn) =>
      get().edit((f) => ({ ...f, rooms: f.rooms.map((r) => (r.id === id ? fn(r) : r)) })),

    toast: (text, tone = "info") => {
      const id = ++toastId;
      set({ toasts: [...get().toasts.slice(-2), { id, text, tone }] });
      setTimeout(() => get().dismiss(id), tone === "error" ? 7000 : 3500);
    },
    dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
    set: (patch) => set(patch),
  };

  function insert(els: El[]) {
    const step = get().project.settings.gridSize >= 100 ? 300 : 200;
    const floor = currentFloor();
    const copies = cloneElements(els, { x: step, y: step }, floor);
    if (!copies.length) {
      get().toast(els.some((e) => e.type === "land") ? "A project has one piece of land" : "Select the wall first to paste doors and windows with it", "error");
      return;
    }
    get().edit((f) => ({ ...f, elements: [...f.elements, ...copies] }));
    get().select(copies.map((e) => e.id));
  }
});

export function currentFloor(): Floor {
  const { project, floorId } = useStudio.getState();
  return project.floors.find((f) => f.id === floorId) ?? project.floors[0];
}

export const useFloor = (): Floor =>
  useStudio((s) => s.project.floors.find((f) => f.id === s.floorId) ?? s.project.floors[0]);

/** The open floor as it is measured now: in layout mode, to the wall lines. */
export const useShownFloor = (): Floor =>
  useStudio((s) => shownFloor(s.project, s.project.floors.find((f) => f.id === s.floorId) ?? s.project.floors[0]));

export const selectedRoom = (floor: Floor, roomId: string | null) =>
  roomFaces(floor).find((r) => r.room.id === roomId) ?? null;

/** Plan camera, kept apart from the project so panning re-renders very little. */
interface Viewport {
  /** Screen pixels per millimetre. */
  zoom: number;
  /** World point at the top left of the canvas. */
  x: number;
  y: number;
  width: number;
  height: number;
  cursor: Pt | null;
  set(patch: Partial<Omit<Viewport, "set">>): void;
}

export const useViewport = create<Viewport>()((set) => ({
  zoom: 0.06, x: -2000, y: -2000, width: 800, height: 600, cursor: null,
  set: (patch) => set(patch),
}));

export const MIN_ZOOM = 0.004;
export const MAX_ZOOM = 2;

export function zoomAt(factor: number, sx?: number, sy?: number) {
  const v = useViewport.getState();
  const px = sx ?? v.width / 2;
  const py = sy ?? v.height / 2;
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * factor));
  v.set({ zoom, x: v.x + px / v.zoom - px / zoom, y: v.y + py / v.zoom - py / zoom });
}

export function fitBox(b: { x0: number; y0: number; x1: number; y1: number }) {
  const v = useViewport.getState();
  if (!(b.x1 > b.x0) || !(b.y1 > b.y0)) {
    v.set({ zoom: 0.06, x: -v.width / 0.12, y: -v.height / 0.12 });
    return;
  }
  const pad = Math.min(110, v.width * 0.14);
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min((v.width - pad * 2) / (b.x1 - b.x0), (v.height - pad * 2) / (b.y1 - b.y0))));
  v.set({ zoom, x: (b.x0 + b.x1) / 2 - v.width / zoom / 2, y: (b.y0 + b.y1) / 2 - v.height / zoom / 2 });
}
