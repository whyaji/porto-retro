import { bodyAt, axisOf, buildPieces, unionOutline, type Piece } from "../geometry/walls";
import { connectedEnds, detectRooms, type Face, type RoomGraph } from "../geometry/rooms";
import { areaOf, insetBy, join, minus, outlinesOf, overlap, regionOf, type Region } from "../geometry/region";
import { zoneType } from "../catalog/zones";
import {
  add, along, boxOf, dist, EMPTY_BOX, inBox, inPoly, inRegion, joinBox, mid, perp, rectCorners,
  type Box, type Pt,
} from "../geometry/vec";
import type { Dim, El, Floor, Item, Land, Opening, Project, Room, Wall, Zone } from "./schema";

/** Remembers the last few results, keyed by the identity of every input. */
function memoByRefs<T, R>(fn: (items: T[]) => R, size = 24): (items: T[]) => R {
  let entries: { items: T[]; result: R }[] = [];
  return (items) => {
    const hit = entries.find((e) => e.items.length === items.length && e.items.every((x, i) => x === items[i]));
    if (hit) return hit.result;
    const result = fn(items);
    entries = [{ items, result }, ...entries].slice(0, size);
    return result;
  };
}

const isWall = (e: El): e is Wall => e.type === "wall";
const isOpening = (e: El): e is Opening => e.type === "opening";
const isItem = (e: El): e is Item => e.type === "item";

export const wallsOf = (floor: Floor) => floor.elements.filter(isWall);
export const openingsOf = (floor: Floor) => floor.elements.filter(isOpening);
export const itemsOf = (floor: Floor) => floor.elements.filter(isItem);
export const zonesOf = (floor: Floor) => floor.elements.filter((e): e is Zone => e.type === "zone");
export const landOn = (floor: Floor): Land | null => floor.elements.find((e): e is Land => e.type === "land") ?? null;
export const landOf = (project: Project): Land | null => {
  for (const f of project.floors) {
    const land = landOn(f);
    if (land) return land;
  }
  return null;
};

/* ---------- Layout mode ---------- */

/** Thin enough that no area or length changes when it is rounded for display. */
const HAIR = 0.01;
const thinWalls = new WeakMap<Wall, Wall>();
const thinFloors = new WeakMap<Floor, Floor>();

/** The floor with every wall reduced to its line. Ids stay the same. */
function thinFloor(floor: Floor): Floor {
  let thin = thinFloors.get(floor);
  if (!thin) {
    const ends = connectedEnds(wallsOf(floor));
    thin = {
      ...floor,
      elements: floor.elements.map((el) => {
        if (el.type !== "wall") return el;
        const { a, b } = ends.get(el)!;
        const old = thinWalls.get(el);
        if (old && dist(old.a, a) < 1e-6 && dist(old.b, b) < 1e-6) return old;
        const next: Wall = { ...el, a, b, thickness: HAIR, align: "center" };
        thinWalls.set(el, next);
        return next;
      }),
    };
    thinFloors.set(floor, thin);
  }
  return thin;
}

/** The floor as it is measured now. Edits always use the real one. */
export const withLayout = (floor: Floor, layout: boolean): Floor => (layout ? thinFloor(floor) : floor);
export const shownFloor = (project: Project, floor: Floor): Floor => withLayout(floor, project.settings.canvas.layout);

/** Depth of door and window symbols on a wall that is drawn as a line. */
const SKETCH = 90;
const sketchWalls = new WeakMap<Wall, Wall>();
const sketchFloors = new WeakMap<Floor, Floor>();

/** A wall as layout mode draws it. Its ends stay put, so openings keep their distances. */
export function sketchWall(wall: Wall): Wall {
  let sketch = sketchWalls.get(wall);
  if (!sketch) sketchWalls.set(wall, (sketch = { ...wall, thickness: SKETCH, align: "center" }));
  return sketch;
}

/** The floor as it is drawn and clicked on now. */
export function drawnFloor(project: Project, floor: Floor): Floor {
  if (!project.settings.canvas.layout) return floor;
  let sketch = sketchFloors.get(floor);
  if (!sketch) sketchFloors.set(floor, (sketch = { ...floor, elements: floor.elements.map((e) => (e.type === "wall" ? sketchWall(e) : e)) }));
  return sketch;
}

