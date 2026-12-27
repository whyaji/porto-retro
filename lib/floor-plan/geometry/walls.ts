import type { Opening, Wall } from "../model/schema";
import {
  add, along, angleOf, boxOf, boxesMeet, clamp, cross, dist, growBox, inPoly, len, lineCross, mid,
  mul, nearestOnSeg, normDeg, perp, RAD, segCross, signedArea, sub, unit,
  type Box, type Pt,
} from "./vec";

/** The drawn line of a wall, measured by distance from its start. */
export interface Axis {
  length: number;
  curved: boolean;
  at(s: number): { p: Pt; d: Pt };
  /** Distances needed to draw s0..s1 smoothly, ends included. */
  stops(s0: number, s1: number): number[];
  locate(p: Pt): { s: number; p: Pt; d: number };
}

const axisCache = new WeakMap<Wall, Axis>();

export function axisOf(wall: Wall): Axis {
  let axis = axisCache.get(wall);
  if (!axis) {
    axis = makeAxis(wall.a, wall.b, wall.bulge);
    axisCache.set(wall, axis);
  }
  return axis;
}

export function makeAxis(a: Pt, b: Pt, bulge: number): Axis {
  const chord = dist(a, b);
  const dir = unit(sub(b, a));
  const sag = clamp(bulge, -chord / 2, chord / 2);

  if (Math.abs(sag) < 1 || chord < 1) {
    return {
      length: chord,
      curved: false,
      at: (s) => ({ p: along(a, dir, s), d: dir }),
      stops: (s0, s1) => [s0, s1],
      locate: (p) => {
        const hit = nearestOnSeg(p, a, b);
        return { s: hit.t * chord, p: hit.p, d: hit.d };
      },
    };
  }

  const sign = Math.sign(sag);
  const h = Math.abs(sag);
  const r = (chord * chord) / (8 * h) + h / 2;
  const centre = along(mid(a, b), perp(dir), sag - sign * r);
  const start = angleOf(sub(a, centre));
  const sweep = (-sign * 4 * Math.atan((2 * h) / chord)) / RAD;
  const length = Math.abs(sweep) * RAD * r;
  const at = (s: number) => {
    const phi = (start + (sweep * s) / length) * RAD;
    const radial = { x: Math.cos(phi), y: Math.sin(phi) };
    return { p: along(centre, radial, r), d: mul(perp(radial), -sign) };
  };

  return {
    length,
    curved: true,
    at,
    stops: (s0, s1) => {
      const n = Math.max(1, Math.ceil(((s1 - s0) / length) * (Math.abs(sweep) / 2.5)));
      return Array.from({ length: n + 1 }, (_, i) => s0 + ((s1 - s0) * i) / n);
    },
    locate: (p) => {
      const turned = -sign * (angleOf(sub(p, centre)) - start);
      let delta = normDeg(turned);
      const span = Math.abs(sweep);
      if (delta > span) delta = delta - span < 360 - delta ? span : 0;
      const s = (delta / span) * length;
      const q = at(s).p;
      return { s, p: q, d: dist(p, q) };
    },
  };
}

/** Distance from the drawn line to each face: plus is towards perp(direction). */
export function faceOffsets(wall: Wall): { plus: number; minus: number } {
  const t = wall.thickness;
  if (wall.align === "left") return { plus: 0, minus: t };
  if (wall.align === "right") return { plus: t, minus: 0 };
  return { plus: t / 2, minus: t / 2 };
}

/** Centre of the wall body at a distance along the wall. */
export function bodyAt(wall: Wall, s: number): { p: Pt; d: Pt } {
  const { p, d } = axisOf(wall).at(s);
  const f = faceOffsets(wall);
  return { p: along(p, perp(d), (f.plus - f.minus) / 2), d };
}

export interface Piece {
  wall: Wall;
  s0: number;
  s1: number;
  /** Set where an opening replaces the full-height wall. */
  opening: Opening | null;
  plus: Pt[];
  minus: Pt[];
  poly: Pt[];
  box: Box;
}

interface End {
  plus: Pt;
  minus: Pt;
  node: Pt | null;
}

interface Joint {
  wall: Wall;
  end: "a" | "b";
  out: Pt;
  plus: number;
  minus: number;
}

