import { create } from "zustand";
import { boxOf, growBox, isEmptyBox, joinBox } from "@/lib/floor-plan/geometry/vec";
import { floorBox, itemCorners, landOf, selectionBox } from "@/lib/floor-plan/model/derive";
import type { PlanEditor } from "@/lib/floor-plan/editor/controller";
import { currentFloor, fitBox, useStudio, useViewport, zoomAt } from "@/lib/floor-plan/store";
import type { SceneView } from "@/lib/floor-plan/three/view";

export type LibraryTab = "walls" | "doors" | "windows" | "objects" | "land";
export type PanelTab = "properties" | "layers" | "areas" | "checks";
export type Theme = "light" | "dark";

interface Ui {
  library: LibraryTab | null;
  panel: PanelTab | null;
  theme: Theme;
  /** Right-click menu position. */
  menu: { x: number; y: number } | null;
  set(patch: Partial<Omit<Ui, "set">>): void;
}

const THEME = "floor-plan:theme";
export const isNarrow = () => window.innerWidth < 1100;

function startTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Storage is blocked: follow the system
  }
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Panels, theme, and menus: interface state that is not part of a project. */
export const useUi = create<Ui>()((set) => {
  const wide = typeof window !== "undefined" && !isNarrow();
  return {
    library: wide ? "walls" : null, panel: wide ? "properties" : null, theme: startTheme(), menu: null,
    set: (patch) => set(patch),
  };
});

export function setTheme(theme: Theme) {
  useUi.getState().set({ theme });
  try {
    localStorage.setItem(THEME, theme);
  } catch {
    // The choice still holds for this visit
  }
}

/** The live canvas and 3D view, for the toolbar and the keyboard. */
export const live: { editor: PlanEditor | null; scene: SceneView | null } = { editor: null, scene: null };

export function fitPlan() {
  if (useStudio.getState().view === "3d") return live.scene?.preset("iso-se");
  const box = floorBox(currentFloor());
  const land = landOf(useStudio.getState().project);
  // Room for the sizes and roads around the land
  fitBox(land ? growBox(joinBox(box, boxOf(land.pts)), land.roads.length ? 2600 : 900) : box);
  if (useStudio.getState().view === "split") live.scene?.preset("iso-se");
}

export function fitSelection() {
  const { selection, roomId } = useStudio.getState();
  const box = selectionBox(currentFloor(), selection);
  if (isEmptyBox(box) || roomId) return fitPlan();
  fitBox(growBox(box, 400));
}

/** Brings a point into view, for example from the list of checks. */
export function lookAt(p: { x: number; y: number }) {
  const v = useViewport.getState();
  const zoom = Math.max(v.zoom, 0.08);
  v.set({ zoom, x: p.x - v.width / zoom / 2, y: p.y - v.height / zoom / 2 });
}

export function zoomBy(factor: number) {
  if (useStudio.getState().view === "3d") live.scene?.zoom(factor);
  else zoomAt(factor);
}

/** 100% shows the plan at one tenth of a pixel per millimetre. */
export const FULL_ZOOM = 0.1;

export function gapBetween(a: Parameters<typeof itemCorners>[0], b: Parameters<typeof itemCorners>[0]) {
  const [m, n] = [boxOf(itemCorners(a)), boxOf(itemCorners(b))];
  return { x: Math.max(n.x0 - m.x1, m.x0 - n.x1, 0), y: Math.max(n.y0 - m.y1, m.y0 - n.y1, 0) };
}
