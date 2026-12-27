import type { Pt } from "../geometry/vec";

/**
 * Drawing primitives. The plan is described once as a list of these, and the
 * screen, SVG, PDF, image, and DXF outputs each draw the same list.
 *
 * Colors are "#rrggbb", "~#rrggbb" for a light tint over the paper, "^#rrggbb"
 * for a strong one, or a role
 * such as "@ink" that depends on the drawing's palette.
 */
export interface PolyPrim {
  k: "poly";
  pts: Pt[];
  closed: boolean;
  holes?: Pt[][];
  fill?: string;
  stroke?: string;
  /** Pen weight: screen pixels, or 0.14 mm steps on paper. */
  lw?: number;
  dash?: number[];
  alpha?: number;
  /** Lets lines that meet at a corner close it. */
  square?: boolean;
}

export interface TextPrim {
  k: "text";
  x: number;
  y: number;
  text: string;
  size: number;
  /** "px" stays readable at any zoom, "mm" is part of the drawing. */
  unit: "px" | "mm";
  color: string;
  align: "left" | "center" | "right";
  rot?: number;
  bold?: boolean;
  /** Offset in text heights, used to stack lines. */
  dy?: number;
  /** Paper-colored outline that keeps text readable over linework. */
  halo?: boolean;
  /** Shrinks the text when `px` pixels of label exceed `width` plan millimetres. */
  fit?: { width: number; px: number };
}

export type Prim = PolyPrim | TextPrim;

export interface Palette {
  paper: string;
  ink: string;
  soft: string;
  faint: string;
  dim: string;
  accent: string;
  /** Drops all tints for black and white prints. */
  mono: boolean;
}

export function mix(a: string, b: string, t: number): string {
  const p = parseInt(a.slice(1), 16);
  const q = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((p >> s) & 255) * (1 - t) + ((q >> s) & 255) * t);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

export const luminance = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

export function resolveColor(ref: string, p: Palette): string {
  if (ref[0] === "~") return p.mono ? p.paper : mix(p.paper, ref.slice(1), luminance(p.paper) < 0.4 ? 0.3 : 0.42);
  if (ref[0] === "^") return p.mono ? p.paper : mix(p.paper, ref.slice(1), luminance(p.paper) < 0.4 ? 0.42 : 0.7);
  if (ref[0] !== "@") return p.mono && ref !== "#ffffff" ? p.ink : ref;
  switch (ref) {
    case "@paper": return p.paper;
    case "@soft": return p.soft;
    case "@faint": return p.faint;
    case "@dim": return p.mono ? p.ink : p.dim;
    case "@accent": return p.accent;
    case "@setback": return p.mono ? p.ink : luminance(p.paper) < 0.4 ? "#6fe0d8" : "#0a6b67";
    case "@wall": return p.mono ? p.ink : mix(p.ink, p.paper, 0.14);
    default: return p.ink;
  }
}

/** Palette for a paper color: dark paper gets light ink. */
export function paletteFor(paper: string, mono = false): Palette {
  const dark = luminance(paper) < 0.4;
  return {
    paper,
    ink: dark ? "#e6ecea" : "#15211d",
    soft: dark ? "#9fb0ab" : "#5a6964",
    faint: dark ? "#4b5a55" : "#b7c1bd",
    dim: dark ? "#ff9a8a" : "#b23a2c",
    accent: dark ? "#ff8a3d" : "#e4570b",
    mono,
  };
}

export const line = (a: Pt, b: Pt, stroke = "@ink", lw = 0.6, dash?: number[]): PolyPrim => ({
  k: "poly", pts: [a, b], closed: false, stroke, lw, dash,
});
export const poly = (pts: Pt[], o: Partial<PolyPrim>): PolyPrim => ({ k: "poly", pts, closed: true, ...o });
export const label = (p: Pt, text: string, o: Partial<TextPrim> = {}): TextPrim => ({
  k: "text", x: p.x, y: p.y, text, size: 11, unit: "px", color: "@ink", align: "center", ...o,
});
