import { axisOf } from "../geometry/walls";
import { boxOf, distToPoly, growBox, inBox, inPoly, nearestOnSeg, type Box, type Pt } from "../geometry/vec";
import {
  dimGeometry, drawnFloor, elementPoints, itemCorners, itemSize, noteCorners, openingCorners, roomAt, shownFloor, wallCorners, wallsOf,
} from "../model/derive";
import type { El, Floor, Project, Wall } from "../model/schema";

/** Elements that can be picked now: visible layers, not hidden. */
export function pickable(project: Project, floor: Floor): El[] {
  const layers = new Map(project.layers.map((l, i) => [l.id, { l, i }]));
  const { furniture, annotations } = project.settings.display;
  return floor.elements
    .filter((e) => {
      if (e.hidden || !(layers.get(e.layerId)?.l.visible ?? true)) return false;
      if (e.type === "item") return furniture || e.layerId === "structural";
      if (e.type === "dim") return annotations && project.settings.canvas.dimensions;
      return (e.type !== "note" && e.type !== "line") || annotations;
    });
}

const RANK: Record<El["type"], number> = { dim: 0, note: 0, line: 1, opening: 2, item: 3, wall: 4, land: 5, zone: 6 };

/** Topmost element under the cursor. Small objects win over large ones. */
export function hitTest(project: Project, floor: Floor, p: Pt, reach: number): El | null {
  const drawn = drawnFloor(project, floor);
  const walls = new Map(wallsOf(drawn).map((w) => [w.id, w]));
  let best: { el: El; score: number } | null = null;
  for (const el of pickable(project, drawn)) {
    const score = hitScore(el, p, reach, walls);
    if (score === null) continue;
    // The area drawn last lies on top
    if (!best || score < best.score || (score === best.score && el.type === "zone")) best = { el, score };
  }
  // Rooms cover the areas below them
  if (best?.el.type === "zone" && roomAt(shownFloor(project, floor), p)) return null;
  return best && (floor.elements.find((e) => e.id === best.el.id) ?? null);
}

function hitScore(el: El, p: Pt, reach: number, walls: Map<string, Wall>): number | null {
  const base = RANK[el.type] * 1e6;
  switch (el.type) {
    case "wall": {
      if (!inBox(p, growBox(boxOf(wallCorners(el)), reach))) return null;
      const over = inPoly(p, wallCorners(el)) || axisOf(el).locate(p).d < Math.max(el.thickness / 2, reach * 0.7);
      return over ? base : null;
    }
    case "opening": {
      const wall = walls.get(el.wallId);
      return wall && (inPoly(p, openingCorners(wall, el)) || distToPoly(p, openingCorners(wall, el)) < reach * 0.4) ? base : null;
    }
    case "item": {
      const corners = itemCorners(el);
      if (!inPoly(p, corners) && distToPoly(p, corners) > reach * 0.4) return null;
      const { w, d } = itemSize(el);
      // Rugs and parking spaces lie under everything else
      return base + Math.min(8e5, (w * d) / 1000) + (el.shape === "rug" || el.shape === "parking" ? 1e5 : 0) - el.z * 0.01;
    }
    case "zone": return inPoly(p, el.pts) || distToPoly(p, el.pts) < reach * 0.5 ? base : null;
    // The land is picked by its boundary, so clicking inside it stays free
    case "land": return distToPoly(p, el.pts) < reach * 0.8 ? base : null;
    case "note": return inPoly(p, noteCorners(el)) ? base : null;
    case "line": return distToPoly(p, el.pts, el.closed) < reach * 0.8 ? base : null;
    case "dim": {
      const g = dimGeometry(el);
      return nearestOnSeg(p, g.p, g.q).d < reach ? base : null;
    }
  }
}

/** Elements inside a selection box. Dragging left also takes partial overlaps, except for areas and land. */
export function boxSelect(project: Project, real: Floor, box: Box, touching: boolean): string[] {
  const floor = drawnFloor(project, real);
  return pickable(project, floor).flatMap((el) => {
    const partial = touching && el.type !== "zone" && el.type !== "land";
    const pts = elementPoints(floor, el);
    if (!pts.length) return [];
    if (!partial) return pts.every((p) => inBox(p, box)) ? [el.id] : [];
    const corners = [{ x: box.x0, y: box.y0 }, { x: box.x1, y: box.y0 }, { x: box.x1, y: box.y1 }, { x: box.x0, y: box.y1 }];
    const touch = pts.some((p) => inBox(p, box))
      || (pts.length > 2 && corners.some((c) => inPoly(c, pts)))
      || pts.some((p, i) => crossesBox(p, pts[(i + 1) % pts.length], corners));
    return touch ? [el.id] : [];
  });
}

function crossesBox(a: Pt, b: Pt, corners: Pt[]): boolean {
  const side = (p: Pt, q: Pt, r: Pt) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return corners.some((c, i) => {
    const d = corners[(i + 1) % 4];
    return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
  });
}

/** Selecting one member of a group selects the group. */
export function withGroups(floor: Floor, ids: string[]): string[] {
  const chosen = new Set(ids);
  const groups = new Set(floor.elements.flatMap((e) => (chosen.has(e.id) && e.groupId ? [e.groupId] : [])));
  return floor.elements.filter((e) => chosen.has(e.id) || (e.groupId && groups.has(e.groupId))).map((e) => e.id);
}

/** Gap from each side of an object to the first wall face, for live distances. */
export function wallGaps(floor: Floor, corners: Pt[]): [Pt, Pt][] {
  const b = boxOf(corners);
  const c = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  const rays: [Pt, Pt][] = [
    [{ x: b.x0, y: c.y }, { x: -1, y: 0 }], [{ x: b.x1, y: c.y }, { x: 1, y: 0 }],
    [{ x: c.x, y: b.y0 }, { x: 0, y: -1 }], [{ x: c.x, y: b.y1 }, { x: 0, y: 1 }],
  ];
  const faces = wallsOf(floor).map(wallCorners);
  return rays.flatMap(([from, d]): [Pt, Pt][] => {
    let gap = 12_000;
    for (const f of faces) {
      for (let i = 0; i < f.length; i++) {
        const p = f[i];
        const q = f[(i + 1) % f.length];
        const [pa, qa, pb, qb, fa, fb, s] = d.x
          ? [p.y, q.y, p.x, q.x, from.y, from.x, d.x]
          : [p.x, q.x, p.y, q.y, from.x, from.y, d.y];
        if (pa > fa === qa > fa) continue;
        const at = pb + ((qb - pb) * (fa - pa)) / (qa - pa);
        const l = (at - fb) * s;
        if (l > 20 && l < gap) gap = l;
      }
    }
    return gap < 12_000 ? [[from, { x: from.x + d.x * gap, y: from.y + d.y * gap }]] : [];
  });
}

