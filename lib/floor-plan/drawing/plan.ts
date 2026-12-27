import { colorOf, roomCategory, textureOf } from "../catalog/materials";
import { catalogItem } from "../catalog/furniture";
import { makeCtx, type PlanShape, type Slot } from "../catalog/kit";
import { shapeOf } from "../catalog/shapes";
import { zoneType } from "../catalog/zones";
import { inwardOf, largestOf, outlinesOf } from "../geometry/region";
import {
  add, along, angleOf, boxOf, dist, dot, EMPTY_BOX, growBox, hatch, joinBox, labelPoint, mid, perp, rotate, unit, upright, sub,
  type Box, type Pt,
} from "../geometry/vec";
import { bodyAt, axisOf } from "../geometry/walls";
import {
  buildableOf, buildingBox, dimGeometry, itemCorners, itemSize, landOf, landOn, noteCorners, openingCorners, openingsOf, roomFaces,
  sketchWall, wallOutline, wallPieces, wallsOf, withLayout, zoneParts, zonesOf, type RoomFace, type ZoneParts,
} from "../model/derive";
import { rotateElements } from "../model/ops";
import type { Dim, El, Floor, Item, Land, Line, Note, Opening, Project, Room, Unit, Wall, Zone } from "../model/schema";
import { formatArea, formatLength } from "../model/units";
import { openingPrims } from "./openings";
import { label, line, poly, type Prim } from "./prims";

export interface PlanGroup {
  id: string | null;
  layerId: string | null;
  box: Box;
  prims: Prim[];
}

export interface PlanOptions {
  tr: (text: string) => string;
  dimensions: boolean;
  roomLabels: boolean;
  objectLabels: boolean;
  wallLabels: boolean;
  furniture: boolean;
  annotations: boolean;
  /** Floor patterns. Off in draft quality. */
  hatches: boolean;
  /** Room background colors. */
  roomColors: boolean;
  /** Walls as lines, rooms as strong color blocks measured to those lines. */
  layout: boolean;
  /** The land and its outdoor areas. */
  land: boolean;
  /** Shows the land's outline faintly on the other floors. */
  landEverywhere: boolean;
}

export const planOptions = (project: Project, tr: PlanOptions["tr"]): PlanOptions => {
  const { canvas, display } = project.settings;
  return {
    tr,
    dimensions: canvas.dimensions && display.annotations,
    roomLabels: canvas.roomLabels,
    objectLabels: canvas.objectLabels,
    wallLabels: canvas.wallLabels,
    furniture: display.furniture,
    annotations: display.annotations,
    hatches: display.quality2d !== "draft",
    roomColors: true,
    layout: canvas.layout,
    land: true,
    landEverywhere: true,
  };
};

const SLOT_COLORS: Record<Exclude<Slot, "main" | "accent">, string> = {
  metal: "~#9aa3a6", dark: "~#4a5255", white: "@paper", glass: "~#8fc3cb", mirror: "~#b9ccd2", water: "~#56a9d6",
  leaf: "~#6b9a56", trunk: "~#86654a", soil: "~#6d5542", screen: "~#2b3a42", glow: "~#f0c65a", wood: "~#b98f62",
  paper: "~#d9d6cf",
};

/** Item symbol in its own frame. Shared by the plan and the catalog tiles. */
export function symbolPrims(
  shape: string, w: number, d: number, h: number, style: string,
  params: Item["params"], main: string, accent: string,
): Prim[] {
  const fillOf = (s: PlanShape) => {
    if (!s.fill || s.fill === "none") return undefined;
    if (s.fill === "main") return `~${main}`;
    if (s.fill === "accent") return `~${accent}`;
    return SLOT_COLORS[s.fill];
  };
  return shapeOf(shape).plan(makeCtx(w, d, h, style, params)).map((s) => ({
    k: "poly", pts: s.pts, closed: s.closed, fill: fillOf(s), stroke: "@ink", lw: s.lw ?? 0.95,
    dash: s.dash ? [5, 4] : undefined,
  }));
}

const itemCache = new WeakMap<Item, Prim[]>();

export function itemPrims(item: Item): Prim[] {
  let prims = itemCache.get(item);
  if (!prims) {
    const { w, d, h } = itemSize(item);
    const place = (p: Pt) => add(rotate(item.mirror ? { x: -p.x, y: p.y } : p, item.rot), item);
    prims = symbolPrims(item.shape, w, d, h, item.style, item.params, colorOf(item.finish), item.accent)
      .map((p) => (p.k === "poly" ? { ...p, pts: p.pts.map(place), alpha: item.finish.opacity } : p));
    itemCache.set(item, prims);
  }
  return prims;
}

