import { makeAxis } from "../geometry/walls";
import {
  along, angleOf, boxOf, cross, dist, dot, len, lineCross, mid, perp, rotate, sub, unit, type Pt,
} from "../geometry/vec";
import { compassPrims } from "../drawing/compass";
import { buildPlan, planBox, type PlanOptions } from "../drawing/plan";
import { wallsOf } from "../model/derive";
import { makeLine, makeNote, makeWall } from "../model/factory";
import type { El, Floor, Project, Wall } from "../model/schema";

/* ---------- Export: ASCII DXF R12, the version every CAD program reads ---------- */

const CAD_LAYERS: Record<string, [name: string, color: number]> = {
  "exterior-walls": ["A-WALL-EXTR", 7], "interior-walls": ["A-WALL-INTR", 8], doors: ["A-DOOR", 30],
  windows: ["A-GLAZ", 4], furniture: ["A-FURN", 9], electrical: ["E-FIXT", 40], plumbing: ["P-FIXT", 5],
  structural: ["S-COLS", 1], site: ["C-SITE", 92], dimensions: ["A-ANNO-DIMS", 1], annotations: ["A-ANNO-NOTE", 6],
};
const cadName = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "0";
const cadText = (s: string) => s.replace(/[^\x20-\x7e]/g, (c) => `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`);
const f = (v: number) => v.toFixed(3);

