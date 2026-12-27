export interface Pt {
  x: number;
  y: number;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
/** a + d * k */
export const along = (a: Pt, d: Pt, k: number): Pt => ({ x: a.x + d.x * k, y: a.y + d.y * k });
export const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
export const cross = (a: Pt, b: Pt) => a.x * b.y - a.y * b.x;
export const len = (a: Pt) => Math.hypot(a.x, a.y);
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const lerp = (a: Pt, b: Pt, t: number): Pt => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
/** Quarter turn: clockwise on screen, because y points down. */
export const perp = (a: Pt): Pt => ({ x: -a.y, y: a.x });
export const unit = (a: Pt): Pt => {
  const l = len(a);
  return l < 1e-9 ? { x: 1, y: 0 } : { x: a.x / l, y: a.y / l };
};
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const RAD = Math.PI / 180;
export const angleOf = (a: Pt) => Math.atan2(a.y, a.x) / RAD;
export const normDeg = (deg: number) => ((deg % 360) + 360) % 360;
/** The same line direction, turned so that text along it can be read. */
export const upright = (deg: number) => (deg > 90 || deg <= -90 ? deg - 180 * Math.sign(deg) : deg);

export function rotate(p: Pt, deg: number, about: Pt = { x: 0, y: 0 }): Pt {
  const c = Math.cos(deg * RAD);
  const s = Math.sin(deg * RAD);
  const dx = p.x - about.x;
  const dy = p.y - about.y;
  return { x: about.x + dx * c - dy * s, y: about.y + dx * s + dy * c };
}

/** Crossing point of two infinite lines, or null when they are parallel. */
export function lineCross(p: Pt, d: Pt, q: Pt, e: Pt): Pt | null {
  const k = cross(d, e);
  if (Math.abs(k) < 1e-6 * len(d) * len(e)) return null;
  return along(p, d, cross(sub(q, p), e) / k);
}

/** Parameters of the crossing of segments ab and cd, both within [-tol, 1 + tol]. */
export function segCross(a: Pt, b: Pt, c: Pt, d: Pt, tol = 0): { t: number; u: number } | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const k = cross(r, s);
  if (Math.abs(k) < 1e-9 * (len(r) * len(s) + 1e-9)) return null;
  const q = sub(c, a);
  const t = cross(q, s) / k;
  const u = cross(q, r) / k;
  return t >= -tol && t <= 1 + tol && u >= -tol && u <= 1 + tol ? { t, u } : null;
}

export function nearestOnSeg(p: Pt, a: Pt, b: Pt): { p: Pt; t: number; d: number } {
  const r = sub(b, a);
  const l2 = dot(r, r);
  const t = l2 < 1e-9 ? 0 : clamp(dot(sub(p, a), r) / l2, 0, 1);
  const q = lerp(a, b, t);
  return { p: q, t, d: dist(p, q) };
}

/** Signed area: positive when the points run clockwise on screen. */
export function signedArea(poly: Pt[]): number {
  let sum = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) sum += cross(poly[j], poly[i]);
  return sum / 2;
}

export function perimeterOf(poly: Pt[]): number {
  let sum = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) sum += dist(poly[j], poly[i]);
  return sum;
}

export function inPoly(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

export const inRegion = (p: Pt, poly: Pt[], holes: Pt[][] = []) =>
  inPoly(p, poly) && !holes.some((h) => inPoly(p, h));

export function distToPoly(p: Pt, poly: Pt[], closed = true): number {
  let best = Infinity;
  for (let i = closed ? 0 : 1; i < poly.length; i++) {
    best = Math.min(best, nearestOnSeg(p, poly[(i || poly.length) - 1], poly[i]).d);
  }
  return best;
}

export const EMPTY_BOX: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };

