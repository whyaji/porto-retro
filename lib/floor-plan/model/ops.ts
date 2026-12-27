import { areCollinear, axisOf, JOIN_TOLERANCE, makeAxis } from "../geometry/walls";
import { add, along, clamp, cross, dist, dot, inRegion, len, normDeg, rotate, segCross, sub, unit, upright, EMPTY_BOX, isEmptyBox, joinBox, type Pt } from "../geometry/vec";
import { detectRooms } from "../geometry/rooms";
import { finish, roomCategory } from "../catalog/materials";
import { anchorPoint, dimGeometry, floorBox, landOn, roomGraph, wallsOf } from "./derive";
import { makeFloor, makeLand, makeRoom, uid } from "./factory";
import type { Dim, DimAnchor, El, Floor, Land, Opening, Project, Room, Wall, Zone } from "./schema";

/** Pure edits. Every function returns new objects and leaves its input alone. */

export const mapFloor = (project: Project, floorId: string, fn: (f: Floor) => Floor): Project => {
  let changed = false;
  const floors = project.floors.map((f) => {
    if (f.id !== floorId) return f;
    const next = fn(f);
    if (next === f) return f;
    changed = true;
    return next.elements === f.elements ? next : normalize(next);
  });
  return changed ? { ...project, floors } : project;
};

export const patchElements = (floor: Floor, ids: Iterable<string>, fn: (el: El) => El): Floor => {
  const wanted = new Set(ids);
  return { ...floor, elements: floor.elements.map((e) => (wanted.has(e.id) ? fn(e) : e)) };
};

/* ---------- Consistency ---------- */

/** Restores every rule that links elements: openings, dimensions, rooms. */
export function normalize(floor: Floor): Floor {
  const walls = new Map(wallsOf(floor).map((w) => [w.id, w]));
  const kept = floor.elements.flatMap((el): El[] => {
    if (el.type !== "opening") return [el];
    const wall = walls.get(el.wallId);
    return wall ? [fitOpening(el, wall)] : [];
  });
  let next: Floor = { ...floor, elements: kept };
  if (kept.some((e) => e.type === "dim" && (e.a.ref || e.b.ref))) {
    next = { ...next, elements: kept.map((e) => (e.type === "dim" ? followAnchors(next, e) : e)) };
  }
  return { ...next, rooms: matchRooms(next) };
}

/** Space an opening keeps from the end of its wall. */
export const endMargin = (o: Pick<Opening, "style">, wall: Wall) =>
  o.style === "corner" ? 0 : Math.min(wall.thickness / 2 + 10, axisOf(wall).length / 4);

function fitOpening(o: Opening, wall: Wall): Opening {
  const length = axisOf(wall).length;
  const margin = endMargin(o, wall);
  const width = clamp(o.width, 1, Math.max(1, length - margin * 2));
  const t = clamp(o.t, margin + width / 2, length - margin - width / 2);
  return Math.abs(width - o.width) < 0.01 && Math.abs(t - o.t) < 0.01 ? o : { ...o, width, t };
}

function followAnchors(floor: Floor, dim: Dim): Dim {
  const follow = (anchor: DimAnchor): DimAnchor => {
    if (!anchor.ref) return anchor;
    const p = anchorPoint(floor, anchor.ref.id, anchor.ref.key);
    if (!p) return { ...anchor, ref: null };
    return dist(p, anchor) < 0.01 ? anchor : { ...anchor, x: p.x, y: p.y };
  };
  const a = follow(dim.a);
  const b = follow(dim.b);
  return a === dim.a && b === dim.b ? dim : { ...dim, a, b };
}

/** Keeps room settings attached to the boundary they were made for. */
function matchRooms(floor: Floor): Room[] {
  const { faces } = roomGraph(floor);
  const free = [...floor.rooms];
  const rooms = faces.map((face) => {
    const i = free.findIndex((r) => inRegion(r.anchor, face.poly, face.holes));
    if (i < 0) return makeRoom(face.label);
    const [room] = free.splice(i, 1);
    return dist(room.anchor, face.label) < 1 ? room : { ...room, anchor: face.label };
  });
  const same = rooms.length === floor.rooms.length && rooms.every((r, i) => r === floor.rooms[i]);
  return same ? floor.rooms : rooms;
}

/* ---------- Moving ---------- */

const isLocked = (project: Project, el: El) =>
  el.locked || Boolean(project.layers.find((l) => l.id === el.layerId)?.locked);

