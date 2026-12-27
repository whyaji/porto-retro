import type { Wall } from "../model/schema";
import { axisOf, faceOffsets, JOIN_TOLERANCE } from "./walls";
import {
  along, angleOf, boxOf, boxesMeet, cross, dist, distToPoly, dot, growBox, inPoly, labelPoint, len,
  lerp, lineCross, perimeterOf, perp, rotate, segCross, signedArea, sub, unit,
  type Box, type Pt,
} from "./vec";

/** A closed area found between walls. `poly` follows the inner wall faces. */
export interface Face {
  poly: Pt[];
  holes: Pt[][];
  area: number;
  perimeter: number;
  /** Size along and across the room's longest wall. */
  width: number;
  length: number;
  label: Pt;
  wallIds: string[];
}

export interface RoomGraph {
  faces: Face[];
  /** Outer outline of each group of connected walls. */
  contours: Pt[][];
  /** Area inside the outer wall faces. */
  grossArea: number;
}

interface Seg {
  a: Pt;
  b: Pt;
  wallId: string;
  plus: number;
  minus: number;
  box: Box;
  cuts: number[];
}

interface Half {
  from: number;
  to: number;
  seg: Seg;
  forward: boolean;
  angle: number;
  used: boolean;
}

const MIN_ROOM_AREA = 60_000;

/** Wall ends that touch another wall's body are pulled onto its line. */
export function connectedEnds(walls: Wall[]): Map<Wall, { a: Pt; b: Pt }> {
  const result = new Map<Wall, { a: Pt; b: Pt }>();
  for (const wall of walls) {
    const pull = (p: Pt): Pt => {
      let best: { p: Pt; d: number } | null = null;
      for (const other of walls) {
        if (other === wall) continue;
        for (const q of [other.a, other.b]) if (dist(p, q) <= JOIN_TOLERANCE) return q;
        const hit = axisOf(other).locate(p);
        if (hit.d <= other.thickness / 2 + 2 && (!best || hit.d < best.d)) best = hit;
      }
      return best ? best.p : p;
    };
    result.set(wall, { a: pull(wall.a), b: pull(wall.b) });
  }
  return result;
}

function toSegs(walls: Wall[]): Seg[] {
  const ends = connectedEnds(walls);
  return walls.flatMap((wall) => {
    const axis = axisOf(wall);
    const f = faceOffsets(wall);
    const pts = axis.stops(0, axis.length).map((s) => axis.at(s).p);
    const end = ends.get(wall)!;
    pts[0] = end.a;
    pts[pts.length - 1] = end.b;
    return pts.slice(1).map((b, i) => ({
      a: pts[i],
      b,
      wallId: wall.id,
      plus: f.plus,
      minus: f.minus,
      box: growBox(boxOf([pts[i], b]), 1),
      cuts: [0, 1],
    }));
  });
}

