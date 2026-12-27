import { axisOf } from "../geometry/walls";
import { along, angleOf, boxOf, dist, dot, lineCross, nearestOnSeg, RAD, sub, unit, type Pt } from "../geometry/vec";
import { anchorPoints, itemCorners, itemsOf, openingsOf, wallCorners, wallsOf, type Loop } from "../model/derive";
import type { DimAnchor, Floor, Item, Settings } from "../model/schema";

export type SnapKind = "corner" | "middle" | "wall" | "object" | "guide" | "grid" | "angle" | "align" | "none";

export interface Snap {
  p: Pt;
  kind: SnapKind;
  /** Element point the cursor caught, so dimensions can stay attached. */
  ref: DimAnchor["ref"];
  /** Helper lines that explain the position. */
  lines: [Pt, Pt][];
}

export interface SnapInput {
  floor: Floor;
  settings: Settings;
  /** Snap distance in world units. */
  reach: number;
  /** Start of the segment being drawn. */
  from?: Pt | null;
  skip?: Set<string>;
  /** Hold to lock the direction to 45° steps. */
  ortho?: boolean;
  /** Also catch corners of furniture and openings. */
  objects?: boolean;
  /** Outlines on the land: its boundary, setback lines, and outdoor areas. */
  site?: Loop[];
}

const roundTo = (v: number, step: number) => Math.round(v / step) * step;