export const editableIds = (project: Project, floor: Floor, ids: Iterable<string>): string[] => {
  const wanted = new Set(ids);
  return floor.elements.filter((e) => wanted.has(e.id) && !isLocked(project, e)).map((e) => e.id);
};

const samePoint = (a: Pt, b: Pt) => dist(a, b) <= JOIN_TOLERANCE;

/** Moves elements. Walls that share a corner with a moved wall stretch along. */
export function moveElements(floor: Floor, ids: string[], delta: Pt, stretch = true): Floor {
  const moved = new Set(ids);
  const hosts = floor.elements.filter((e): e is Wall => e.type === "wall" && moved.has(e.id));
  const corners = hosts.flatMap((w) => [w.a, w.b]);
  return {
    ...floor,
    elements: floor.elements.map((el): El => {
      if (el.type === "wall" && !moved.has(el.id)) {
        if (!stretch || el.locked) return el;
        const follow = (p: Pt) => (corners.some((c) => samePoint(c, p)) ? add(p, delta) : slideAlong(el, p, delta, hosts));
        const [a, b] = [follow(el.a), follow(el.b)];
        return (a === el.a && b === el.b) || dist(a, b) < 10 ? el : { ...el, a, b };
      }
      return moved.has(el.id) ? shift(floor, el, delta, moved) : el;
    }),
  };
}

/** A wall that ends on the side of a moved wall grows or shrinks to stay on it. */
function slideAlong(wall: Wall, end: Pt, delta: Pt, hosts: Wall[]): Pt {
  const host = hosts.find((h) => !h.bulge && axisOf(h).locate(end).d <= JOIN_TOLERANCE);
  if (!host || wall.bulge) return end;
  const own = unit(sub(wall.b, wall.a));
  const side = unit(sub(host.b, host.a));
  const turn = cross(own, side);
  // Nearly parallel walls meet too far away to follow
  return Math.abs(turn) < 0.2 ? end : along(end, own, cross(delta, side) / turn);
}

function shift(floor: Floor, el: El, d: Pt, moved: Set<string>): El {
  switch (el.type) {
    case "wall": return { ...el, a: add(el.a, d), b: add(el.b, d) };
    case "item":
    case "note": return { ...el, x: el.x + d.x, y: el.y + d.y };
    case "line":
    case "zone":
    case "land": return { ...el, pts: el.pts.map((p) => add(p, d)) };
    case "dim": {
      const free = !el.a.ref && !el.b.ref;
      if (free) return { ...el, a: { ...el.a, ...add(el.a, d) }, b: { ...el.b, ...add(el.b, d) } };
      const span = unit(sub(el.b, el.a));
      return { ...el, offset: el.offset + cross(span, d) };
    }
    case "opening": {
      if (moved.has(el.wallId)) return el;
      const wall = floor.elements.find((e): e is Wall => e.id === el.wallId && e.type === "wall");
      return wall ? { ...el, t: el.t + dot(axisOf(wall).at(el.t).d, d) } : el;
    }
  }
}

export function moveWallEnd(floor: Floor, wallId: string, end: "a" | "b", to: Pt, alone = false): Floor {
  const wall = floor.elements.find((e): e is Wall => e.id === wallId && e.type === "wall");
  if (!wall) return floor;
  const from = wall[end];
  return {
    ...floor,
    elements: floor.elements.map((el) => {
      if (el.type !== "wall" || (alone && el.id !== wallId)) return el;
      if (el.id === wallId) return { ...el, [end]: to };
      if (el.locked) return el;
      const a = samePoint(el.a, from);
      const b = samePoint(el.b, from);
      return a || b ? { ...el, a: a ? to : el.a, b: b ? to : el.b } : el;
    }),
  };
}

/** Rotates a point without the rounding noise that builds up over many turns. */
function turnPoint(p: Pt, deg: number, about: Pt, parts = 1e4): Pt {
  const q = rotate(p, deg, about);
  return { x: Math.round(q.x * parts) / parts, y: Math.round(q.y * parts) / parts };
}

/** Adds two directions, without rounding noise such as 269.99999999999994. */
export const sumDeg = (a: number, b: number) => (Math.round(normDeg(a + b) * 1e6) / 1e6) % 360;

