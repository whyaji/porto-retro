import { arcPts, rotate, type Pt } from "../geometry/vec";
import type { ParamValue } from "../model/schema";

/**
 * Building blocks for catalog objects.
 *
 * An object describes itself twice from the same parameters: a plan symbol and
 * a list of solids. Both use a local frame with the origin at the centre of the
 * footprint, x to the right, and the front of the object towards +y in plan,
 * which is +z in 3D. The back of the object faces a wall.
 */

/** Material slot. "main" and "accent" come from the item, the rest are fixed. */
export type Slot =
  | "main" | "accent" | "metal" | "dark" | "white" | "glass" | "mirror" | "water"
  | "leaf" | "trunk" | "soil" | "screen" | "glow" | "wood" | "paper";

export interface PlanShape {
  pts: Pt[];
  closed: boolean;
  fill?: Slot | "none";
  lw?: number;
  dash?: boolean;
}

export interface Part {
  g: "box" | "cyl" | "ball";
  m: Slot;
  /** Centre in x and z, underside in y. */
  x: number;
  z: number;
  y: number;
  w: number;
  d: number;
  h: number;
  /** Corner radius of a box, or the top radius ratio of a cylinder. */
  r?: number;
  /** Rotation in degrees: around y, then tilt around x and z. */
  ry?: number;
  rx?: number;
  rz?: number;
}

export interface Ctx {
  w: number;
  d: number;
  h: number;
  style: string;
  num(key: string, fallback: number): number;
  str(key: string, fallback: string): string;
  flag(key: string, fallback: boolean): boolean;
}

export type ParamDef = { key: string; label: string } & (
  | { type: "number"; min: number; max: number; step?: number }
  | { type: "select"; options: [string, string][] }
  | { type: "flag" }
);

export interface ShapeDef {
  plan(c: Ctx): PlanShape[];
  solid(c: Ctx): Part[];
  params?: ParamDef[];
  /** Point light position as a share of the height. */
  light?: number;
}

export function makeCtx(
  w: number, d: number, h: number, style: string, params: Record<string, ParamValue>,
): Ctx {
  const read = <T extends ParamValue>(key: string, fallback: T): T =>
    typeof params[key] === typeof fallback ? (params[key] as T) : fallback;
  return { w, d, h, style, num: read, str: read, flag: read };
}

/* ---------- Plan ---------- */

export const THIN = 0.55;

export const rect = (
  x0: number, y0: number, x1: number, y1: number, o: Partial<PlanShape> = {},
): PlanShape => ({
  closed: true,
  pts: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }],
  ...o,
});

export function round(
  x0: number, y0: number, x1: number, y1: number, radius: number, o: Partial<PlanShape> = {},
): PlanShape {
  const r = Math.max(1, Math.min(radius, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2));
  return {
    closed: true,
    pts: [
      ...arcPts({ x: x0 + r, y: y0 + r }, r, 180, 270, 18),
      ...arcPts({ x: x1 - r, y: y0 + r }, r, 270, 360, 18),
      ...arcPts({ x: x1 - r, y: y1 - r }, r, 0, 90, 18),
      ...arcPts({ x: x0 + r, y: y1 - r }, r, 90, 180, 18),
    ],
    ...o,
  };
}

export const oval = (
  x: number, y: number, rx: number, ry: number, o: Partial<PlanShape> = {},
): PlanShape => ({
  closed: true,
  pts: Array.from({ length: 32 }, (_, i) => {
    const a = (i / 32) * Math.PI * 2;
    return { x: x + rx * Math.cos(a), y: y + ry * Math.sin(a) };
  }),
  ...o,
});

export const path = (coords: number[], o: Partial<PlanShape> = {}): PlanShape => ({
  closed: false,
  lw: THIN,
  pts: Array.from({ length: coords.length / 2 }, (_, i) => ({ x: coords[i * 2], y: coords[i * 2 + 1] })),
  ...o,
});

export const spin = (shapes: PlanShape[], deg: number, dx: number, dy: number): PlanShape[] =>
  shapes.map((s) => ({
    ...s,
    pts: s.pts.map((p) => {
      const q = rotate(p, deg);
      return { x: q.x + dx, y: q.y + dy };
    }),
  }));

/** Leafy outline, deterministic so a symbol never changes between frames. */
export const foliage = (r: number, lobes: number, depth: number, o: Partial<PlanShape> = {}): PlanShape => ({
  closed: true,
  pts: Array.from({ length: lobes * 6 }, (_, i) => {
    const a = (i / (lobes * 6)) * Math.PI * 2;
    const k = 1 - depth * (0.5 + 0.5 * Math.cos(a * lobes + Math.sin(a * 3) * 0.6));
    return { x: Math.cos(a) * r * k, y: Math.sin(a) * r * k };
  }),
  ...o,
});

/* ---------- Solids ---------- */

/** Box by centre in plan and underside height. */
export const box = (
  m: Slot, x: number, z: number, y: number, w: number, d: number, h: number, r?: number,
  o: Partial<Part> = {},
): Part => ({ g: "box", m, x, z, y, w, d, h, r, ...o });

export const cyl = (
  m: Slot, x: number, z: number, y: number, dia: number, h: number, topRatio = 1,
  o: Partial<Part> = {},
): Part => ({ g: "cyl", m, x, z, y, w: dia, d: dia, h, r: topRatio, ...o });

export const ball = (
  m: Slot, x: number, z: number, y: number, w: number, h = w, d = w,
): Part => ({ g: "ball", m, x, z, y, w, d, h });

export const move = (parts: Part[], dx: number, dz: number, dy = 0): Part[] =>
  parts.map((p) => ({ ...p, x: p.x + dx, z: p.z + dz, y: p.y + dy }));

/** Turns parts about the vertical axis, then moves them. */
export const turn = (parts: Part[], deg: number, dx: number, dz: number): Part[] =>
  parts.map((p) => {
    const q = rotate({ x: p.x, y: p.z }, deg);
    return { ...p, x: q.x + dx, z: q.y + dz, ry: (p.ry ?? 0) + deg };
  });

/** Four legs in the furniture style of the object. */
export function legs(c: Ctx, w: number, d: number, h: number, inset = 40, m: Slot = "wood"): Part[] {
  const x = w / 2 - inset;
  const z = d / 2 - inset;
  const spots = [[-x, -z], [x, -z], [x, z], [-x, z]];
  switch (c.style) {
    case "scandinavian":
      return spots.map(([px, pz]) => cyl(m, px, pz, 0, 28, h, 1.6, { rx: Math.sign(pz) * -5, rz: Math.sign(px) * 5 }));
    case "classic":
      return spots.flatMap(([px, pz]) => [
        cyl(m, px, pz, 0, 38, h * 0.45, 1.4),
        ball(m, px, pz, h * 0.42, 62, Math.min(60, h * 0.25)),
        cyl(m, px, pz, h * 0.5, 50, h * 0.5, 1.15),
      ]);
    case "industrial":
      return [
        ...spots.map(([px, pz]) => box("dark", px, pz, 0, 38, 38, h)),
        ...(h > 250
          ? [-x, x].map((px) => box("dark", px, 0, h * 0.18, 30, Math.max(10, z * 2), 30))
          : []),
      ];
    default:
      return spots.map(([px, pz]) => cyl("metal", px, pz, 0, 26, h));
  }
}