const faded = new WeakMap<Item, Prim[]>();
/** Furniture steps back in layout mode, so the division of space stands out. */
function fadedPrims(item: Item): Prim[] {
  let prims = faded.get(item);
  if (!prims) faded.set(item, (prims = itemPrims(item).map((p) => (p.k === "poly" ? { ...p, alpha: (p.alpha ?? 1) * 0.3 } : p))));
  return prims;
}

const HATCHES: Record<string, [deg: number, gap: number][]> = {
  planks: [[0, 180]], decking: [[90, 140]], herringbone: [[45, 220], [135, 220]],
  tile: [[0, 200], [90, 200]], tileLarge: [[0, 600], [90, 600]], subway: [[0, 100]],
  stone: [[20, 520], [115, 640]], brick: [[0, 120]], marble: [[32, 900]], block: [[0, 200], [90, 400]],
};

const hatchCache = new WeakMap<object, Map<string, Prim[]>>();

const pattern = (outer: Pt[], holes: Pt[][], texture: string): Prim[] =>
  (HATCHES[texture] ?? []).flatMap(([deg, gap]) =>
    hatch(outer, holes, deg, gap).map(([a, b]) => ({ ...line(a, b, "@ink", 0.4), alpha: 0.13 })));

/** Color of a room in layout mode and in the charts. */
export const blockColor = (room: Pick<Room, "color" | "category">) => room.color ?? roomCategory(room.category).block;
export const zoneColor = (zone: Pick<Zone, "color" | "category">) => zone.color ?? zoneType(zone.category).color;

function roomFill({ room, face }: RoomFace, o: PlanOptions): Prim[] {
  const texture = textureOf(room.floor);
  const key = `${texture}|${room.color}|${room.category}|${o.hatches}|${o.roomColors}|${o.layout}`;
  let byKey = hatchCache.get(face);
  if (!byKey) hatchCache.set(face, (byKey = new Map()));
  let prims = byKey.get(key);
  if (!prims) {
    prims = [poly(face.poly, {
      holes: face.holes,
      fill: !o.roomColors ? "@paper" : o.layout ? `^${blockColor(room)}` : `~${room.color ?? roomCategory(room.category).color}`,
    })];
    if (o.hatches && !o.layout) prims.push(...pattern(face.poly, face.holes, texture));
    byKey.set(key, prims);
  }
  return prims;
}

export const roomTitle = (rf: RoomFace, tr: PlanOptions["tr"]) =>
  rf.room.name || (rf.room.category === "custom" ? tr("Room") : tr(roomCategory(rf.room.category).name));

function roomLabel(rf: RoomFace, unitOf: Unit, tr: PlanOptions["tr"]): Prim[] {
  const { face } = rf;
  const small = Math.min(face.width, face.length) < 1500;
  const title = roomTitle(rf, tr);
  const size = `${formatLength(face.width, unitOf, false)} × ${formatLength(face.length, unitOf, false)}`;
  const fit = { width: face.width * 0.9, px: Math.max(title.length * 7.2, small ? 0 : size.length * 5.4) };
  return [
    label(face.label, title, { size: 12.5, bold: true, dy: small ? -0.55 : -1.1, halo: true, fit }),
    label(face.label, formatArea(face.area, unitOf), { size: 11, color: "@soft", dy: small ? 0.65 : 0.15, halo: true, fit }),
    ...(small ? [] : [label(face.label, size, { size: 10, color: "@soft", dy: 1.45, halo: true, fit })]),
  ];
}

/** A dimension line with architectural ticks. `snug` keeps the number inside its own span. */
export function dimensionPrims(a: Pt, b: Pt, p: Pt, q: Pt, text: string, color = "@dim", tick = 60, snug = false): Prim[] {
  const d = unit(sub(q, p));
  const slash = rotate(d, -45);
  const ext = (from: Pt, to: Pt): Prim[] => {
    const l = dist(from, to);
    if (l < 1) return [];
    const u = unit(sub(to, from));
    return [line(along(from, u, Math.min(60, l * 0.5)), along(to, u, tick * 0.9), color, 0.45)];
  };
  return [
    ...ext(a, p), ...ext(b, q),
    line(along(p, d, -tick * 0.7), along(q, d, tick * 0.7), color, 0.55),
    ...[p, q].map((c) => line(along(c, slash, -tick), along(c, slash, tick), color, 1.3)),
    label(mid(p, q), text, { size: 10.5, color, rot: upright(angleOf(d)), dy: -0.75, halo: true, ...(snug ? { fit: { width: dist(p, q) * 0.94, px: text.length * 6 } } : {}) }),
  ];
}