export function detectRooms(allWalls: Wall[]): RoomGraph {
  const walls = allWalls.filter((w) => dist(w.a, w.b) > 1);
  const segs = toSegs(walls);

  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const m = segs[i];
      const n = segs[j];
      if (!boxesMeet(m.box, n.box)) continue;
      const tol = 1.5 / Math.max(1, Math.min(dist(m.a, m.b), dist(n.a, n.b)));
      const hit = segCross(m.a, m.b, n.a, n.b, tol);
      if (hit) {
        m.cuts.push(Math.min(1, Math.max(0, hit.t)));
        n.cuts.push(Math.min(1, Math.max(0, hit.u)));
      } else {
        for (const [host, guest] of [[m, n], [n, m]]) {
          for (const p of [guest.a, guest.b]) {
            const r = sub(host.b, host.a);
            const t = dot(sub(p, host.a), r) / Math.max(1, dot(r, r));
            if (t > 0 && t < 1 && dist(lerp(host.a, host.b, t), p) < 1.5) host.cuts.push(t);
          }
        }
      }
    }
  }

  // Merge points that are closer than the join tolerance
  const nodes: Pt[] = [];
  const buckets = new Map<string, number[]>();
  const cell = 4;
  const nodeAt = (p: Pt): number => {
    const cx = Math.round(p.x / cell);
    const cy = Math.round(p.y / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const id of buckets.get(`${cx + dx},${cy + dy}`) ?? []) {
          if (dist(nodes[id], p) < 2.5) return id;
        }
      }
    }
    nodes.push(p);
    const key = `${cx},${cy}`;
    buckets.set(key, [...(buckets.get(key) ?? []), nodes.length - 1]);
    return nodes.length - 1;
  };

  let edges = new Map<string, { u: number; v: number; seg: Seg }>();
  for (const seg of segs) {
    const cuts = seg.cuts.sort((x, y) => x - y);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const u = nodeAt(lerp(seg.a, seg.b, cuts[i]));
      const v = nodeAt(lerp(seg.a, seg.b, cuts[i + 1]));
      const key = u < v ? `${u}-${v}` : `${v}-${u}`;
      if (u !== v && !edges.has(key)) edges.set(key, { u, v, seg });
    }
  }

  // Loose ends cannot enclose anything
  for (;;) {
    const degree = new Map<number, number>();
    for (const { u, v } of edges.values()) {
      degree.set(u, (degree.get(u) ?? 0) + 1);
      degree.set(v, (degree.get(v) ?? 0) + 1);
    }
    const kept = new Map([...edges].filter(([, e]) => degree.get(e.u)! > 1 && degree.get(e.v)! > 1));
    if (kept.size === edges.size) break;
    edges = kept;
  }

  const outgoing = new Map<number, Half[]>();
  const halves: Half[] = [];
  for (const { u, v, seg } of edges.values()) {
    for (const [from, to, forward] of [[u, v, true], [v, u, false]] as const) {
      const half: Half = {
        from, to, seg, forward, used: false,
        angle: angleOf(sub(nodes[to], nodes[from])),
      };
      halves.push(half);
      outgoing.set(from, [...(outgoing.get(from) ?? []), half]);
    }
  }
  for (const list of outgoing.values()) list.sort((m, n) => m.angle - n.angle);

  const inner: Half[][] = [];
  const outer: Half[][] = [];
  for (const start of halves) {
    if (start.used) continue;
    const loop: Half[] = [];
    let half = start;
    while (!half.used) {
      half.used = true;
      loop.push(half);
      const list = outgoing.get(half.to)!;
      const back = list.findIndex((h) => h.to === half.from && h.seg === half.seg);
      half = list[(back - 1 + list.length) % list.length];
    }
    const area = signedArea(loop.map((h) => nodes[h.from]));
    if (area > 1) inner.push(loop);
    else if (area < -1) outer.push(loop);
  }

  const contours = outer.map((loop) => offsetLoop(loop, nodes)).filter((p) => p.length > 2);
  const rings = outer.map((loop) => loop.map((h) => nodes[h.from]));
  const isNested = (i: number) =>
    rings.some((ring, k) => k !== i && Math.abs(signedArea(ring)) > Math.abs(signedArea(rings[i])) && inPoly(rings[i][0], ring));

  const faces: Face[] = [];
  const axes: Pt[][] = [];
  for (const loop of inner) {
    const poly = offsetLoop(loop, nodes);
    const area = signedArea(poly);
    if (poly.length < 3 || area < MIN_ROOM_AREA) continue;
    axes.push(loop.map((h) => nodes[h.from]));
    faces.push({
      poly, holes: [], area, perimeter: perimeterOf(poly), ...spanOf(poly),
      label: poly[0],
      wallIds: [...new Set(loop.map((h) => h.seg.wallId))],
    });
  }

  // A group of walls standing free inside a room cuts a hole in it
  rings.forEach((ring, i) => {
    if (!isNested(i)) return;
    let host = -1;
    axes.forEach((axis, k) => {
      const own = inPoly(ring[0], axis) && distToPoly(ring[0], axis) > 1;
      if (own && (host < 0 || signedArea(axis) < signedArea(axes[host]))) host = k;
    });
    if (host < 0) return;
    const face = faces[host];
    face.holes.push(contours[i]);
    face.area -= Math.abs(signedArea(contours[i]));
    face.perimeter += perimeterOf(contours[i]);
  });
  for (const face of faces) face.label = labelPoint(face.poly, face.holes);

  const roots = contours.filter((_, i) => !isNested(i));
  return {
    faces,
    contours: roots,
    grossArea: roots.reduce((sum, c) => sum + Math.abs(signedArea(c)), 0),
  };
}

/** Moves a loop of wall lines sideways onto the wall faces it runs along. */
function offsetLoop(loop: Half[], nodes: Pt[]): Pt[] {
  // The traversal keeps the enclosed side at perp(direction)
  const lines = loop.map((h) => {
    const a = nodes[h.from];
    const d = unit(sub(nodes[h.to], a));
    const gap = h.forward ? h.seg.plus : h.seg.minus;
    return { d, gap, corner: a, p: along(a, perp(d), gap) };
  });
  const out: Pt[] = [];
  lines.forEach((line, i) => {
    const prev = lines[(i - 1 + lines.length) % lines.length];
    const turn = cross(prev.d, line.d);
    const before = along(line.corner, perp(prev.d), prev.gap);
    if (Math.abs(turn) < 0.03) {
      if (Math.abs(prev.gap - line.gap) < 0.5 && dot(prev.d, line.d) > 0) {
        if (Math.abs(turn) > 0.004) out.push(line.p);
      } else out.push(before, line.p);
      return;
    }
    const m = lineCross(prev.p, prev.d, line.p, line.d);
    if (m && dist(m, line.corner) < 8 * Math.max(prev.gap, line.gap, 50)) out.push(m);
    else out.push(before, line.p);
  });
  return out;
}

function spanOf(poly: Pt[]): { width: number; length: number } {
  let longest = { x: 1, y: 0 };
  for (let i = 0; i < poly.length; i++) {
    const e = sub(poly[(i + 1) % poly.length], poly[i]);
    if (len(e) > len(longest) + 1) longest = e;
  }
  let deg = angleOf(longest);
  deg -= Math.round(deg / 90) * 90;
  const b = boxOf(poly.map((p) => rotate(p, -deg)));
  return { width: b.x1 - b.x0, length: b.y1 - b.y0 };
}