export function rotateElements(floor: Floor, ids: string[], deg: number, about: Pt, parts?: number): Floor {
  return patchElements(floor, ids, (el): El => {
    const turn = (p: Pt) => turnPoint(p, deg, about, parts);
    switch (el.type) {
      case "wall": return { ...el, a: turn(el.a), b: turn(el.b) };
      case "item":
      case "note": return { ...el, ...turn(el), rot: sumDeg(el.rot, deg) } as El;
      case "line":
      case "zone":
      case "land": return { ...el, pts: el.pts.map(turn) };
      case "dim": return { ...el, mode: "aligned", a: { ...el.a, ...turn(el.a) }, b: { ...el.b, ...turn(el.b) } };
      case "opening": return el;
    }
  });
}

/** Turns the whole drawing, locked and hidden parts too. North turns along when asked. */
export const turnProject = (project: Project, deg: number, withNorth: boolean): Project =>
  turnBy(project, deg, withNorth ? deg : 0);

/** Undoes every turn of the whole drawing, however many there were. */
export const resetTurn = (project: Project): Project => {
  const { turn } = project.settings;
  return turn ? turnBy(project, -turn.deg, -turn.north) : project;
};

/** Points north somewhere else. A direction set by hand stays when the drawing is reset. */
export const setNorth = (project: Project, deg: number): Project => {
  const { settings } = project;
  const north = sumDeg(deg, 0);
  return north === settings.north ? project : { ...project, settings: { ...settings, north, turn: settings.turn && { ...settings.turn, north: 0 } } };
};

function turnBy(project: Project, deg: number, northBy: number): Project {
  const { settings } = project;
  const north = sumDeg(settings.north, northBy);
  const box = project.floors.reduce((b, f) => joinBox(b, floorBox(f)), EMPTY_BOX);
  if (isEmptyBox(box)) return { ...project, settings: { ...settings, north, turn: null } };
  // A centre on the grid keeps quarter turns on the grid. Later turns share it, so they can be undone exactly
  const onGrid = (v: number) => Math.round(v / settings.gridSize) * settings.gridSize;
  const old = settings.turn;
  const about = old ? { x: old.x, y: old.y } : { x: onGrid((box.x0 + box.x1) / 2), y: onGrid((box.y0 + box.y1) / 2) };
  const total = sumDeg(old?.deg ?? 0, deg);
  const turn = total ? { deg: total, north: sumDeg(old?.north ?? 0, northBy), ...about } : null;
  const next: Project = { ...project, settings: { ...settings, north, turn } };
  // Extra digits on the way, so that coming back lands on the same numbers
  const parts = total % 90 === 0 ? 1e3 : 1e6;
  const quarter = deg % 90 === 0;
  const swap = quarter && deg % 180 !== 0;

  const before = (el: El): El => {
    if (el.type !== "dim" || el.mode === "aligned" || quarter) return el;
    // Off the page's axes only an aligned dimension can keep its length
    const g = dimGeometry(el);
    const b = along(el.a, g.d, g.length);
    return dist(b, el.b) < 0.01 ? el : { ...el, b: { ...b, ref: null } };
  };
  const after = (el: El, old: El): El => {
    if (el.type === "note") return { ...el, rot: normDeg(upright(el.rot > 180 ? el.rot - 360 : el.rot)) };
    if (el.type !== "dim" || old.type !== "dim" || !quarter || old.mode === "aligned") return el;
    return { ...el, mode: (old.mode === "horizontal") === swap ? "vertical" : "horizontal" };
  };
  return {
    ...next,
    floors: next.floors.map((f) => {
      const turned = rotateElements({ ...f, elements: f.elements.map(before) }, f.elements.map((e) => e.id), deg, about, parts);
      return normalize({
        ...turned,
        elements: turned.elements.map((el, i) => after(el, f.elements[i])),
        rooms: f.rooms.map((r) => ({ ...r, anchor: turnPoint(r.anchor, deg, about, parts) })),
        // Guides are upright or level, so they only survive quarter turns
        guides: !quarter ? [] : f.guides.map((g) => {
          const p = turnPoint(g.axis === "x" ? { x: g.pos, y: about.y } : { x: about.x, y: g.pos }, deg, about, parts);
          const axis = swap ? (g.axis === "x" ? "y" : "x") : g.axis;
          return { ...g, axis, pos: p[axis] };
        }),
      });
    }),
  };
}