export function dimPrims(dim: Dim, unitOf: Unit): Prim[] {
  const g = dimGeometry(dim);
  return dimensionPrims(dim.a, dim.b, g.p, g.q, formatLength(g.length, unitOf, false));
}

export function notePrims(n: Note): Prim[] {
  const lines = n.text.split("\n");
  return lines.map((text, i) => ({
    k: "text", x: n.x, y: n.y, text, size: n.size, unit: "mm", color: n.color ?? "@ink", align: "center",
    rot: n.rot, dy: (i - (lines.length - 1) / 2) * 1.25,
  }));
}

const DASHES: Record<Line["dash"], number[] | undefined> = {
  solid: undefined, dashed: [9, 5], dotted: [1.5, 4], centre: [16, 4, 3, 4],
};

/* ---------- Layout mode ---------- */

/** A wall as one line that stops at its openings. */
function wallLine(wall: Wall, shown: Wall, openings: Opening[]): Prim[] {
  const axis = axisOf(wall);
  const { d } = axis.at(0);
  // The shown line may run a little past the drawn ends to meet the next wall
  const [s0, s1] = axis.curved ? [0, axis.length] : [dot(sub(shown.a, wall.a), d), dot(sub(shown.b, wall.a), d)];
  const gaps = openings.filter((o) => o.wallId === wall.id).map((o) => [o.t - o.width / 2, o.t + o.width / 2]).sort((a, b) => a[0] - b[0]);
  const out: Prim[] = [];
  let from = s0;
  for (const [a, b] of [...gaps, [s1, s1]]) {
    if (a - from > 1) {
      out.push({
        k: "poly", closed: false, stroke: "@ink", lw: wall.kind === "exterior" ? 2.6 : 1.6, square: true,
        pts: axis.stops(from, a).map((s) => axis.at(s).p),
      });
    }
    from = Math.max(from, b);
  }
  return out;
}

const thinOpenings = new WeakMap<Opening, { wall: Wall; prims: Prim[] }>();
function thinOpening(wall: Wall, o: Opening): Prim[] {
  const old = thinOpenings.get(o);
  if (old?.wall === wall) return old.prims;
  const prims = openingPrims(wall, o);
  thinOpenings.set(o, { wall, prims });
  return prims;
}

/* ---------- Land ---------- */

const SETBACK = "@setback";
const ROAD = 3000;

/** Text that sits just outside or inside a line, at any zoom. */
function besideLine(a: Pt, b: Pt, towards: Pt, text: string, o: Partial<Extract<Prim, { k: "text" }>>, at = mid(a, b), gap = 0.95): Prim {
  const rot = upright(angleOf(sub(b, a)));
  const up = rotate({ x: 0, y: -1 }, rot);
  return label(at, text, { rot, dy: dot(towards, up) > 0 ? -gap : gap, halo: true, ...o });
}