const pieces = memoByRefs((els: (Wall | Opening)[]) =>
  buildPieces(els.filter(isWall), els.filter(isOpening)));
const graph = memoByRefs((walls: Wall[]) => detectRooms(walls));
const outline = memoByRefs((list: Piece[]) => unionOutline(list));

export const wallPieces = (walls: Wall[], openings: Opening[]): Piece[] => pieces([...walls, ...openings]);
export const wallOutline = (list: Piece[]) => outline(list);
export const roomGraph = (floor: Floor): RoomGraph => graph(wallsOf(floor));

export interface RoomFace {
  room: Room;
  face: Face;
}

const faceCache = new WeakMap<Room[], { graph: RoomGraph; result: RoomFace[] }>();

export function roomFaces(floor: Floor): RoomFace[] {
  const g = roomGraph(floor);
  const cached = faceCache.get(floor.rooms);
  if (cached?.graph === g) return cached.result;
  const result = floor.rooms.flatMap((room) => {
    const face = g.faces.find((f) => inRegion(room.anchor, f.poly, f.holes));
    return face ? [{ room, face }] : [];
  });
  faceCache.set(floor.rooms, { graph: g, result });
  return result;
}

export const itemSize = (item: Item) => ({
  w: item.w * item.scale, d: item.d * item.scale, h: item.h * item.scale,
});

export function itemCorners(item: Item): Pt[] {
  const { w, d } = itemSize(item);
  return rectCorners(item, w, d, item.rot);
}

/** Four corners of the part of the wall an opening takes up. */
export function openingCorners(wall: Wall, o: Opening): Pt[] {
  const { p, d } = bodyAt(wall, o.t);
  const n = perp(d);
  const u = o.width / 2;
  const v = wall.thickness / 2;
  return [[-u, -v], [u, -v], [u, v], [-u, v]].map(([a, b]) => along(along(p, d, a), n, b));
}

export function wallCorners(wall: Wall): Pt[] {
  const axis = axisOf(wall);
  const f = wall.align === "left" ? [0, wall.thickness] : wall.align === "right" ? [wall.thickness, 0] : [wall.thickness / 2, wall.thickness / 2];
  const stops = axis.stops(0, axis.length).map((s) => axis.at(s));
  return [
    ...stops.map(({ p, d }) => along(p, perp(d), f[0])),
    ...stops.reverse().map(({ p, d }) => along(p, perp(d), -f[1])),
  ];
}

const POINT_KEYS = { wall: ["a", "b", "m"], opening: ["o0", "o1", "oc"], item: ["c0", "c1", "c2", "c3", "e0", "e1", "e2", "e3", "m"] };

/** Named points a dimension can attach to. */
export function anchorPoint(floor: Floor, id: string, key: string): Pt | null {
  const el = floor.elements.find((e) => e.id === id);
  if (!el) return null;
  if (el.type === "wall") {
    if (key === "a") return el.a;
    if (key === "b") return el.b;
    const axis = axisOf(el);
    return axis.at(axis.length / 2).p;
  }
  if (el.type === "opening") {
    const wall = floor.elements.find((e): e is Wall => e.id === el.wallId && e.type === "wall");
    if (!wall) return null;
    const shift = key === "o0" ? -el.width / 2 : key === "o1" ? el.width / 2 : 0;
    return bodyAt(wall, el.t + shift).p;
  }
  if (el.type === "zone" || el.type === "land") return el.pts[Number(key.slice(1))] ?? null;
  if (el.type === "item") {
    if (key === "m") return { x: el.x, y: el.y };
    const c = itemCorners(el);
    const i = Number(key[1]);
    return key[0] === "c" ? c[i] : mid(c[i], c[(i + 1) % 4]);
  }
  return null;
}

export function anchorPoints(floor: Floor, el: El): { key: string; p: Pt }[] {
  if (el.type === "zone" || el.type === "land") return el.pts.map((p, i) => ({ key: `v${i}`, p }));
  if (el.type !== "wall" && el.type !== "opening" && el.type !== "item") return [];
  return POINT_KEYS[el.type].flatMap((key) => {
    const p = anchorPoint(floor, el.id, key);
    return p ? [{ key, p }] : [];
  });
}