export function floorToDxf(project: Project, floor: Floor, plan: PlanOptions): string {
  const groups = buildPlan(project, floor, { ...plan, hatches: false });
  const { north, canvas: { compass } } = project.settings;
  const around = planBox(groups);
  if (compass !== "off" && Number.isFinite(around.x0)) {
    // Beside the plan, 12 mm large on a 1:100 sheet
    const r = 1200;
    const prims = compassPrims({ x: around.x1 + r * 1.3, y: around.y0 + r }, r, north, compass, plan.tr);
    groups.push({ id: null, layerId: "annotations", prims, box: { x0: around.x1, x1: around.x1 + r * 2.3, y0: around.y0, y1: around.y0 + r * 2 } });
  }
  const layers = new Map<string, number>([["0", 7], ["A-ANNO-ROOM", 3]]);
  const layerOf = (id: string | null) => {
    if (!id) return "A-ANNO-ROOM";
    const known = CAD_LAYERS[id];
    const [name, color] = known ?? [cadName(project.layers.find((l) => l.id === id)?.name ?? id), 7];
    layers.set(name, color);
    return name;
  };
  const body: string[] = [];
  const add = (...pairs: (string | number)[]) => body.push(...pairs.map(String));

  const polyline = (layer: string, pts: Pt[], closed: boolean) => {
    if (pts.length === 2) {
      add(0, "LINE", 8, layer, 10, f(pts[0].x), 20, f(-pts[0].y), 30, "0.0", 11, f(pts[1].x), 21, f(-pts[1].y), 31, "0.0");
      return;
    }
    add(0, "POLYLINE", 8, layer, 66, 1, 10, "0.0", 20, "0.0", 30, "0.0", 70, closed ? 1 : 0);
    for (const p of pts) add(0, "VERTEX", 8, layer, 10, f(p.x), 20, f(-p.y), 30, "0.0");
    add(0, "SEQEND", 8, layer);
  };

  for (const g of groups) {
    const layer = layerOf(g.layerId);
    for (const p of g.prims) {
      if (p.k === "poly") {
        if (!p.stroke || p.stroke === "@wall") continue;
        polyline(layer, p.pts, p.closed);
        p.holes?.forEach((h) => polyline(layer, h, true));
        continue;
      }
      // Drawn for a 1:100 sheet: 11 px becomes 2.6 mm on paper
      const height = p.unit === "mm" ? p.size * 0.72 : p.size * 0.235 * 72;
      const at = rotate({ x: 0, y: ((p.dy ?? 0) * height) / 0.72 }, p.rot ?? 0);
      const [x, y] = [f(p.x + at.x), f(-(p.y + at.y))];
      add(0, "TEXT", 8, layer, 10, x, 20, y, 30, "0.0", 40, f(height), 1, cadText(p.text), 50, f(-(p.rot ?? 0)), 72, p.align === "center" ? 1 : p.align === "right" ? 2 : 0, 11, x, 21, y, 31, "0.0", 73, 2);
    }
  }

  // Wall centre lines carry the thickness in the layer name, so this app can
  // rebuild editable walls from its own files
  for (const w of wallsOf(floor)) {
    const layer = `A-WALL-CNTR-${w.kind === "exterior" ? "EXTR" : "INTR"}-${Math.round(w.thickness)}`;
    layers.set(layer, 2);
    if (!w.bulge) {
      polyline(layer, [w.a, w.b], false);
      continue;
    }
    const chord = dist(w.a, w.b);
    const h = Math.abs(w.bulge);
    const r = (chord * chord) / (8 * h) + h / 2;
    const c = along(mid(w.a, w.b), perp(unit(sub(w.b, w.a))), w.bulge - Math.sign(w.bulge) * r);
    const [from, to] = w.bulge > 0 ? [w.a, w.b] : [w.b, w.a];
    const deg = (p: Pt) => (((-angleOf(sub(p, c))) % 360) + 360) % 360;
    // DXF arcs run counter-clockwise with y up
    add(0, "ARC", 8, layer, 10, f(c.x), 20, f(-c.y), 30, "0.0", 40, f(r), 50, f(deg(from)), 51, f(deg(to)));
  }

  const b = boxOf(groups.flatMap((g) => [{ x: g.box.x0, y: g.box.y0 }, { x: g.box.x1, y: g.box.y1 }]));
  const finite = Number.isFinite(b.x0);
  const head = [
    0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 9, "$INSUNITS", 70, 4, 9, "$MEASUREMENT", 70, 1,
    9, "$EXTMIN", 10, f(finite ? b.x0 : 0), 20, f(finite ? -b.y1 : 0), 30, "0.0",
    9, "$EXTMAX", 10, f(finite ? b.x1 : 1000), 20, f(finite ? -b.y0 : 1000), 30, "0.0", 0, "ENDSEC",
    0, "SECTION", 2, "TABLES",
    0, "TABLE", 2, "LTYPE", 70, 1, 0, "LTYPE", 2, "CONTINUOUS", 70, 0, 3, "Solid line", 72, 65, 73, 0, 40, "0.0", 0, "ENDTAB",
    0, "TABLE", 2, "LAYER", 70, layers.size,
    ...[...layers].flatMap(([name, color]) => [0, "LAYER", 2, name, 70, 0, 62, color, 6, "CONTINUOUS"]),
    0, "ENDTAB", 0, "TABLE", 2, "STYLE", 70, 1, 0, "STYLE", 2, "STANDARD", 70, 0, 40, "0.0", 41, "1.0", 50, "0.0", 71, 0, 42, "2.5", 3, "txt", 4, "", 0, "ENDTAB",
    0, "ENDSEC", 0, "SECTION", 2, "ENTITIES",
  ];
  return [...head, ...body, 0, "ENDSEC", 0, "EOF", ""].join("\r\n");
}

/* ---------- Import ---------- */

type DxfShape =
  | { layer: string; k: "path"; pts: Pt[]; closed: boolean }
  | { layer: string; k: "arc"; a: Pt; b: Pt; bulge: number }
  | { layer: string; k: "text"; p: Pt; text: string; size: number };

export interface DxfFile {
  shapes: DxfShape[];
  layers: { name: string; count: number }[];
  /** Millimetres per drawing unit, from the file or guessed from its size. */
  unit: number;
  unitKnown: boolean;
}

export type LayerRole = "centre" | "pairs" | "lines" | "skip";

