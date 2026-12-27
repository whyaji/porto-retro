import { roomCategory } from "../catalog/materials";
import { boxesMeet, boxOf, clamp, growBox, isEmptyBox, type Box, type Pt } from "../geometry/vec";
import { floorStats, landOn, roomFaces, siteStats, withLayout } from "../model/derive";
import type { Floor, Project } from "../model/schema";
import { formatArea } from "../model/units";
import { blockColor, buildPlan, planBox, roomTitle, zoneColor, zoneTitle, type PlanOptions } from "../drawing/plan";
import { compassPrims } from "../drawing/compass";
import { label, line, paletteFor, poly, type Palette, type Prim } from "../drawing/prims";

/** A printable page. Everything on it is in paper millimetres. */
export interface Sheet {
  w: number;
  h: number;
  name: string;
  palette: Palette;
  groups: { clip?: { x: number; y: number; w: number; h: number }; prims: Prim[] }[];
  scale: number;
}

export type PaperId = "A4" | "A3" | "A2" | "custom";
export const PAPERS: Record<Exclude<PaperId, "custom">, [number, number]> = {
  A4: [210, 297], A3: [297, 420], A2: [420, 594],
};
export const SCALES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 1000];

export interface SheetOptions {
  paper: PaperId;
  customW: number;
  customH: number;
  landscape: boolean;
  /** Denominator, or null for the largest standard scale that fits. */
  scale: number | null;
  titleBlock: boolean;
  schedule: boolean;
  mono: boolean;
  plan: PlanOptions;
  locale: string;
}

/** Pen weight 1 is 0.14 mm. Screen text of 11 px becomes 2.6 mm. */
const PEN = 0.14;
const TEXT = 0.235;

export function paperSize(o: Pick<SheetOptions, "paper" | "customW" | "customH" | "landscape">): [number, number] {
  const [a, b] = o.paper === "custom" ? [o.customW, o.customH] : PAPERS[o.paper];
  const [short, long] = [Math.min(a, b), Math.max(a, b)];
  return o.landscape ? [long, short] : [short, long];
}

function toPaper(prims: Prim[], scale: number, dx: number, dy: number): Prim[] {
  const at = (p: Pt): Pt => ({ x: p.x / scale + dx, y: p.y / scale + dy });
  return prims.map((p) =>
    p.k === "poly"
      ? { ...p, pts: p.pts.map(at), holes: p.holes?.map((h) => h.map(at)), lw: (p.lw ?? 1) * PEN, dash: p.dash?.map((d) => d * PEN) }
      : { ...p, ...at(p), unit: "mm" as const, size: p.unit === "mm" ? p.size / scale : p.size * TEXT * (p.fit ? Math.min(1, p.fit.width / scale / (p.fit.px * TEXT)) : 1) },
  );
}

/** The first floor keeps the number that was typed in; the floors above count on from it. */
export function sheetNumber(first: string, index: number): string {
  if (index <= 0 || !first.trim()) return first;
  const digits = /\d+$/.exec(first)?.[0];
  return digits ? first.slice(0, -digits.length) + String(Number(digits) + index).padStart(digits.length, "0") : `${first}-${index + 1}`;
}

/** How many parts of the drawing lie in a box. */
const partsIn = (prims: Prim[], box: Box) =>
  prims.filter((p) => boxesMeet(box, p.k === "poly" ? boxOf(p.pts) : growBox(boxOf([p]), p.size * Math.max(0.6, p.rot ? 0.6 : p.text.length * 0.25)))).length;

/** Shrinks text that is wider than its cell. */
const fitted = (text: string, size: number, width: number) =>
  Math.min(size, width / Math.max(1, text.length * 0.54));