/** End points of the dimension line, and what it measures. */
export function dimGeometry(dim: Dim) {
  const { a, b } = dim;
  let d: Pt;
  if (dim.mode === "horizontal") d = { x: Math.sign(b.x - a.x) || 1, y: 0 };
  else if (dim.mode === "vertical") d = { x: 0, y: Math.sign(b.y - a.y) || 1 };
  else {
    const l = dist(a, b) || 1;
    d = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  }
  const n = perp(d);
  const span = (b.x - a.x) * d.x + (b.y - a.y) * d.y;
  const p = along(a, n, dim.offset);
  return { p, q: along(p, d, span), d, n, length: Math.abs(span) };
}

/** Approximate size of a note, since text is measured only while drawing. */
export function noteCorners(n: { x: number; y: number; text: string; size: number; rot: number }): Pt[] {
  const lines = n.text.split("\n");
  const w = Math.max(1, ...lines.map((l) => l.length)) * n.size * 0.56;
  const h = lines.length * n.size * 1.25;
  return rectCorners({ x: 0, y: 0 }, w, h, n.rot).map((p) => add(p, n));
}

export function elementPoints(floor: Floor, el: El): Pt[] {
  switch (el.type) {
    case "wall": return wallCorners(el);
    case "item": return itemCorners(el);
    case "line":
    case "zone":
    case "land": return el.pts;
    case "note": return noteCorners(el);
    case "dim": {
      const g = dimGeometry(el);
      return [el.a, el.b, g.p, g.q];
    }
    case "opening": {
      const wall = floor.elements.find((e): e is Wall => e.id === el.wallId && e.type === "wall");
      return wall ? openingCorners(wall, el) : [];
    }
  }
}

export function selectionBox(floor: Floor, ids: Iterable<string>): Box {
  const wanted = new Set(ids);
  return boxOf(floor.elements.filter((e) => wanted.has(e.id)).flatMap((e) => elementPoints(floor, e)));
}

export function floorBox(floor: Floor): Box {
  return floor.elements.reduce((b, e) => joinBox(b, boxOf(elementPoints(floor, e))), EMPTY_BOX);
}

/** Bounds of the walls alone: the size of the building. */
export function buildingBox(floor: Floor): Box {
  return boxOf(wallsOf(floor).flatMap(wallCorners));
}

export interface FloorStats {
  gross: number;
  net: number;
  perimeter: number;
  width: number;
  depth: number;
  rooms: number;
}

export function floorStats(floor: Floor): FloorStats {
  const g = roomGraph(floor);
  const b = buildingBox(floor);
  return {
    gross: g.grossArea,
    net: g.faces.reduce((s, f) => s + f.area, 0),
    perimeter: g.contours.reduce((s, c) => s + c.reduce((l, p, i) => l + dist(p, c[(i + 1) % c.length]), 0), 0),
    width: Math.max(0, b.x1 - b.x0),
    depth: Math.max(0, b.y1 - b.y0),
    rooms: g.faces.length,
  };
}

/* ---------- Land ---------- */

const insets = new WeakMap<Land, Region>();
/** Where the rules allow a building: the land inside its setback lines. */
export function buildableOf(land: Land): Region {
  let region = insets.get(land);
  if (!region) insets.set(land, (region = insetBy(land.pts, land.setbacks)));
  return region;
}

export interface Loop {
  pts: Pt[];
  id: string;
  /** Its corners are points of the element, so a dimension can attach to them. */
  own: boolean;
}

/** Outlines on the land that points and objects can snap to. */
export function siteLoops(project: Project, floor: Floor): Loop[] {
  const visible = new Set(project.layers.filter((l) => l.visible).map((l) => l.id));
  const land = landOf(project);
  const own = landOn(floor);
  const out: Loop[] = zonesOf(floor).filter((z) => !z.hidden && visible.has(z.layerId)).map((z) => ({ pts: z.pts, id: z.id, own: true }));
  if (land && !land.hidden && visible.has(land.layerId)) {
    out.push({ pts: land.pts, id: land.id, own: Boolean(own) });
    if (land.setbacks.some((s) => s > 0)) out.push(...outlinesOf(buildableOf(land)).map((pts) => ({ pts, id: land.id, own: false })));
  }
  return out;
}

