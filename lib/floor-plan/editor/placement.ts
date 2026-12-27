import { catalogItem, type CatalogItem } from "../catalog/furniture";
import { finish, WALL_PRESETS } from "../catalog/materials";
import { openingType } from "../catalog/openings";
import { axisOf } from "../geometry/walls";
import { clamp, dist, dot, perp, sub, type Pt } from "../geometry/vec";
import { openingsOf, wallsOf } from "../model/derive";
import { makeItem, makeOpening, uid } from "../model/factory";
import { endMargin } from "../model/ops";
import type { Floor, Opening, Project, Settings, Wall } from "../model/schema";
import { useStudio, type WallPen } from "../store";
import { againstWall, snapBox } from "./snap";
import { itemCorners } from "../model/derive";

/** Rules for putting new elements on the plan. Used by the 2D and 3D views. */

export function currentPen(settings: Settings): WallPen {
  const pen = useStudio.getState().wallPen;
  if (pen) return pen;
  const preset = WALL_PRESETS[0];
  return {
    presetId: preset.id, kind: preset.kind, construction: preset.construction,
    thickness: settings.defaults.exteriorThickness, finish: finish(preset.material), align: "center",
  };
}

export interface OpeningPlan {
  openings: Opening[];
  /** Why it cannot go here, or null when it fits. */
  problem: string | null;
}

export function planOpening(
  project: Project, floor: Floor, style: string, p: Pt, reach: number, hinge: Opening["hinge"],
): OpeningPlan | null {
  const walls = wallsOf(floor);
  let best: { wall: Wall; s: number; d: number; foot: Pt } | null = null;
  for (const wall of walls) {
    const hit = axisOf(wall).locate(p);
    const limit = wall.thickness / 2 + reach;
    if (hit.d < limit && (!best || hit.d < best.d)) best = { wall, s: hit.s, d: hit.d, foot: hit.p };
  }
  if (!best) return null;
  const { wall, s, foot } = best;
  const { settings } = project;
  const axis = axisOf(wall);
  const side: 1 | -1 = dot(sub(p, foot), perp(axis.at(s).d)) >= 0 ? 1 : -1;

  if (style === "corner") return planCorner(project, floor, wall, s, side);

  const door = makeOpening(style, wall.id, s, settings, { side, hinge });
  if (style === "glass-wall" || style === "full-height") {
    door.height = Math.min(door.height, floor.ceilingHeight - (style === "glass-wall" ? 0 : 100));
  }
  const margin = endMargin(door, wall);
  const room = axis.length - margin * 2;
  if (door.width > room) return { openings: [door], problem: "This wall is too short" };
  if (settings.snap.enabled && settings.snap.grid) {
    const step = settings.gridSize;
    door.t = Math.round((s - door.width / 2) / step) * step + door.width / 2;
    // Prefer the middle of the wall when the cursor is near it
    if (Math.abs(s - axis.length / 2) < reach) door.t = axis.length / 2;
  }
  door.t = clamp(door.t, margin + door.width / 2, axis.length - margin - door.width / 2);
  const clash = openingsOf(floor).some((o) => o.wallId === wall.id && Math.abs(o.t - door.t) < (o.width + door.width) / 2);
  return { openings: [door], problem: clash ? "Another opening is in the way" : null };
}

function planCorner(project: Project, floor: Floor, wall: Wall, s: number, side: 1 | -1): OpeningPlan {
  const { width } = openingType("corner");
  const axis = axisOf(wall);
  const end = s < axis.length / 2 ? "a" : "b";
  const node = wall[end];
  const first = makeOpening("corner", wall.id, end === "a" ? width / 2 : axis.length - width / 2, project.settings, { side });
  const next = wallsOf(floor).find((w) => w.id !== wall.id && !w.bulge && (dist(w.a, node) < 2 || dist(w.b, node) < 2));
  if (!next || wall.bulge) return { openings: [first], problem: "A corner window needs two walls that meet" };
  const nextLength = axisOf(next).length;
  if (nextLength < width * 1.2 || axis.length < width * 1.2) return { openings: [first], problem: "This wall is too short" };
  const second = makeOpening("corner", next.id, dist(next.a, node) < 2 ? width / 2 : nextLength - width / 2, project.settings);
  const groupId = uid();
  const pair = [first, second].map((o) => ({ ...o, groupId }));
  const clash = openingsOf(floor).some((o) => pair.some((n) => n.wallId === o.wallId && Math.abs(o.t - n.t) < (o.width + n.width) / 2));
  return { openings: pair, problem: clash ? "Another opening is in the way" : null };
}

export function planItem(
  project: Project, floor: Floor, source: CatalogItem, p: Pt, reach: number, rot: number, style: string,
) {
  const item = makeItem(source, p, floor.ceilingHeight, style, { rot });
  if (item.shape === "stair") item.h = floor.height;
  if (item.shape === "column" || item.shape === "elevator") item.h = floor.ceilingHeight;
  const { snap } = project.settings;
  if (source.wall && snap.enabled && snap.walls) {
    const fit = againstWall(floor, p, item, reach * 2.5);
    if (fit) {
      const flush = { ...item, ...fit.p, rot: (fit.rot + rot) % 360 };
      // Slide along the wall to line up with neighbours and corners
      const { delta, lines } = snapBox(itemCorners(flush), { x: 0, y: 0 }, { floor, settings: { ...project.settings, snap: { ...snap, grid: false } }, reach: reach * 0.8 });
      return { item: { ...flush, x: flush.x + delta.x, y: flush.y + delta.y }, lines };
    }
  }
  const { delta, lines } = snapBox(itemCorners(item), { x: 0, y: 0 }, { floor, settings: project.settings, reach });
  return { item: { ...item, x: item.x + delta.x, y: item.y + delta.y }, lines };
}

/** The catalog entry an existing object came from, or one rebuilt from it. */
export const sourceOf = (id: string): CatalogItem | undefined =>
  catalogItem(id) ?? useStudio.getState().customItems.find((c) => c.id === id);