function landPrims(land: Land, unitOf: Unit, o: PlanOptions): { under: Prim[]; over: Prim[] } {
  const under: Prim[] = [];
  const over: Prim[] = [];
  const n = land.pts.length;
  land.pts.forEach((a, i) => {
    if (!land.roads.includes(i)) return;
    const b = land.pts[(i + 1) % n];
    const out = rotate(inwardOf(land.pts, i), 180);
    under.push(poly([a, b, along(b, out, ROAD), along(a, out, ROAD)], { fill: "~#8d9599" }));
    under.push(line(along(a, out, ROAD / 2), along(b, out, ROAD / 2), "@paper", 1.6, [12, 9]));
    if (o.roomLabels) over.push(label(along(mid(a, b), out, ROAD * 0.72), o.tr("Road"), { size: 11, color: "@soft", rot: upright(angleOf(sub(b, a))), halo: true }));
  });
  under.push(poly(land.pts, { fill: "~#dcd5b9" }));
  if (land.setbacks.some((s) => s > 0)) {
    for (const pts of outlinesOf(buildableOf(land))) over.unshift({ k: "poly", pts, closed: true, stroke: SETBACK, lw: 1.1, dash: [7, 5] });
  }
  over.push({ k: "poly", pts: land.pts, closed: true, stroke: "@ink", lw: 1.9, dash: [16, 4, 3, 4] });
  if (land.showSizes) {
    land.pts.forEach((a, i) => {
      const b = land.pts[(i + 1) % n];
      const inside = inwardOf(land.pts, i);
      const width = dist(a, b);
      const size = formatLength(width, unitOf, false);
      over.push(besideLine(a, b, rotate(inside, 180), size, { size: 11, bold: true, fit: { width: width * 0.9, px: size.length * 6.4 } }, mid(a, b), 1.7));
      const gap = land.setbacks[i] ?? 0;
      if (gap <= 0) return;
      const text = `${o.tr("Setback")} ${formatLength(gap, unitOf, false)}`;
      // Near a corner, clear of the dimensions around the building
      const at = along(along(a, unit(sub(b, a)), width * 0.14), inside, gap);
      over.push(besideLine(a, b, rotate(inside, 180), text, { size: 9.5, color: SETBACK, fit: { width: Math.min(width * 0.26, gap * 5), px: text.length * 5.2 } }, at));
    });
  }
  return { under, over };
}

const zoneCache = new WeakMap<Zone, { key: string; prims: Prim[] }>();
function zonePrims(zone: Zone, o: PlanOptions): Prim[] {
  const key = `${o.layout}|${o.hatches}|${o.roomColors}`;
  const old = zoneCache.get(zone);
  if (old?.key === key) return old.prims;
  const prims: Prim[] = [
    poly(zone.pts, { fill: o.roomColors ? `${o.layout ? "^" : "~"}${zoneColor(zone)}` : "@paper" }),
    ...(o.hatches && !o.layout ? pattern(zone.pts, [], textureOf(zone.finish)) : []),
    // The edge of a roof overhead is dashed
    { k: "poly", pts: zone.pts, closed: true, stroke: "@ink", lw: zone.roofed ? 1.3 : 0.8, dash: zone.roofed ? [8, 4] : undefined },
  ];
  zoneCache.set(zone, { key, prims });
  return prims;
}

export const zoneTitle = (zone: Zone, tr: PlanOptions["tr"]) => zone.name || tr(zoneType(zone.category).name);

function zoneLabel(zone: Zone, parts: ZoneParts, unitOf: Unit, tr: PlanOptions["tr"]): Prim[] {
  const part = parts.get(zone.id);
  const spot = part && largestOf(part.region);
  if (!part || !spot) return [];
  const at = labelPoint(spot.outer, spot.holes);
  const b = boxOf(spot.outer);
  const title = zoneTitle(zone, tr);
  const area = formatArea(part.area, unitOf);
  const tall = b.y1 - b.y0 > (b.x1 - b.x0) * 1.6;
  const fit = { width: (tall ? b.y1 - b.y0 : b.x1 - b.x0) * 0.9, px: Math.max(title.length * 6.8, area.length * 6) };
  const rot = tall ? -90 : 0;
  return [
    label(at, title, { size: 11.5, bold: true, dy: -0.55, halo: true, fit, rot }),
    label(at, area, { size: 10.5, color: "@soft", dy: 0.65, halo: true, fit, rot }),
  ];
}

export const linePrims = (l: Line): Prim[] => [
  { k: "poly", pts: l.pts, closed: l.closed, stroke: l.color ?? "@ink", lw: l.weight, dash: DASHES[l.dash] },
];

/** How far most walls lean from the page: between -45 and 45 degrees. */
function leanOf(walls: Wall[]): number {
  const found: { deg: number; length: number }[] = [];
  for (const w of walls) {
    if (w.bulge) continue;
    const raw = angleOf(sub(w.b, w.a));
    const deg = raw - Math.round(raw / 90) * 90;
    const same = found.find((f) => [0, 90].some((k) => Math.abs(Math.abs(f.deg - deg) - k) < 0.1));
    if (same) same.length += dist(w.a, w.b);
    else found.push({ deg, length: dist(w.a, w.b) });
  }
  return found.reduce((best, f) => (f.length > best.length + 1 ? f : best), { deg: 0, length: 0 }).deg;
}