interface RawEntity {
  type: string;
  layer?: string;
  vertices?: { x: number; y: number; bulge?: number }[];
  shape?: boolean;
  center?: Pt;
  radius?: number;
  startAngle?: number;
  endAngle?: number;
  startPoint?: Pt;
  position?: Pt;
  text?: string;
  textHeight?: number;
  height?: number;
  name?: string;
  xScale?: number;
  yScale?: number;
  rotation?: number;
}

const DXF_UNITS: Record<number, number> = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000 };
const MAX_SHAPES = 40_000;

export async function readDxf(source: string): Promise<DxfFile> {
  const { default: DxfParser } = await import("dxf-parser");
  const dxf = new DxfParser().parseSync(source);
  if (!dxf) throw new Error("empty");
  const blocks = dxf.blocks as unknown as Record<string, { entities?: RawEntity[]; position?: Pt }> | undefined;
  const shapes: DxfShape[] = [];

  const visit = (list: RawEntity[], place: (p: Pt) => Pt, size: number, mirrored: boolean, outer: string | null, depth: number) => {
    for (const e of list) {
      if (shapes.length > MAX_SHAPES) return;
      // Entities on layer 0 of a block take the layer the block is placed on
      const layer = outer && (!e.layer || e.layer === "0") ? outer : e.layer ?? "0";
      const arc = (c: Pt, r: number, from: number, to: number) => {
        const span = to > from ? to - from : to - from + Math.PI * 2;
        const half = span > Math.PI ? 2 : 1;
        for (let i = 0; i < half; i++) {
          const [t0, t1] = [from + (span * i) / half, from + (span * (i + 1)) / half];
          const on = (t: number) => place({ x: c.x + r * Math.cos(t), y: c.y + r * Math.sin(t) });
          const sag = r * size * (1 - Math.cos((t1 - t0) / 2));
          shapes.push({ layer, k: "arc", a: on(t0), b: on(t1), bulge: mirrored ? -sag : sag });
        }
      };
      switch (e.type) {
        case "LINE":
        case "LWPOLYLINE":
        case "POLYLINE": {
          const v = e.vertices ?? [];
          if (v.length < 2) break;
          const closed = Boolean(e.shape) && v.length > 2;
          if (!v.some((p) => p.bulge)) {
            shapes.push({ layer, k: "path", pts: v.map(place), closed });
            break;
          }
          for (let i = 0; i < v.length - (closed ? 0 : 1); i++) {
            const [p, q] = [v[i], v[(i + 1) % v.length]];
            const sag = ((p.bulge ?? 0) * dist(p, q) * size) / 2;
            // A DXF bulge curves to the right of its direction, with y up
            if (sag) shapes.push({ layer, k: "arc", a: place(p), b: place(q), bulge: mirrored ? -sag : sag });
            else shapes.push({ layer, k: "path", pts: [place(p), place(q)], closed: false });
          }
          break;
        }
        case "ARC":
          if (e.center && e.radius) arc(e.center, e.radius, e.startAngle ?? 0, e.endAngle ?? Math.PI * 2);
          break;
        case "CIRCLE":
          if (e.center && e.radius) arc(e.center, e.radius, 0, Math.PI * 2 - 1e-6);
          break;
        case "TEXT":
        case "MTEXT": {
          const p = e.startPoint ?? e.position;
          const text = (e.text ?? "").replace(/\\P/g, "\n").replace(/\\U\+([0-9A-F]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\{?\\[^;{}]*;|\}/g, "").trim();
          if (p && text) shapes.push({ layer, k: "text", p: place(p), text: text.slice(0, 400), size: (e.textHeight ?? e.height ?? 200) * size });
          break;
        }
        case "INSERT": {
          const block = e.name ? blocks?.[e.name] : undefined;
          if (!block?.entities || !e.position || depth > 6) break;
          const [sx, sy, deg] = [e.xScale ?? 1, e.yScale ?? 1, e.rotation ?? 0];
          const origin = block.position ?? { x: 0, y: 0 };
          const at = e.position;
          visit(block.entities, (p) => {
            const q = rotate({ x: (p.x - origin.x) * sx, y: (p.y - origin.y) * sy }, deg);
            return place({ x: q.x + at.x, y: q.y + at.y });
          }, size * Math.abs(sx), mirrored !== sx * sy < 0, layer, depth + 1);
        }
      }
    }
  };
  visit(dxf.entities as unknown as RawEntity[], (p) => ({ x: p.x, y: -p.y }), 1, false, null, 0);
  if (!shapes.length) throw new Error("empty");

  const counts = new Map<string, number>();
  for (const s of shapes) counts.set(s.layer, (counts.get(s.layer) ?? 0) + 1);
  const known = DXF_UNITS[Number(dxf.header?.$INSUNITS)];
  const b = boxOf(shapes.flatMap((s) => (s.k === "path" ? s.pts : s.k === "arc" ? [s.a, s.b] : [])));
  const extent = Math.max(b.x1 - b.x0, b.y1 - b.y0);
  return {
    shapes,
    layers: [...counts].map(([name, count]) => ({ name, count })).sort((m, n) => m.name.localeCompare(n.name)),
    unit: known ?? (extent < 200 ? 1000 : extent < 4000 ? 10 : 1),
    unitKnown: known !== undefined,
  };
}

export function guessRole(name: string, all: string[]): LayerRole {
  const own = all.some((l) => /^A-WALL-CNTR-/.test(l));
  if (/CNTR|CENT(ER|RE)/i.test(name) && /WALL|DINDING/i.test(name)) return "centre";
  if (own) return "skip";
  return /WALL|DINDING|TEMBOK|MURO|MUR\b/i.test(name) ? "pairs" : "lines";
}

export function dxfToElements(file: DxfFile, roles: Record<string, LayerRole>, thickness: number, height: number): El[] {
  const k = file.unit;
  const scaled = (p: Pt): Pt => ({ x: p.x * k, y: p.y * k });
  const used = file.shapes.filter((s) => (roles[s.layer] ?? "skip") !== "skip");
  const b = boxOf(used.flatMap((s) => (s.k === "path" ? s.pts : s.k === "arc" ? [s.a, s.b] : [s.p])).map(scaled));
  if (!Number.isFinite(b.x0)) return [];
  // Bring drawings with far-away survey coordinates to the origin
  const off = { x: Math.round(b.x0 / 100) * 100, y: Math.round(b.y0 / 100) * 100 };
  const at = (p: Pt): Pt => sub(scaled(p), off);

  const out: El[] = [];
  const pairs: [Pt, Pt][] = [];
  for (const s of used) {
    const role = roles[s.layer];
    if (s.k === "text") {
      out.push({ ...makeNote(at(s.p), s.text), size: Math.max(20, (s.size * k) / 0.72) });
      continue;
    }
    if (role === "centre") {
      const own = s.layer.match(/CNTR-(EXTR|INTR)-(\d+)/);
      const kind: Wall["kind"] = own?.[1] === "INTR" ? "interior" : "exterior";
      const more = { thickness: own ? Number(own[2]) : thickness, height, kind };
      if (s.k === "arc") {
        if (dist(s.a, s.b) * k > 20) out.push(makeWall(at(s.a), at(s.b), { ...more, bulge: s.bulge * k }));
      } else segments(s.pts, s.closed).forEach(([a, c]) => {
        if (dist(a, c) * k > 20) out.push(makeWall(at(a), at(c), more));
      });
      continue;
    }
    if (role === "pairs" && s.k === "path") {
      segments(s.pts, s.closed).forEach(([a, c]) => pairs.push([at(a), at(c)]));
      continue;
    }
    if (s.k === "path") out.push(makeLine(s.pts.map(at), s.closed));
    else {
      const axis = makeAxis(at(s.a), at(s.b), s.bulge * k);
      out.push(makeLine(axis.stops(0, axis.length).map((d) => axis.at(d).p)));
    }
  }
  return [...wallsFromPairs(pairs, height), ...out];
}

const segments = (pts: Pt[], closed: boolean): [Pt, Pt][] =>
  pts.slice(closed ? 0 : 1).map((p, i) => (closed ? [p, pts[(i + 1) % pts.length]] : [pts[i], p]));

/** Joins wall parts on one line, closing the gaps left by doors and windows. */
function mergeInLine(parts: Wall[]): Wall[] {
  const walls = [...parts];
  for (let i = 0; i < walls.length; i++) {
    for (let j = i + 1; j < walls.length; j++) {
      const m = walls[i];
      const n = walls[j];
      const d = unit(sub(m.b, m.a));
      if (Math.abs(cross(d, unit(sub(n.b, n.a)))) > 0.01 || Math.abs(m.thickness - n.thickness) > 10) continue;
      if (Math.abs(cross(d, sub(n.a, m.a))) > 10) continue;
      const [s0, s1] = [dot(sub(n.a, m.a), d), dot(sub(n.b, m.a), d)].sort((x, y) => x - y);
      const l = dist(m.a, m.b);
      if (s0 > l + MAX_OPENING || s1 < -MAX_OPENING) continue;
      walls[i] = { ...m, a: along(m.a, d, Math.min(0, s0)), b: along(m.a, d, Math.max(l, s1)) };
      walls.splice(j, 1);
      // The longer wall may now reach parts that were too far before
      j = i;
    }
  }
  return walls;
}
const MAX_OPENING = 3200;

/** Turns pairs of parallel lines, 60 to 450 mm apart, into walls. */
function wallsFromPairs(segs: [Pt, Pt][], height: number): Wall[] {
  const lines = segs.filter(([a, b]) => dist(a, b) > 80);
  const parts: Wall[] = [];
  lines.forEach(([a, b], i) => {
    const d = unit(sub(b, a));
    const l = dist(a, b);
    for (let j = i + 1; j < lines.length; j++) {
      const [p, q] = lines[j];
      if (Math.abs(cross(d, unit(sub(q, p)))) > 0.01) continue;
      const gap = dot(sub(p, a), perp(d));
      if (Math.abs(gap) < 60 || Math.abs(gap) > 450) continue;
      const [m, n] = [dot(sub(p, a), d), dot(sub(q, a), d)].sort((x, y) => x - y);
      const from = Math.max(0, m);
      const to = Math.min(l, n);
      if (to - from < Math.max(80, 0.5 * Math.min(l, n - m)) || to - from < Math.abs(gap)) continue;
      const base = along(a, perp(d), gap / 2);
      parts.push(makeWall(along(base, d, from), along(base, d, to), { thickness: Math.round(Math.abs(gap)), height, kind: Math.abs(gap) >= 150 ? "exterior" : "interior" }));
    }
  });

  const walls = mergeInLine(parts);
  // Close the gaps that inner and outer faces leave at corners
  for (const w of walls) {
    for (const end of ["a", "b"] as const) {
      const d = unit(sub(w.b, w.a));
      let best: { p: Pt; d: number } | null = null;
      for (const o of walls) {
        if (o === w) continue;
        const e = unit(sub(o.b, o.a));
        const hit = lineCross(w[end], d, o.a, e);
        if (!hit) continue;
        const limit = w.thickness + o.thickness;
        const s = dot(sub(hit, o.a), e);
        const gap = dist(hit, w[end]);
        if (gap <= limit && s > -limit && s < len(sub(o.b, o.a)) + limit && (!best || gap < best.d)) best = { p: hit, d: gap };
      }
      if (best) w[end] = best.p;
    }
  }
  return walls.filter((w) => dist(w.a, w.b) > 50);
}