export function flipElements(floor: Floor, ids: string[], axis: "x" | "y", about: Pt): Floor {
  const flip = (p: Pt): Pt => (axis === "x" ? { x: 2 * about.x - p.x, y: p.y } : { x: p.x, y: 2 * about.y - p.y });
  const moved = new Set(ids);
  return patchElements(floor, ids, (el): El => {
    switch (el.type) {
      case "wall": return { ...el, a: flip(el.a), b: flip(el.b), bulge: -el.bulge, align: el.align === "left" ? "right" : el.align === "right" ? "left" : "center" };
      case "item": return { ...el, ...flip(el), mirror: !el.mirror, rot: normDeg(axis === "x" ? -el.rot : 180 - el.rot) } as El;
      case "note": return { ...el, ...flip(el) } as El;
      case "line":
      case "zone":
      case "land": return { ...el, pts: el.pts.map(flip) };
      case "dim": return { ...el, a: { ...el.a, ...flip(el.a) }, b: { ...el.b, ...flip(el.b) }, offset: -el.offset };
      case "opening": return moved.has(el.wallId) ? { ...el, side: el.side === 1 ? -1 : 1 } : { ...el, hinge: el.hinge === "left" ? "right" : "left" };
    }
  });
}

export function removeElements(floor: Floor, ids: Iterable<string>): Floor {
  const gone = new Set(ids);
  return { ...floor, elements: floor.elements.filter((e) => !gone.has(e.id)) };
}

/** Copies with new ids. Links between copied elements point to the copies. */
export function cloneElements(els: El[], delta: Pt, floor: Floor): El[] {
  const ids = new Map(els.map((e) => [e.id, uid()]));
  const groups = new Map<string, string>();
  const copied = new Set(els.map((e) => e.id));
  return els.flatMap((el): El[] => {
    // A project has one piece of land
    if (el.type === "land") return [];
    let groupId = el.groupId;
    if (groupId) {
      if (!groups.has(groupId)) groups.set(groupId, uid());
      groupId = groups.get(groupId)!;
    }
    const fresh = { ...el, id: ids.get(el.id)!, groupId };
    if (fresh.type === "opening") {
      if (ids.has(fresh.wallId)) return [{ ...fresh, wallId: ids.get(fresh.wallId)! }];
      const wall = floor.elements.find((e) => e.id === fresh.wallId);
      return wall ? [{ ...fresh, t: fresh.t + fresh.width + 200 }] : [];
    }
    if (fresh.type === "dim") {
      const relink = (a: DimAnchor): DimAnchor => ({
        x: a.x + delta.x, y: a.y + delta.y,
        ref: a.ref && ids.has(a.ref.id) ? { ...a.ref, id: ids.get(a.ref.id)! } : null,
      });
      return [{ ...fresh, a: relink(fresh.a), b: relink(fresh.b) }];
    }
    return [shift(floor, fresh, delta, copied)];
  });
}

/* ---------- Walls ---------- */

export function splitWall(floor: Floor, wallId: string, s: number): Floor {
  const wall = floor.elements.find((e): e is Wall => e.id === wallId && e.type === "wall");
  if (!wall) return floor;
  const axis = axisOf(wall);
  if (s < 50 || s > axis.length - 50) return floor;
  const at = axis.at(s).p;
  // Each half keeps the radius, so its sagitta follows from its own length
  const sagitta = (length: number) => {
    if (!axis.curved) return 0;
    const r = (dist(wall.a, wall.b) ** 2 / 4 + wall.bulge ** 2) / (2 * Math.abs(wall.bulge));
    return Math.sign(wall.bulge) * r * (1 - Math.cos(length / r / 2));
  };
  const first: Wall = { ...wall, b: at, bulge: sagitta(s) };
  const second: Wall = { ...wall, id: uid(), a: at, bulge: sagitta(axis.length - s) };
  return {
    ...floor,
    elements: floor.elements.flatMap((el): El[] => {
      if (el.id === wallId) return [first, second];
      if (el.type === "opening" && el.wallId === wallId && el.t > s) return [{ ...el, wallId: second.id, t: el.t - s }];
      return [el];
    }),
  };
}