/** Dimensions around the building, along its own walls when the building is turned. */
export function buildingDimensions(floor: Floor, unitOf: Unit): Prim[] {
  const walls = wallsOf(floor);
  if (!walls.length) return [];
  const lean = leanOf(walls);
  if (Math.abs(lean) < 0.05) return dimensionChains(floor, unitOf);
  const level = rotateElements(floor, walls.map((w) => w.id), -lean, { x: 0, y: 0 });
  return dimensionChains(level, unitOf).map((p): Prim => {
    if (p.k === "poly") return { ...p, pts: p.pts.map((q) => rotate(q, lean)) };
    const rot = (p.rot ?? 0) + lean;
    const turned = upright(rot);
    // Text that is flipped to stay readable keeps to its side of the line
    return { ...p, ...rotate(p, lean), rot: turned, dy: Math.abs(turned - rot) > 1 ? -(p.dy ?? 0) : p.dy };
  });
}

/** Wall positions, then the overall size, for a building in line with the page. */
function dimensionChains(floor: Floor, unitOf: Unit): Prim[] {
  const walls = wallsOf(floor);
  const b = buildingBox(floor);
  const straight = walls.filter((w) => !w.bulge);
  const chain = (axis: "x" | "y"): number[] => {
    const other = axis === "x" ? "y" : "x";
    const [lo, hi] = axis === "x" ? [b.x0, b.x1] : [b.y0, b.y1];
    const stops = straight
      .filter((w) => Math.abs(w.a[axis] - w.b[axis]) < 1 && Math.abs(w.a[other] - w.b[other]) > 600)
      .map((w) => bodyAt(w, 0).p[axis])
      .sort((m, n) => m - n)
      .filter((v) => v - lo > 400 && hi - v > 400);
    const out = [lo];
    for (const v of stops) if (v - out[out.length - 1] > 300) out.push(v);
    return [...out, hi];
  };
  const out: Prim[] = [];
  const row = (values: number[], make: (v: number, off: number) => Pt, off: number) => {
    for (let i = 1; i < values.length; i++) {
      const [m, n] = [values[i - 1], values[i]];
      out.push(...dimensionPrims(make(m, off * 0.35), make(n, off * 0.35), make(m, off), make(n, off), formatLength(n - m, unitOf, false), "@dim", 60, true));
    }
  };
  const top = (v: number, off: number): Pt => ({ x: v, y: b.y0 - off });
  const left = (v: number, off: number): Pt => ({ x: b.x0 - off, y: v });
  for (const [axis, make] of [["x", top], ["y", left]] as const) {
    const stops = chain(axis);
    const total = axis === "x" ? [b.x0, b.x1] : [b.y0, b.y1];
    if (stops.length > 2) row(stops, make, 650);
    row(total, make, stops.length > 2 ? 1250 : 650);
  }
  return out;
}

const boxOfPrims = (prims: Prim[]): Box =>
  prims.reduce((b, p) => joinBox(b, p.k === "poly" ? boxOf(p.pts) : boxOf([p])), EMPTY_BOX);

export const elementName = (el: El, tr: PlanOptions["tr"]): string =>
  el.name || (el.type === "item" ? tr(catalogItem(el.catalogId)?.name ?? "Custom object") : "");