export function snapPoint(raw: Pt, input: SnapInput): Snap {
  const { floor, settings, reach, from, skip, ortho } = input;
  const { snap, gridSize } = settings;
  const free: Snap = { p: raw, kind: "none", ref: null, lines: [] };

  if (from && ortho) {
    const deg = roundTo(angleOf(sub(raw, from)), 45);
    const d = { x: Math.cos(deg * RAD), y: Math.sin(deg * RAD) };
    let l = dot(sub(raw, from), d);
    if (snap.enabled && snap.grid && deg % 90 === 0) l = roundTo(l, gridSize);
    const p = along(from, d, l);
    return { p, kind: "angle", ref: null, lines: [[from, p]] };
  }
  if (!snap.enabled) return free;

  const walls = wallsOf(floor).filter((w) => !skip?.has(w.id));
  const site = snap.walls ? (input.site ?? []).filter((l) => !skip?.has(l.id)) : [];

  if (snap.walls) {
    let best: Snap | null = null;
    let gap = reach;
    for (const loop of site) {
      loop.pts.forEach((p, i) => {
        const d = dist(p, raw);
        if (d < gap) {
          gap = d;
          best = { p, kind: "corner", ref: loop.own ? { id: loop.id, key: `v${i}` } : null, lines: [] };
        }
      });
    }
    for (const w of walls) {
      for (const { key, p } of anchorPoints(floor, w)) {
        const d = dist(p, raw) + (key === "m" ? reach * 0.25 : 0);
        if (d < gap) {
          gap = d;
          best = { p, kind: key === "m" ? "middle" : "corner", ref: { id: w.id, key }, lines: [] };
        }
      }
    }
    if (best) return best;
  }

  if (input.objects && snap.objects) {
    let best: Snap | null = null;
    let gap = reach;
    for (const el of [...itemsOf(floor), ...openingsOf(floor)]) {
      if (skip?.has(el.id)) continue;
      for (const { key, p } of anchorPoints(floor, el)) {
        const d = dist(p, raw);
        if (d < gap) {
          gap = d;
          best = { p, kind: "object", ref: { id: el.id, key }, lines: [] };
        }
      }
    }
    for (const w of walls) {
      for (const p of wallCorners(w)) {
        const d = dist(p, raw);
        if (d < gap) {
          gap = d;
          best = { p, kind: "corner", ref: null, lines: [] };
        }
      }
    }
    if (best) return best;
  }

  // Keep the drawn direction on 15° steps when the cursor is close to one
  let ray: Pt | null = null;
  if (from && snap.angle && dist(raw, from) > reach) {
    const deg = angleOf(sub(raw, from));
    const near = roundTo(deg, 15);
    if (Math.abs(deg - near) < (near % 45 === 0 ? 4 : 2)) ray = { x: Math.cos(near * RAD), y: Math.sin(near * RAD) };
  }

  if (snap.walls) {
    let best: Snap | null = null;
    let gap = reach;
    for (const w of walls) {
      const hit = axisOf(w).locate(raw);
      if (hit.d >= gap) continue;
      let p = hit.p;
      if (from && ray && !axisOf(w).curved) {
        const cross = lineCross(from, ray, w.a, unit(sub(w.b, w.a)));
        if (cross && dist(cross, hit.p) < reach) p = cross;
      } else if (snap.grid) {
        const s = roundTo(hit.s, gridSize);
        if (s <= axisOf(w).length) p = axisOf(w).at(s).p;
      }
      gap = hit.d;
      best = { p, kind: "wall", ref: null, lines: from ? [[from, p]] : [] };
    }
    for (const { pts } of site) {
      pts.forEach((a, i) => {
        const b = pts[(i + 1) % pts.length];
        const hit = nearestOnSeg(raw, a, b);
        if (hit.d >= gap) return;
        const dir = unit(sub(b, a));
        let p = hit.p;
        const cross = from && ray ? lineCross(from, ray, a, dir) : null;
        if (cross && dist(cross, hit.p) < reach) p = cross;
        else if (snap.grid) {
          const s = roundTo(hit.t * dist(a, b), gridSize);
          if (s <= dist(a, b)) p = along(a, dir, s);
        }
        gap = hit.d;
        best = { p, kind: "wall", ref: null, lines: from ? [[from, p]] : [] };
      });
    }
    if (best) return best;
  }

  let { x, y } = raw;
  let kind: SnapKind = "none";
  const lines: [Pt, Pt][] = [];

  if (ray && from) {
    let l = dot(sub(raw, from), ray);
    if (snap.grid) l = roundTo(l, gridSize);
    ({ x, y } = along(from, ray, l));
    kind = "angle";
    lines.push([from, { x, y }]);
    if (snap.walls) {
      // Stop level with an existing corner
      for (const ends of [...walls.map((w) => [w.a, w.b]), ...site.map((l) => l.pts)]) {
        for (const c of ends) {
          if (Math.abs(ray.x) > 0.99 && Math.abs(c.x - raw.x) < reach) {
            return { p: { x: c.x, y: from.y }, kind: "align", ref: null, lines: [[from, { x: c.x, y: from.y }], [c, { x: c.x, y: from.y }]] };
          }
          if (Math.abs(ray.y) > 0.99 && Math.abs(c.y - raw.y) < reach) {
            return { p: { x: from.x, y: c.y }, kind: "align", ref: null, lines: [[from, { x: from.x, y: c.y }], [c, { x: from.x, y: c.y }]] };
          }
        }
      }
    }
    return { p: { x, y }, kind, ref: null, lines };
  }

  if (snap.grid) {
    x = roundTo(x, gridSize);
    y = roundTo(y, gridSize);
    kind = "grid";
  }
  if (snap.guides && settings.canvas.guides) {
    for (const g of floor.guides) {
      if (Math.abs(raw[g.axis] - g.pos) < reach) {
        if (g.axis === "x") x = g.pos;
        else y = g.pos;
        kind = "guide";
      }
    }
  }
  if (snap.walls) {
    let gx = reach * 0.7;
    let gy = reach * 0.7;
    let cx: Pt | null = null;
    let cy: Pt | null = null;
    for (const ends of [...walls.map((w) => [w.a, w.b]), ...site.map((l) => l.pts)]) {
      for (const c of ends) {
        if (Math.abs(c.x - raw.x) < gx) { gx = Math.abs(c.x - raw.x); cx = c; }
        if (Math.abs(c.y - raw.y) < gy) { gy = Math.abs(c.y - raw.y); cy = c; }
      }
    }
    if (cx) x = cx.x;
    if (cy) y = cy.y;
    if (cx) lines.push([cx, { x, y }]);
    if (cy) lines.push([cy, { x, y }]);
    if (cx || cy) kind = "align";
  }
  return { p: { x, y }, kind, ref: null, lines };
}

/**
 * Snaps a moving box to wall faces, other objects, guides, and the grid. Each
 * axis settles on its own closest match.
 */