/** Merges two walls in line that share an end. Null when they cannot join. */
export function joinWalls(floor: Floor, m: Wall, n: Wall): Floor | null {
  if (!areCollinear(m, n)) return null;
  const pair = (["a", "b"] as const).flatMap((p) => (["a", "b"] as const).map((q) => [p, q] as const))
    .find(([p, q]) => dist(m[p], n[q]) <= Math.max(m.thickness, n.thickness));
  if (!pair) return null;
  const start = pair[0] === "b" ? m.a : m.b;
  const end = pair[1] === "a" ? n.b : n.a;
  // Keep the direction of the first wall so its openings stay in place
  const joined: Wall = pair[0] === "b" ? { ...m, a: start, b: end } : { ...m, a: end, b: start };
  const axis = axisOf(joined);
  const walls = new Map([[m.id, m], [n.id, n]]);
  return {
    ...floor,
    elements: floor.elements.flatMap((el): El[] => {
      if (el.id === m.id) return [joined];
      if (el.id === n.id) return [];
      if (el.type === "opening" && walls.has(el.wallId)) {
        const old = walls.get(el.wallId)!;
        const reversed = dot(sub(old.b, old.a), sub(joined.b, joined.a)) < 0;
        const t = axis.locate(axisOf(old).at(el.t).p).s;
        return [{ ...el, wallId: joined.id, t, ...(reversed ? { side: el.side === 1 ? -1 as const : 1 as const, hinge: el.hinge === "left" ? "right" as const : "left" as const } : {}) }];
      }
      return [el];
    }),
  };
}

/** Lengthens the loose ends of a straight wall until they reach another wall. */
export function extendWall(floor: Floor, wall: Wall): Floor | null {
  if (wall.bulge) return null;
  const others = wallsOf(floor).filter((w) => w.id !== wall.id);
  const d = unit(sub(wall.b, wall.a));
  const reach = (from: Pt, dir: Pt): Pt | null => {
    if (others.some((o) => samePoint(o.a, from) || samePoint(o.b, from) || axisOf(o).locate(from).d < 2)) return null;
    let best: Pt | null = null;
    for (const o of others) {
      const axis = axisOf(o);
      const stops = axis.stops(0, axis.length).map((s) => axis.at(s).p);
      for (let i = 1; i < stops.length; i++) {
        const hit = segCross(from, along(from, dir, 50_000), stops[i - 1], stops[i], 1e-4);
        if (!hit) continue;
        const p = along(from, dir, hit.t * 50_000);
        if (!best || dist(from, p) < dist(from, best)) best = p;
      }
    }
    return best;
  };
  const a = reach(wall.a, { x: -d.x, y: -d.y });
  const b = reach(wall.b, d);
  if (!a && !b) return null;
  // Extend one end at a time: the nearer one first
  const useA = a && (!b || dist(a, wall.a) <= dist(b, wall.b));
  return moveWallEnd(floor, wall.id, useA ? "a" : "b", (useA ? a : b)!, true);
}

export const setWallLength = (floor: Floor, wall: Wall, length: number): Floor => {
  const chord = dist(wall.a, wall.b);
  const target = wall.bulge ? (length / axisOf(wall).length) * chord : length;
  return moveWallEnd(floor, wall.id, "b", along(wall.a, unit(sub(wall.b, wall.a)), Math.max(10, target)));
};

/** Drops a wall that would repeat an existing one. */
export const wallExists = (floor: Floor, a: Pt, b: Pt) =>
  wallsOf(floor).some((w) => !w.bulge && ((samePoint(w.a, a) && samePoint(w.b, b)) || (samePoint(w.a, b) && samePoint(w.b, a))));

/** Sagitta of the arc from a to b that passes through p. */
export function bulgeThrough(a: Pt, b: Pt, p: Pt): number {
  const chord = sub(b, a);
  const l = len(chord);
  if (l < 1) return 0;
  const u = dot(sub(p, a), chord) / l - l / 2;
  const v = cross(chord, sub(p, a)) / l;
  if (Math.abs(v) < 5) return 0;
  const half = l / 2;
  const k = (u * u + v * v - half * half) / (2 * v);
  const r = Math.hypot(half, k);
  return clamp(v > 0 ? k + r : k - r, -half, half);
}

export const wallLength = (a: Pt, b: Pt, bulge: number) => makeAxis(a, b, bulge).length;

/* ---------- Land and outdoor areas ---------- */

/** Draws the land, or gives the existing one a new outline. It belongs to the lowest floor. */
export function putLand(project: Project, pts: Pt[]): Project {
  const old = project.floors.map(landOn).find(Boolean);
  const same = old && old.pts.length === pts.length;
  const land = old
    ? { ...old, pts, setbacks: same ? old.setbacks : pts.map(() => Math.min(...old.setbacks)), roads: same ? old.roads : [] }
    : makeLand(pts);
  return {
    ...project,
    floors: project.floors.map((f, i) => {
      if (i && !landOn(f)) return f;
      const rest = f.elements.filter((e) => e.type !== "land");
      return { ...f, elements: i ? rest : [land, ...rest] };
    }),
  };
}