export function composeSheet(project: Project, floor: Floor, o: SheetOptions): Sheet {
  const [w, h] = paperSize(o);
  const palette = paletteFor("#ffffff", o.mono);
  const { tr } = o.plan;
  const margin = 10;
  const strip = o.titleBlock ? 24 : 0;
  const side = o.schedule ? Math.min(62, w * 0.28) : 0;
  const area = { x: margin, y: margin, w: w - margin * 2 - side, h: h - margin * 2 - strip };

  const plan = buildPlan(project, floor, o.plan);
  const box = planBox(plan);
  const empty = isEmptyBox(box);
  const bw = empty ? 1 : box.x1 - box.x0;
  const bh = empty ? 1 : box.y1 - box.y0;
  const inset = 8;
  const fits = (s: number) => bw / s <= area.w - inset * 2 && bh / s <= area.h - inset * 2;
  const scale = o.scale ?? SCALES.find(fits) ?? Math.ceil(Math.max(bw / (area.w - inset * 2), bh / (area.h - inset * 2)) / 100) * 100;

  let dx = area.x + area.w / 2 - (empty ? 0 : (box.x0 + box.x1) / 2) / scale;
  const dy = area.y + area.h / 2 - (empty ? 0 : (box.y0 + box.y1) / 2) / scale;
  const draw = () => {
    const view: Box = { x0: (area.x - dx) * scale, x1: (area.x + area.w - dx) * scale, y0: (area.y - dy) * scale, y1: (area.y + area.h - dy) * scale };
    return plan.filter((g) => boxesMeet(g.box, view)).flatMap((g) => toPaper(g.prims, scale, dx, dy));
  };
  let drawing = draw();

  // The compass takes the corner with the least drawing in it
  const { north, canvas: { compass } } = project.settings;
  const r = clamp(Math.min(w, h) * 0.045, 6, 16);
  const [x0, x1, y0, y1] = [area.x + r + 4, area.x + area.w - r - 4, area.y + r + 4, area.y + area.h - r - 4];
  const corners: Pt[] = [{ x: x1, y: y0 }, { x: x0, y: y0 }, { x: x1, y: y1 }];
  const freest = () => corners.map((c) => ({ c, parts: partsIn(drawing, growBox(boxOf([c]), r)) })).reduce((a, b) => (b.parts < a.parts ? b : a));
  let spot = freest();
  const [need, spare] = [r * 2 + 8, area.w - bw / scale];
  if (compass !== "off" && spot.parts && spare > need + 4) {
    // Moving the plan aside makes room for it
    dx -= need - spare / 2;
    drawing = draw();
    spot = freest();
  }

  const frame: Prim[] = compassPrims(spot.c, r, north, compass, tr);
  const text = (x: number, y: number, value: string, size: number, more: Partial<Extract<Prim, { k: "text" }>> = {}) =>
    frame.push(label({ x, y }, value, { size, unit: "mm", align: "left", ...more }));
  const rule = (x0: number, y0: number, x1: number, y1: number, lw = 0.18) =>
    frame.push(line({ x: x0, y: y0 }, { x: x1, y: y1 }, "@ink", lw));

  if (o.titleBlock || o.schedule) {
    frame.push(poly([{ x: margin, y: margin }, { x: w - margin, y: margin }, { x: w - margin, y: h - margin }, { x: margin, y: h - margin }], { stroke: "@ink", lw: 0.5 }));
  }

  if (o.schedule) {
    const x = w - margin - side;
    rule(x, margin, x, h - margin - strip, 0.35);
    let y = margin + 7;
    const { units } = project.settings;
    const measured = withLayout(floor, o.plan.layout);
    const stats = floorStats(measured);
    const title = (name: string) => {
      if (y > h - margin - strip - 16) return;
      text(x + 4, y, name, fitted(name, 3.6, side - 8), { bold: true });
      y += 7;
    };
    const row = (name: string, value: string, more: { bold?: boolean; share?: number; color?: string } = {}) => {
      if (y > h - margin - strip - 6) return;
      const { bold, share, color } = more;
      const swatch = color && o.plan.roomColors && !o.mono ? 4 : 0;
      if (swatch) frame.push(poly([{ x: x + 4, y: y - 1.3 }, { x: x + 6.6, y: y - 1.3 }, { x: x + 6.6, y: y + 1.3 }, { x: x + 4, y: y + 1.3 }], { fill: `${o.plan.layout ? "^" : "~"}${color}`, stroke: "@soft", lw: 0.1 }));
      const right = w - margin - 4;
      text(x + 4 + swatch, y, name, fitted(name, 2.7, side - (share === undefined ? 28 : 38) - swatch), { bold });
      text(right - (share === undefined ? 0 : 10), y, value, 2.7, { align: "right", bold });
      if (share !== undefined) text(right, y, `${Math.round(share)}%`, 2.7, { align: "right", color: "@soft" });
      rule(x + 4, y + 2.6, right, y + 2.6, 0.1);
      y += 5.6;
    };
    title(tr("Room schedule"));
    for (const rf of roomFaces(measured)) {
      row(roomTitle(rf, tr), formatArea(rf.face.area, units), { share: (rf.face.area / stats.gross) * 100, color: o.plan.layout ? blockColor(rf.room) : rf.room.color ?? roomCategory(rf.room.category).color });
    }
    row(tr("Net floor area"), formatArea(stats.net, units), { bold: true });
    row(tr("Gross floor area"), formatArea(stats.gross, units), { bold: true });

    const site = o.plan.land && landOn(floor)
      ? siteStats({ ...project, settings: { ...project.settings, canvas: { ...project.settings.canvas, layout: o.plan.layout } } })
      : null;
    if (site) {
      y += 6;
      title(tr("Land use"));
      for (const s of site.shares) {
        const name = s.zone ? zoneTitle(s.zone, tr) : tr(s.kind === "building" ? "Building" : "Not assigned");
        row(name, formatArea(s.area, units), { share: (s.area / site.area) * 100, color: s.zone ? zoneColor(s.zone) : undefined });
      }
      row(tr("Land area"), formatArea(site.area, units), { bold: true });
      row(tr("Building coverage"), `${site.coverage.toFixed(1)}%`);
      row(tr("Floor area ratio"), site.ratio.toFixed(2));
      row(tr("Green area"), `${site.greenShare.toFixed(1)}%`);
    }
  }

  if (o.titleBlock) {
    const top = h - margin - strip;
    rule(margin, top, w - margin, top, 0.5);
    const { info } = project;
    const date = new Intl.DateTimeFormat(o.locale === "id" ? "id-ID" : "en-GB", { dateStyle: "medium" }).format(project.updatedAt);
    const cells: [number, [string, string][]][] = [
      [0.32, [[tr("Project"), project.name], [tr("Address"), info.address]]],
      [0.24, [[tr("Drawing"), `${tr("Floor plan")}: ${floor.name}`], [tr("Client"), info.client]]],
      [0.16, [[tr("Drawn by"), info.author], [tr("Date"), date]]],
      [0.14, [[tr("Scale"), `1:${scale}`], [tr("Units"), project.settings.units]]],
      [0.14, [[tr("Sheet"), sheetNumber(info.sheet, project.floors.findIndex((f) => f.id === floor.id))], [tr("Revision"), info.revision]]],
    ];
    let x = margin;
    for (const [share, rows] of cells) {
      const cw = (w - margin * 2) * share;
      if (x > margin) rule(x, top, x, h - margin);
      rule(x, top + strip / 2, x + cw, top + strip / 2, 0.12);
      rows.forEach(([name, value], i) => {
        const y = top + (strip / 2) * i;
        text(x + 2.5, y + 3.4, name, 2, { color: "@soft" });
        text(x + 2.5, y + 8.4, value || "-", fitted(value || "-", i || share < 0.2 ? 3.1 : 4, cw - 5), { bold: i === 0 });
      });
      x += cw;
    }

    // Scale bar
    const unitMm = [500, 1000, 2000, 5000, 10000].find((u) => u / scale >= 9) ?? 10000;
    const seg = unitMm / scale;
    const by = top - 7;
    for (let i = 0; i < 4; i++) {
      frame.push(poly([{ x: margin + 6 + seg * i, y: by }, { x: margin + 6 + seg * (i + 1), y: by }, { x: margin + 6 + seg * (i + 1), y: by + 1.6 }, { x: margin + 6 + seg * i, y: by + 1.6 }], { fill: i % 2 ? "#ffffff" : "@ink", stroke: "@ink", lw: 0.12 }));
    }
    for (const i of [0, 2, 4]) text(margin + 6 + seg * i, by - 2, `${(unitMm * i) / 1000}${i === 4 ? " m" : ""}`, 2.1, { align: "center" });
  }

  return { w, h, name: floor.name, palette, scale, groups: [{ clip: area, prims: drawing }, { prims: frame }] };
}