export const JOIN_TOLERANCE = 1.5;

/** Mitred corners where walls share an endpoint. */
function solveEnds(walls: Wall[]): Map<Wall, { a: End; b: End }> {
  const result = new Map<Wall, { a: End; b: End }>();
  const nodes: { p: Pt; joints: Joint[] }[] = [];

  for (const wall of walls) {
    const axis = axisOf(wall);
    const f = faceOffsets(wall);
    const flat = (s: number): End => {
      const { p, d } = axis.at(s);
      return { plus: along(p, perp(d), f.plus), minus: along(p, perp(d), -f.minus), node: null };
    };
    result.set(wall, { a: flat(0), b: flat(axis.length) });

    const joints: Joint[] = [
      { wall, end: "a", out: axis.at(0).d, plus: f.plus, minus: f.minus },
      { wall, end: "b", out: mul(axis.at(axis.length).d, -1), plus: f.minus, minus: f.plus },
    ];
    for (const joint of joints) {
      const p = wall[joint.end];
      const node = nodes.find((n) => dist(n.p, p) <= JOIN_TOLERANCE);
      if (node) node.joints.push(joint);
      else nodes.push({ p, joints: [joint] });
    }
  }

  for (const { p, joints } of nodes) {
    if (joints.length < 2) continue;
    joints.sort((m, n) => angleOf(m.out) - angleOf(n.out));
    joints.forEach((j, i) => {
      const next = joints[(i + 1) % joints.length];
      if (next === j) return;
      const gap = normDeg(angleOf(next.out) - angleOf(j.out));
      if (gap < 4 || Math.abs(gap - 180) < 4) return;
      const m = lineCross(
        along(p, perp(j.out), j.plus), j.out,
        along(p, perp(next.out), -next.minus), next.out,
      );
      const reach = 5 * Math.max(j.plus + j.minus, next.plus + next.minus);
      if (!m || dist(m, p) > reach) return;
      setSide(result.get(j.wall)!, j, "plus", m);
      setSide(result.get(next.wall)!, next, "minus", m);
    });
    if (joints.length > 2) {
      for (const j of joints) result.get(j.wall)![j.end].node = p;
    }
  }
  return result;
}

/** Sides are relative to the joint's outward direction, which end b reverses. */
function setSide(ends: { a: End; b: End }, j: Joint, side: "plus" | "minus", p: Pt) {
  const flipped = side === "plus" ? "minus" : "plus";
  ends[j.end][j.end === "a" ? side : flipped] = p;
}

/** Walls cut into solid pieces and openings, with corners resolved. */
export function buildPieces(walls: Wall[], openings: Opening[]): Piece[] {
  const live = walls.filter((w) => dist(w.a, w.b) > 1);
  const ends = solveEnds(live);
  const pieces: Piece[] = [];

  for (const wall of live) {
    const axis = axisOf(wall);
    const f = faceOffsets(wall);
    const cuts = openings
      .filter((o) => o.wallId === wall.id)
      .map((o) => ({
        o,
        s0: clamp(o.t - o.width / 2, 0, axis.length),
        s1: clamp(o.t + o.width / 2, 0, axis.length),
      }))
      .filter((c) => c.s1 - c.s0 > 1)
      .sort((m, n) => m.s0 - n.s0);

    // A wall that ends on this one splits it, so each room gets its own finish
    const breaks = live.flatMap((other) =>
      other === wall
        ? []
        : [other.a, other.b].flatMap((p) => {
            const hit = axis.locate(p);
            const inside = hit.s > wall.thickness && hit.s < axis.length - wall.thickness;
            return inside && hit.d <= wall.thickness / 2 + 2 ? [hit.s] : [];
          }),
    );

    const spans: { s0: number; s1: number; o: Opening | null }[] = [];
    const solid = (from: number, to: number) => {
      const inner = breaks.filter((b) => b > from + 1 && b < to - 1).sort((m, n) => m - n);
      [from, ...inner].forEach((s0, i) => {
        const s1 = inner[i] ?? to;
        if (s1 - s0 > 0.5) spans.push({ s0, s1, o: null });
      });
    };
    let cursor = 0;
    for (const cut of cuts) {
      const s0 = Math.max(cut.s0, cursor);
      if (cut.s1 <= s0) continue;
      solid(cursor, s0);
      spans.push({ s0, s1: cut.s1, o: cut.o });
      cursor = cut.s1;
    }
    solid(cursor, axis.length);

    const end = ends.get(wall)!;
    for (const { s0, s1, o } of spans) {
      const stops = axis.stops(s0, s1);
      const first = s0 <= 0.5;
      const last = s1 >= axis.length - 0.5;
      const side = (which: "plus" | "minus") =>
        stops.map((s, i) => {
          if (i === 0 && first) return end.a[which];
          if (i === stops.length - 1 && last) return end.b[which];
          const { p, d } = axis.at(s);
          return along(p, perp(d), which === "plus" ? f.plus : -f.minus);
        });
      const plus = side("plus");
      const minus = side("minus");
      const poly = [
        ...plus,
        ...(last && end.b.node ? [end.b.node] : []),
        ...[...minus].reverse(),
        ...(first && end.a.node ? [end.a.node] : []),
      ];
      pieces.push({ wall, s0, s1, opening: o, plus, minus, poly, box: boxOf(poly) });
    }
  }
  return pieces;
}

