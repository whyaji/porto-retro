import { along, rotate, type Pt } from "../geometry/vec";
import type { Settings } from "../model/schema";
import { label, line, poly, type Prim } from "./prims";

export type CompassStyle = Settings["canvas"]["compass"];

/** Clockwise from north. The letters go through the translator: U, T, S, B in Indonesian. */
const LETTERS = ["N", "E", "S", "W"];

/**
 * The compass, `r` from its centre to the outside of the letters. North is in
 * degrees clockwise from the top of the page. Letters always stay upright.
 */
export function compassPrims(c: Pt, r: number, north: number, style: CompassStyle, tr: (text: string) => string): Prim[] {
  if (style === "off") return [];
  const at = (deg: number, k: number) => along(c, rotate({ x: 0, y: -1 }, north + deg), r * k);
  const lw = r * 0.015;
  const ring = (k: number): Prim => poly(Array.from({ length: 48 }, (_, i) => at(i * 7.5, k)), { fill: "@paper", stroke: "@ink", lw });
  const letter = (i: number, k: number, size: number): Prim => {
    const p = at(i * 90, k);
    return label(p, tr(LETTERS[i]), { size: r * size, unit: "mm", bold: i === 0, halo: true });
  };

  if (style === "arrow") {
    const notch = at(180, 0.17);
    return [
      ring(0.5),
      poly([at(0, 0.67), at(150, 0.42), notch], { fill: "@ink", stroke: "@ink", lw }),
      poly([at(0, 0.67), at(210, 0.42), notch], { fill: "@paper", stroke: "@ink", lw }),
      letter(0, 0.87, 0.25),
    ];
  }
  return [
    ring(0.6),
    ...[45, 135, 225, 315].map((deg) => line(at(deg, 0.5), at(deg, 0.6), "@ink", lw * 1.4)),
    // North is the solid point, the others are half open
    ...[1, 2, 3, 0].flatMap((i) => {
      const [tip, deg] = [at(i * 90, i ? 0.54 : 0.68), i * 90];
      return [
        poly([tip, at(deg + 45, 0.15), c], { fill: "@ink", stroke: "@ink", lw }),
        poly([tip, at(deg - 45, 0.15), c], { fill: i ? "@paper" : "@ink", stroke: "@ink", lw }),
      ];
    }),
    ...LETTERS.map((_, i) => letter(i, i ? 0.8 : 0.86, i ? 0.23 : 0.28)),
  ];
}