/** The whole floor as drawing groups, bottom to top. */
export function buildPlan(project: Project, floor: Floor, o: PlanOptions): PlanGroup[] {
  const { units } = project.settings;
  const layers = new Map(project.layers.map((l, i) => [l.id, { ...l, i }]));
  const shown = (el: El) => !el.hidden && (layers.get(el.layerId)?.visible ?? true);
  const groups: PlanGroup[] = [];
  const push = (id: string | null, layerId: string | null, prims: Prim[], box = boxOfPrims(prims)) => {
    if (prims.length) groups.push({ id, layerId, prims, box });
  };

  const view = withLayout(floor, o.layout);
  const land = o.land || o.landEverywhere ? landOf(project) : null;
  const here = landOn(floor);
  let landOver: Prim[] = [];
  if (land && shown(land)) {
    const { under, over } = landPrims(land, units, o);
    if (here && o.land) {
      push(land.id, land.layerId, under);
      landOver = over;
    } else if (!here && o.landEverywhere) {
      push(null, land.layerId, over.flatMap((p) => (p.k === "poly" ? [{ ...p, alpha: 0.4 }] : [])));
    }
  }
  const zones = o.land ? zonesOf(floor).filter(shown) : [];
  for (const zone of zones) push(zone.id, zone.layerId, zonePrims(zone, o));

  const faces = roomFaces(view);
  for (const rf of faces) push(null, null, roomFill(rf, o), boxOf(rf.face.poly));

  const walls = wallsOf(floor);
  const shownWalls = walls.filter(shown);
  const wallById = new Map(walls.map((w) => [w.id, w]));
  const openings = openingsOf(floor);
  const solid = o.layout ? [] : wallPieces(walls, openings).filter((p) => !p.opening && shown(p.wall));
  const outlines = o.layout ? [] : wallOutline(solid);
  const thinById = new Map(o.layout ? wallsOf(view).map((w) => [w.id, w]) : []);

  const labels: PlanGroup[] = [];
  const late = (id: string, layerId: string, prims: Prim[]) => labels.push({ id, layerId, prims, box: growBox(boxOfPrims(prims), 600) });

  for (const layer of project.layers) {
    if (!layer.visible) continue;
    const els = floor.elements.filter((e) => e.layerId === layer.id && !e.hidden);

    for (const el of els) {
      if (el.type === "item") {
        const always = layer.id === "structural";
        if (!o.furniture && !always) continue;
        push(el.id, layer.id, o.layout && !always ? fadedPrims(el) : itemPrims(el), boxOf(itemCorners(el)));
        if (o.objectLabels) late(el.id, layer.id, [label(el, elementName(el, o.tr), { size: 9.5, color: "@soft", halo: true })]);
      }
    }

    if (o.layout) {
      push(null, layer.id, shownWalls.filter((w) => w.layerId === layer.id).flatMap((w) => wallLine(w, thinById.get(w.id)!, openings)));
    }
    const own = solid.filter((p) => p.wall.layerId === layer.id);
    if (own.length) {
      push(null, layer.id, [
        ...own.map((p) => poly(p.poly, { fill: "@wall", stroke: "@wall", lw: 1, alpha: Math.max(0.25, p.wall.finish.opacity) })),
        ...outlines.filter((l) => l.wall.layerId === layer.id).map((l) => line(l.a, l.b, "@ink", l.wall.kind === "exterior" ? 1.7 : 1.3)),
      ]);
    }

    for (const el of els) {
      if (el.type === "opening") {
        const wall = wallById.get(el.wallId);
        if (!wall || wall.hidden) continue;
        const drawn = o.layout ? sketchWall(wall) : wall;
        const prims = o.layout ? thinOpening(drawn, el) : openingPrims(wall, el);
        push(el.id, layer.id, prims, joinBox(boxOfPrims(prims), boxOf(openingCorners(drawn, el))));
      } else if (el.type === "line" && o.annotations) push(el.id, layer.id, linePrims(el));
      else if (el.type === "note" && o.annotations) push(el.id, layer.id, notePrims(el), boxOf(noteCorners(el)));
      else if (el.type === "dim" && o.dimensions) late(el.id, layer.id, dimPrims(el, units));
    }
  }

  if (landOver.length) push(land!.id, land!.layerId, landOver, growBox(boxOfPrims(landOver), 600));
  if (o.roomLabels) {
    const parts = zones.length ? zoneParts(view) : new Map();
    for (const zone of zones) if (zone.showLabel) push(null, zone.layerId, zoneLabel(zone, parts, units, o.tr));
    for (const rf of faces) {
      if (rf.room.showLabel) push(null, null, roomLabel(rf, units, o.tr), growBox(boxOf([rf.face.label]), 800));
    }
  }
  groups.push(...labels);

  if (o.wallLabels) {
    for (const wall of o.layout ? shownWalls.map((w) => thinById.get(w.id)!) : shownWalls) {
      const axis = axisOf(wall);
      const { p, d } = bodyAt(wall, axis.length / 2);
      const at = along(p, perp(d), wall.thickness / 2 + 40);
      push(null, wall.layerId, [label(at, formatLength(axis.length, units, false), { size: 9.5, color: "@soft", rot: upright(angleOf(d)), dy: 0.6, halo: true })]);
    }
  }
  if (o.dimensions) push(null, null, buildingDimensions(view, units));
  return groups;
}

export const planBox = (groups: PlanGroup[]): Box => groups.reduce((b, g) => joinBox(b, g.box), EMPTY_BOX);