export function snapBox(corners: Pt[], delta: Pt, input: SnapInput): { delta: Pt; lines: [Pt, Pt][] } {
  const { floor, settings, reach, skip } = input;
  const { snap, gridSize } = settings;
  if (!snap.enabled) return { delta, lines: [] };
  const b = boxOf(corners.map((p) => ({ x: p.x + delta.x, y: p.y + delta.y })));
  const result = { ...delta };
  const lines: [Pt, Pt][] = [];

  const targets: Record<"x" | "y", { v: number; lo: number; hi: number }[]> = { x: [], y: [] };
  if (snap.walls) {
    for (const w of wallsOf(floor)) {
      if (skip?.has(w.id) || w.bulge) continue;
      const wb = boxOf(wallCorners(w));
      if (Math.abs(w.a.x - w.b.x) < 1) for (const v of [wb.x0, wb.x1]) targets.x.push({ v, lo: wb.y0, hi: wb.y1 });
      if (Math.abs(w.a.y - w.b.y) < 1) for (const v of [wb.y0, wb.y1]) targets.y.push({ v, lo: wb.x0, hi: wb.x1 });
    }
  }
  if (snap.walls) {
    for (const { pts, id } of input.site ?? []) {
      if (skip?.has(id)) continue;
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length];
        if (Math.abs(p.x - q.x) < 1) targets.x.push({ v: p.x, lo: Math.min(p.y, q.y), hi: Math.max(p.y, q.y) });
        if (Math.abs(p.y - q.y) < 1) targets.y.push({ v: p.y, lo: Math.min(p.x, q.x), hi: Math.max(p.x, q.x) });
      });
    }
  }
  if (snap.objects) {
    for (const item of itemsOf(floor)) {
      if (skip?.has(item.id)) continue;
      const ib = boxOf(itemCorners(item));
      if (Math.max(ib.x0 - b.x1, b.x0 - ib.x1, ib.y0 - b.y1, b.y0 - ib.y1) > 2500) continue;
      for (const v of [ib.x0, (ib.x0 + ib.x1) / 2, ib.x1]) targets.x.push({ v, lo: ib.y0, hi: ib.y1 });
      for (const v of [ib.y0, (ib.y0 + ib.y1) / 2, ib.y1]) targets.y.push({ v, lo: ib.x0, hi: ib.x1 });
    }
  }
  if (snap.guides && settings.canvas.guides) {
    for (const g of floor.guides) targets[g.axis].push({ v: g.pos, lo: g.axis === "x" ? b.y0 : b.x0, hi: g.axis === "x" ? b.y1 : b.x1 });
  }

  for (const axis of ["x", "y"] as const) {
    const [lo, hi, a, z] = axis === "x" ? [b.x0, b.x1, b.y0, b.y1] : [b.y0, b.y1, b.x0, b.x1];
    let gap = reach;
    let hit: { v: number; lo: number; hi: number } | null = null;
    for (const t of targets[axis]) {
      for (const [k, edge] of [lo, (lo + hi) / 2, hi].entries()) {
        const d = Math.abs(edge - t.v) + (k === 1 ? reach * 0.2 : 0);
        if (d < gap) {
          gap = d;
          hit = t;
          result[axis] = delta[axis] + t.v - edge;
        }
      }
    }
    if (hit) {
      const [m, n] = [Math.min(hit.lo, a), Math.max(hit.hi, z)];
      lines.push(axis === "x" ? [{ x: hit.v, y: m }, { x: hit.v, y: n }] : [{ x: m, y: hit.v }, { x: n, y: hit.v }]);
    } else if (snap.grid) {
      result[axis] = delta[axis] + roundTo(lo, gridSize) - lo;
    }
  }
  return { delta: result, lines };
}

/** Position and rotation that put an object's back against the nearest wall. */
export function againstWall(floor: Floor, p: Pt, item: Pick<Item, "w" | "d" | "scale">, reach: number) {
  let best: { p: Pt; rot: number; d: number } | null = null;
  const depth = item.d * item.scale;
  for (const w of wallsOf(floor)) {
    const axis = axisOf(w);
    const hit = axis.locate(p);
    if (hit.s < 1 || hit.s > axis.length - 1) continue;
    const { d } = axis.at(hit.s);
    const n = { x: -d.y, y: d.x };
    const side = dot(sub(p, hit.p), n) >= 0 ? 1 : -1;
    const face = w.align === "center" ? w.thickness / 2 : (w.align === "right") === (side === 1) ? w.thickness : 0;
    const gap = Math.abs(hit.d - face - depth / 2);
    if (gap > reach + depth / 2 || (best && gap > best.d)) continue;
    const front = { x: n.x * side, y: n.y * side };
    best = { p: along(hit.p, front, face + depth / 2 + 5), rot: Math.round((angleOf(front) - 90 + 360) * 100) / 100 % 360, d: gap };
  }
  return best;
}
