import polygonClipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import { along, cross, dist, dot, labelPoint, lineCross, perp, signedArea, sub, unit, type Pt } from "./vec";

/** Areas made of one or more outlines, for adding up what covers the land. */
export type Region = MultiPolygon;

const ring = (pts: Pt[]): Polygon => [pts.map((p): [number, number] => [p.x, p.y])];
export const regionOf = (loops: Pt[][]): Region => {
  const polys = loops.filter((l) => l.length > 2).map(ring);
  if (!polys.length) return [];
  return attempt(() => polygonClipping.union(polys[0], ...polys.slice(1)), polys);
};

/** Clipping can fail on degenerate outlines. The fallback keeps the numbers usable. */
function attempt(fn: () => Region, fallback: Region): Region {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export const minus = (a: Region, b: Region): Region => (a.length && b.length ? attempt(() => polygonClipping.difference(a, b), a) : a);
export const join = (a: Region, b: Region): Region => (a.length && b.length ? attempt(() => polygonClipping.union(a, b), [...a, ...b]) : a.length ? a : b);
export const overlap = (a: Region, b: Region): Region => (a.length && b.length ? attempt(() => polygonClipping.intersection(a, b), []) : []);

const loopsOf = (r: Region): Pt[][][] => r.map((poly) => poly.map((l) => l.slice(0, -1).map(([x, y]) => ({ x, y }))));
export const polygonsOf = (r: Region) => loopsOf(r).map(([poly, ...holes]) => ({ poly, holes }));
/** Outer and inner outlines, all closed. */
export const outlinesOf = (r: Region): Pt[][] => loopsOf(r).flat();
export const areaOf = (r: Region): number =>
  loopsOf(r).reduce((sum, [outer, ...holes]) => sum + Math.abs(signedArea(outer)) - holes.reduce((s, h) => s + Math.abs(signedArea(h)), 0), 0);
/** The largest connected part, as its outline and holes. */
export const largestOf = (r: Region): { outer: Pt[]; holes: Pt[][] } | null => {
  const [outer, ...holes] = loopsOf(r).sort((a, b) => Math.abs(signedArea(b[0])) - Math.abs(signedArea(a[0])))[0] ?? [];
  return outer ? { outer, holes } : null;
};
export const somewhereIn = (r: Region): Pt | null => {
  const part = largestOf(r);
  return part && labelPoint(part.outer, part.holes);
};

/** Turns a side's direction into the one that points into the outline. */
export const inwardOf = (pts: Pt[], i: number): Pt => {
  const d = unit(sub(pts[(i + 1) % pts.length], pts[i]));
  const n = perp(d);
  return signedArea(pts) >= 0 ? n : { x: -n.x, y: -n.y };
};

/** What is left of an outline after each side moves in by its own distance. */
export function insetBy(pts: Pt[], gaps: number[]): Region {
  let left = regionOf([pts]);
  if (!gaps.some((g) => g > 0)) return left;
  const turn = Math.sign(signedArea(pts)) || 1;
  const strips = pts.flatMap((a, i): Pt[][] => {
    const gap = gaps[i] ?? 0;
    const b = pts[(i + 1) % pts.length];
    if (gap <= 0 || dist(a, b) < 1) return [];
    const n = inwardOf(pts, i);
    return [[a, b, along(b, n, gap), along(a, n, gap)]];
  });
  // At an inward corner the two strips leave a wedge between them
  const wedges = pts.flatMap((p, i): Pt[][] => {
    const before = (i - 1 + pts.length) % pts.length;
    const [g0, g1] = [gaps[before] ?? 0, gaps[i] ?? 0];
    const d0 = sub(p, pts[before]);
    const d1 = sub(pts[(i + 1) % pts.length], p);
    if (cross(d0, d1) * turn >= 0 || (g0 <= 0 && g1 <= 0)) return [];
    const [q0, q1] = [along(p, inwardOf(pts, before), g0), along(p, inwardOf(pts, i), g1)];
    const m = lineCross(q0, d0, q1, d1);
    return [m && dist(m, p) < 3 * Math.max(g0, g1) ? [p, q0, m, q1] : [p, q0, q1]];
  });
  for (const s of [...strips, ...wedges]) if (Math.abs(signedArea(s)) > 1) left = minus(left, regionOf([s]));
  return left;
}

/** Size of a rectangle at any angle, or null for other shapes. */
export function rectangleOf(pts: Pt[]): { w: number; d: number } | null {
  if (pts.length !== 4) return null;
  const e = pts.map((p, i) => sub(pts[(i + 1) % 4], p));
  const square = [0, 1, 2].every((i) => Math.abs(dot(unit(e[i]), unit(e[i + 1]))) < 0.002);
  if (!square) return null;
  // Width runs along the side that is closer to horizontal
  const flat = Math.abs(unit(e[0]).x) >= Math.abs(unit(e[1]).x);
  const [a, b] = [dist(pts[0], pts[1]), dist(pts[1], pts[2])];
  return flat ? { w: a, d: b } : { w: b, d: a };
}

/** The same rectangle with a new size. Its first corner stays in place. */
export function resizeRectangle(pts: Pt[], w: number, d: number): Pt[] {
  const [e0, e1] = [unit(sub(pts[1], pts[0])), unit(sub(pts[2], pts[1]))];
  const flat = Math.abs(e0.x) >= Math.abs(e1.x);
  const [a, b] = flat ? [w, d] : [d, w];
  const p1 = along(pts[0], e0, a);
  return [pts[0], p1, along(p1, e1, b), along(pts[0], e1, b)];
}

/** Moves one side sideways. The sides next to it stretch and keep their direction. */
export function slideSide(pts: Pt[], i: number, travel: number): Pt[] {
  const n = pts.length;
  const [a, b] = [pts[i], pts[(i + 1) % n]];
  const side = unit(perp(sub(b, a)));
  const from = along(a, side, travel);
  const dir = sub(b, a);
  const before = pts[(i - 1 + n) % n];
  const after = pts[(i + 2) % n];
  const a1 = lineCross(from, dir, before, sub(a, before)) ?? from;
  const b1 = lineCross(from, dir, after, sub(b, after)) ?? along(b, side, travel);
  return pts.map((p, k) => (k === i ? a1 : k === (i + 1) % n ? b1 : p));
}