/** Changes the list of floors. The land stays with whichever floor is lowest then. */
export function setFloors(project: Project, floors: Floor[]): Project {
  const land = project.floors.map(landOn).find(Boolean);
  if (!land || (floors[0] && landOn(floors[0]))) return { ...project, floors };
  return {
    ...project,
    floors: floors.map((f, i) => {
      if (!i) return { ...f, elements: [land, ...f.elements] };
      return landOn(f) ? { ...f, elements: f.elements.filter((e) => e.type !== "land") } : f;
    }),
  };
}

/** Adds a corner on side `i`. Both halves keep the side's setback. */
export function insertCorner<T extends Land | Zone>(el: T, i: number, p: Pt): T {
  const at = <V,>(list: V[], v: V) => [...list.slice(0, i + 1), v, ...list.slice(i + 1)];
  const next = { ...el, pts: at(el.pts, p) };
  return next.type === "land"
    ? { ...next, setbacks: at(next.setbacks, next.setbacks[i] ?? 0), roads: next.roads.flatMap((r) => (r < i ? [r] : r === i ? [r, r + 1] : [r + 1])) }
    : next;
}

/** Removes corner `i`. The side before it takes over. */
export function removeCorner<T extends Land | Zone>(el: T, i: number): T {
  if (el.pts.length <= 3) return el;
  const next = { ...el, pts: el.pts.filter((_, k) => k !== i) };
  return next.type === "land"
    ? { ...next, setbacks: next.setbacks.filter((_, k) => k !== i), roads: next.roads.flatMap((r) => (r < i ? [r] : r === i ? [] : [r - 1])) }
    : next;
}

/** New rooms inside an outline take a category. Rooms that were there keep theirs. */
export function nameNewRooms(before: Floor, after: Floor, outline: Pt[], category: string): Floor {
  const next = normalize(after);
  const known = new Set(before.rooms.map((r) => r.id));
  return {
    ...next,
    rooms: next.rooms.map((r) => (known.has(r.id) || !inRegion(r.anchor, outline) ? r : { ...r, category, floor: finish(roomCategory(category).floor) })),
  };
}

/* ---------- Floors ---------- */

export function addFloor(project: Project, name: string, copyOf?: Floor): { project: Project; id: string } {
  const floor = copyOf ? cloneFloor(copyOf, name) : makeFloor(name, project.settings);
  const at = copyOf ? project.floors.findIndex((f) => f.id === copyOf.id) + 1 : project.floors.length;
  const floors = [...project.floors.slice(0, at), floor, ...project.floors.slice(at)];
  return { project: { ...project, floors }, id: floor.id };
}

function cloneFloor(floor: Floor, name: string): Floor {
  return {
    ...floor, id: uid(), name,
    // Gardens and driveways belong to the ground, not to every storey
    elements: cloneElements(floor.elements.filter((e) => e.type !== "zone"), { x: 0, y: 0 }, floor),
    rooms: floor.rooms.map((r) => ({ ...r, id: uid() })),
    guides: floor.guides.map((g) => ({ ...g, id: uid() })),
  };
}

export const moveInList = <T>(list: T[], from: number, to: number): T[] => {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};

/** Checks a set of walls encloses at least one room. Used by importers. */
export const enclosesRoom = (walls: Wall[]) => detectRooms(walls).faces.length > 0;

/** Parts of a new straight wall that no existing wall already covers. */
export function uncovered(floor: Floor, a: Pt, b: Pt): [Pt, Pt][] {
  const length = dist(a, b);
  const d = unit(sub(b, a));
  let free: [number, number][] = [[0, length]];
  for (const w of wallsOf(floor)) {
    if (w.bulge || Math.abs(cross(d, unit(sub(w.b, w.a)))) > 0.01 || Math.abs(cross(d, sub(w.a, a))) > 5) continue;
    const [s0, s1] = [dot(sub(w.a, a), d), dot(sub(w.b, a), d)].sort((x, y) => x - y);
    free = free.flatMap(([m, n]): [number, number][] =>
      s1 <= m || s0 >= n ? [[m, n]] : [[m, Math.max(m, s0)], [Math.min(n, s1), n]]);
  }
  return free.filter(([m, n]) => n - m > 20).map(([m, n]) => [along(a, d, m), along(a, d, n)]);
}