export function boxOf(pts: Iterable<Pt>): Box {
  const b = { ...EMPTY_BOX };
  for (const p of pts) {
    if (p.x < b.x0) b.x0 = p.x;
    if (p.x > b.x1) b.x1 = p.x;
    if (p.y < b.y0) b.y0 = p.y;
    if (p.y > b.y1) b.y1 = p.y;
  }
  return b;
}

export const joinBox = (a: Box, b: Box): Box => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1),
});
export const growBox = (b: Box, m: number): Box => ({
  x0: b.x0 - m,
  y0: b.y0 - m,
  x1: b.x1 + m,
  y1: b.y1 + m,
});
export const boxesMeet = (a: Box, b: Box) =>
  a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;
export const isEmptyBox = (b: Box) => !(b.x1 >= b.x0 && b.y1 >= b.y0);
export const inBox = (p: Pt, b: Box) => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1;

/** Corners of a rotated rectangle, clockwise on screen from the back left. */
export function rectCorners(c: Pt, w: number, d: number, rot: number): Pt[] {
  return [
    { x: -w / 2, y: -d / 2 },
    { x: w / 2, y: -d / 2 },
    { x: w / 2, y: d / 2 },
    { x: -w / 2, y: d / 2 },
  ].map((p) => add(rotate(p, rot), c));
}

/** Separating axis test for convex polygons. `slack` ignores shallow contact. */
export function convexOverlap(a: Pt[], b: Pt[], slack = 0): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const n = unit(perp(sub(poly[(i + 1) % poly.length], poly[i])));
      const pa = a.map((p) => dot(p, n));
      const pb = b.map((p) => dot(p, n));
      if (
        Math.max(...pa) - slack <= Math.min(...pb) ||
        Math.max(...pb) - slack <= Math.min(...pa)
      ) {
        return false;
      }
    }
  }
  return true;
}

/** A point well inside the region, for placing a label. */
export function labelPoint(poly: Pt[], holes: Pt[][] = []): Pt {
  const clearance = (p: Pt) =>
    inRegion(p, poly, holes)
      ? Math.min(distToPoly(p, poly), ...holes.map((h) => distToPoly(p, h)))
      : -1;
  const b = boxOf(poly);
  const centre = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  let best = centre;
  let score = clearance(centre);
  const centreScore = score;
  const steps = 14;
  for (let i = 1; i < steps; i++) {
    for (let j = 1; j < steps; j++) {
      const p = {
        x: b.x0 + ((b.x1 - b.x0) * i) / steps,
        y: b.y0 + ((b.y1 - b.y0) * j) / steps,
      };
      const s = clearance(p);
      if (s > score) {
        score = s;
        best = p;
      }
    }
  }
  return centreScore > score * 0.75 ? centre : best;
}

/** Parallel lines clipped to a region, aligned to the world origin. */
export function hatch(poly: Pt[], holes: Pt[][], deg: number, gap: number): [Pt, Pt][] {
  const flat = (p: Pt) => rotate(p, -deg);
  const loops = [poly, ...holes].map((l) => l.map(flat));
  const b = boxOf(loops[0]);
  const out: [Pt, Pt][] = [];
  if (gap <= 0 || (b.y1 - b.y0) / gap > 2000) return out;
  for (let y = Math.ceil(b.y0 / gap) * gap + 1e-3; y < b.y1; y += gap) {
    const xs: number[] = [];
    for (const loop of loops) {
      for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
        const p = loop[j];
        const q = loop[i];
        if (p.y > y !== q.y > y) xs.push(p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y));
      }
    }
    xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      if (xs[i + 1] - xs[i] > 1) {
        out.push([rotate({ x: xs[i], y }, deg), rotate({ x: xs[i + 1], y }, deg)]);
      }
    }
  }
  return out;
}

/** Points on an arc, from angle a0 to a1 in degrees. */
export function arcPts(c: Pt, r: number, a0: number, a1: number, step = 6): Pt[] {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / step));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (a0 + ((a1 - a0) * i) / n) * RAD;
    return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
  });
}