/**
 * Outline of a union of polygons: every edge part that has open space on its
 * outer side. Works on the polygons as they are, without a boolean library.
 */
export function unionOutline(polys: { poly: Pt[]; box: Box; wall: Wall }[]) {
  const out: { a: Pt; b: Pt; wall: Wall }[] = [];

  for (const self of polys) {
    const { poly } = self;
    const outward = signedArea(poly) > 0 ? -1 : 1;
    const near = polys.filter((o) => o !== self && boxesMeet(growBox(o.box, 2), self.box));

    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const edge = sub(b, a);
      const size = len(edge);
      if (size < 0.5) continue;
      const n = mul(perp(edge), outward / size);
      const box = growBox(boxOf([a, b]), 1);
      const close = near.filter((o) => boxesMeet(o.box, box));

      const cuts = [0, 1];
      for (const { poly: other } of close) {
        for (let k = 0; k < other.length; k++) {
          const c = other[k];
          const d = other[(k + 1) % other.length];
          const hit = segCross(a, b, c, d, 1e-6);
          if (hit) cuts.push(clamp(hit.t, 0, 1));
          for (const q of [c, d]) {
            const foot = nearestOnSeg(q, a, b);
            if (foot.d < 0.5) cuts.push(foot.t);
          }
        }
      }
      cuts.sort((x, y) => x - y);

      let open: Pt | null = null;
      for (let k = 0; k + 1 < cuts.length; k++) {
        if ((cuts[k + 1] - cuts[k]) * size < 0.4) continue;
        const p = along(a, edge, cuts[k]);
        const q = along(a, edge, cuts[k + 1]);
        const probe = along(mid(p, q), n, 0.6);
        if (close.some((o) => inPoly(probe, o.poly))) {
          open = null;
          continue;
        }
        const previous = out[out.length - 1];
        if (open && dist(open, p) < 0.5) previous.b = q;
        else out.push({ a: p, b: q, wall: self.wall });
        open = q;
      }
    }
  }
  return out;
}

/** Centre, direction, and size of an opening, ready for drawing. */
export function openingFrame(wall: Wall, o: Opening) {
  const axis = axisOf(wall);
  let { p, d } = bodyAt(wall, clamp(o.t, 0, axis.length));
  let width = o.width;
  if (axis.curved) {
    // Frames are straight, so they span the chord between the jambs
    const a = bodyAt(wall, clamp(o.t - o.width / 2, 0, axis.length)).p;
    const b = bodyAt(wall, clamp(o.t + o.width / 2, 0, axis.length)).p;
    p = mid(a, b);
    d = unit(sub(b, a));
    width = dist(a, b);
  }
  const n = mul(perp(d), o.side);
  return {
    centre: p,
    d,
    n,
    width,
    at: (u: number, v: number): Pt => add(along(p, d, u), mul(n, v)),
  };
}

/** Two walls are in line when they share an end and point the same way. */
export function areCollinear(m: Wall, n: Wall): boolean {
  if (m.bulge || n.bulge) return false;
  const p = unit(sub(m.b, m.a));
  const q = unit(sub(n.b, n.a));
  return Math.abs(cross(p, q)) < 0.01;
}