export const footprintOf = (floor: Floor): Region => regionOf(roomGraph(floor).contours);

/** What shows of each outdoor area: not under the building, and not under areas on top of it. */
export type ZoneParts = Map<string, { region: Region; area: number }>;
const parts = memoByRefs((items: (RoomGraph | Zone)[]): ZoneParts => {
  const [house, ...zones] = items as [RoomGraph, ...Zone[]];
  let taken = regionOf(house.contours);
  const out: ZoneParts = new Map();
  for (const zone of zones.reverse()) {
    const region = minus(regionOf([zone.pts]), taken);
    taken = join(taken, regionOf([zone.pts]));
    out.set(zone.id, { region, area: areaOf(region) });
  }
  return out;
});
/** Expects the shown floor, so areas meet the wall lines in layout mode. */
export const zoneParts = (shown: Floor): ZoneParts => parts([roomGraph(shown), ...zonesOf(shown)]);

export interface SiteShare {
  kind: "building" | "zone" | "free";
  zone: Zone | null;
  area: number;
}

export interface SiteStats {
  land: Land;
  area: number;
  buildable: number;
  /** Ground floor plus roofed areas, within the land. */
  built: number;
  open: number;
  green: number;
  /** All floors together. */
  floorArea: number;
  /** Percent of the land that is built on, and planted. */
  coverage: number;
  greenShare: number;
  /** Floor area divided by land area. */
  ratio: number;
  /** Everything on the land, without counting any part twice. */
  shares: SiteShare[];
}

let lastSite: { key: unknown[]; result: SiteStats } | null = null;

export function siteStats(project: Project): SiteStats | null {
  const land = landOf(project);
  if (!land) return null;
  const home = project.floors.find((f) => landOn(f) === land)!;
  const floors = project.floors.map((f) => shownFloor(project, f));
  const zones = zonesOf(home);
  const key = [land, ...zones, ...floors.map(roomGraph)];
  if (lastSite && lastSite.key.length === key.length && key.every((k, i) => k === lastSite!.key[i])) return lastSite.result;

  const plot = regionOf([land.pts]);
  const area = areaOf(plot);
  const house = overlap(plot, footprintOf(shownFloor(project, home)));
  const shares: SiteShare[] = [{ kind: "building", zone: null, area: areaOf(house) }];
  let left = areaOf(plot) - shares[0].area;
  let green = 0;
  const visible = zoneParts(shownFloor(project, home));
  let built = shares[0].area;
  // Where areas overlap, the one drawn on top counts
  for (const zone of [...zones].reverse()) {
    const part = areaOf(overlap(plot, visible.get(zone.id)!.region));
    left -= part;
    shares.push({ kind: "zone", zone, area: part });
    if (zoneType(zone.category).green) green += part;
    if (zone.roofed) built += part;
  }
  shares.push({ kind: "free", zone: null, area: Math.max(0, left) });
  const floorArea = floors.reduce((s, f) => s + roomGraph(f).grossArea, 0);
  const result: SiteStats = {
    land, area, buildable: areaOf(buildableOf(land)), built, open: Math.max(0, area - built), green, floorArea,
    coverage: area ? (built / area) * 100 : 0, greenShare: area ? (green / area) * 100 : 0, ratio: area ? floorArea / area : 0,
    shares: shares.filter((s) => s.kind === "building" || s.area > 1000),
  };
  lastSite = { key, result };
  return result;
}

/** Height of a floor's surface above the ground floor. */
export function floorElevation(project: Project, floorId: string): number {
  let z = 0;
  for (const f of project.floors) {
    if (f.id === floorId) return z;
    z += f.height;
  }
  return 0;
}

export function roomAt(floor: Floor, p: Pt): RoomFace | null {
  return roomFaces(floor).find(({ face }) => {
    return inBox(p, boxOf(face.poly)) && inPoly(p, face.poly) && !face.holes.some((h) => inPoly(p, h));
  }) ?? null;
}
