import { axisOf } from "../geometry/walls";
import { boxOf, boxesMeet, convexOverlap, dist, inPoly, type Pt } from "../geometry/vec";
import { areaOf, minus, overlap, regionOf, somewhereIn, type Region } from "../geometry/region";
import {
  buildableOf, footprintOf, itemCorners, itemSize, itemsOf, landOf, landOn, openingCorners, openingsOf, roomFaces, shownFloor, siteStats, wallPieces, wallsOf, zonesOf,
} from "./derive";
import type { Floor, Item, Opening, Project, Wall } from "./schema";

export interface Issue {
  id: string;
  level: "error" | "warning" | "note";
  text: string;
  ids: string[];
  at: Pt;
}

/** Objects that lie flat, hang, or stand in a wall do not collide. */
const FLAT = new Set(["rug", "drain", "skylight", "pergola", "balcony", "outlet", "lightSwitch", "breaker", "stair"]);
/** Chairs belong partly under a table. */
const SEATS = new Set(["chair", "officeChair", "stool"]);
const TABLES = new Set(["table", "desk", "counter", "tableSet"]);
const tucked = (a: Item, b: Item) => (SEATS.has(a.shape) && TABLES.has(b.shape)) || (SEATS.has(b.shape) && TABLES.has(a.shape));
const topOf = (i: Item) => i.z + itemSize(i).h;

export function checkFloor(floor: Floor): Issue[] {
  const issues: Issue[] = [];
  const walls = wallsOf(floor);
  const openings = openingsOf(floor);
  const items = itemsOf(floor);
  const byId = new Map(walls.map((w) => [w.id, w]));
  const add = (level: Issue["level"], text: string, ids: string[], at: Pt) =>
    issues.push({ id: `${text}:${ids.join()}:${Math.round(at.x)}:${Math.round(at.y)}`, level, text, ids, at });

  const spot = (o: Opening) => axisOf(byId.get(o.wallId)!).at(o.t).p;
  openings.forEach((o, i) => {
    const wall = byId.get(o.wallId);
    if (!wall) return;
    if (o.sill + o.height > wall.height + 1) add("error", "Opening is taller than its wall", [o.id], spot(o));
    if (o.frameDepth > wall.thickness) add("note", "Frame is deeper than the wall", [o.id], spot(o));
    for (const other of openings.slice(i + 1)) {
      if (other.wallId !== o.wallId) continue;
      const near = Math.abs(other.t - o.t) < (other.width + o.width) / 2 - 1;
      const stacked = o.sill < other.sill + other.height && other.sill < o.sill + o.height;
      if (near && stacked) add("error", "Two openings overlap", [o.id, other.id], spot(o));
    }
  });

  walls.forEach((w, i) => {
    if (axisOf(w).length < w.thickness) add("warning", "Wall is shorter than it is thick", [w.id], w.a);
    for (const other of walls.slice(i + 1)) {
      const same = (dist(w.a, other.a) < 2 && dist(w.b, other.b) < 2) || (dist(w.a, other.b) < 2 && dist(w.b, other.a) < 2);
      if (same && Math.abs(w.bulge) === Math.abs(other.bulge)) add("error", "Two walls lie on top of each other", [w.id, other.id], w.a);
    }
    for (const p of [w.a, w.b]) {
      const joined = walls.some((o) => o !== w && axisOf(o).locate(p).d <= o.thickness / 2 + 2);
      if (!joined) add("note", "Wall end is not connected", [w.id], p);
    }
  });

  const solid = wallPieces(walls, openings).filter((p) => !p.opening);
  const shapes = items.filter((i) => !FLAT.has(i.shape)).map((item) => {
    const corners = itemCorners(item);
    return { item, corners, box: boxOf(corners) };
  });
  for (const { item, corners, box } of shapes) {
    const hit = solid.find((p) => item.z < p.wall.base + p.wall.height && boxesMeet(p.box, box) && convexOverlap(corners, p.poly, 15));
    if (hit) add("warning", "Object overlaps a wall", [item.id], item);
  }
  shapes.forEach((m, i) => {
    for (const n of shapes.slice(i + 1)) {
      if (tucked(m.item, n.item)) continue;
      if (m.item.groupId && m.item.groupId === n.item.groupId) continue;
      if (topOf(m.item) <= n.item.z + 1 || topOf(n.item) <= m.item.z + 1) continue;
      if (boxesMeet(m.box, n.box) && convexOverlap(m.corners, n.corners, 15)) add("warning", "Two objects overlap", [m.item.id, n.item.id], m.item);
    }
  });

  for (const o of openings) {
    if (o.kind !== "door" || ["sliding", "pocket", "garage", "folding"].includes(o.style)) continue;
    const wall = byId.get(o.wallId);
    if (!wall) continue;
    const zone = swingZone(wall, o);
    const zoneBox = boxOf(zone);
    const block = shapes.find((s) => s.item.z < o.height && boxesMeet(s.box, zoneBox) && convexOverlap(s.corners, zone, 30));
    if (block) add("warning", "Door swing is blocked", [o.id, block.item.id], spot(o));
  }

  for (const { room, face } of roomFaces(floor)) {
    if (["balcony", "terrace"].includes(room.category)) continue;
    const own = openings.filter((o) => face.wallIds.includes(o.wallId) && touches(byId.get(o.wallId)!, o, face.poly));
    if (!own.some((o) => o.kind === "door")) add("warning", "Room has no door", [], face.label);
    const needsLight = ["living", "bedroom", "master", "kitchen", "dining", "office"].includes(room.category);
    const light = own.filter((o) => o.kind === "window" || ["glass", "french", "sliding"].includes(o.style)).reduce((s, o) => s + o.width * o.height, 0);
    if (needsLight && light < face.area * 0.1) add("note", "Glass area is below 10% of the floor area", [], face.label);
  }
  const rank = { error: 0, warning: 1, note: 2 };
  return issues.sort((a, b) => rank[a.level] - rank[b.level]);
}

/** Compares the open floor with the land: its boundary, setbacks, and building rules. */
export function checkSite(project: Project, floor: Floor): Issue[] {
  const land = landOf(project);
  const stats = siteStats(project);
  if (!land || !stats) return [];
  const issues: Issue[] = [];
  const add = (level: Issue["level"], text: string, ids: string[], at: Pt | null) =>
    issues.push({ id: `${text}:${ids.join()}`, level, text, ids, at: at ?? land.pts[0] });
  // Slivers under 100 cm² come from rounding
  const real = (r: Region) => areaOf(r) > 10_000;

  const plot = regionOf([land.pts]);
  const allowed = buildableOf(land);
  const house = footprintOf(shownFloor(project, floor));
  const outside = minus(house, plot);
  const crossing = minus(overlap(house, plot), allowed);
  if (real(outside)) add("error", "Building goes past the land boundary", [], somewhereIn(outside));
  if (real(crossing)) add("warning", "Building crosses the setback line", [], somewhereIn(crossing));

  for (const z of zonesOf(floor)) {
    const area = regionOf([z.pts]);
    const past = minus(area, plot);
    if (real(past)) add("warning", "Outdoor area goes past the land boundary", [z.id], somewhereIn(past));
    const under = z.roofed ? minus(overlap(area, plot), allowed) : [];
    if (real(under)) add("note", "Roofed area crosses the setback line", [z.id], somewhereIn(under));
  }

  if (landOn(floor)) {
    const { coverage, ratio, green } = land.limits;
    if (coverage !== null && stats.coverage > coverage + 0.05) add("warning", "Building coverage is above the limit", [land.id], null);
    if (ratio !== null && stats.ratio > ratio + 0.005) add("warning", "Floor area ratio is above the limit", [land.id], null);
    if (green !== null && stats.greenShare < green - 0.05) add("warning", "Green area is below the minimum", [land.id], null);
  }
  return issues;
}

/** Square in front of a door that its leaf sweeps through. */
function swingZone(wall: Wall, o: Opening): Pt[] {
  const c = openingCorners(wall, o);
  const edge = o.side === 1 ? [c[3], c[2]] : [c[0], c[1]];
  const back = o.side === 1 ? c[0] : c[3];
  const n = { x: edge[0].x - back.x, y: edge[0].y - back.y };
  const reach = (o.style === "double" || o.style === "french" ? o.width / 2 : o.width) * 0.92;
  const k = reach / wall.thickness;
  return [edge[0], edge[1], { x: edge[1].x + n.x * k, y: edge[1].y + n.y * k }, { x: edge[0].x + n.x * k, y: edge[0].y + n.y * k }];
}

/** Whether an opening leads into a room, tested just past each wall face. */
function touches(wall: Wall, o: Opening, poly: Pt[]): boolean {
  const { p, d } = axisOf(wall).at(o.t);
  const reach = wall.thickness + 40;
  return [1, -1].some((s) => inPoly({ x: p.x - d.y * reach * s, y: p.y + d.x * reach * s }, poly));
}
