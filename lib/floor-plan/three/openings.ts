import { ball, box, cyl, turn, type Part } from "../catalog/kit";
import { operablePanels } from "../catalog/openings";
import { RAD } from "../geometry/vec";
import type { Opening, Wall } from "../model/schema";

/**
 * Solids of a door or window. Local frame: x along the wall, z towards the side
 * it opens to, y up from the bottom of the opening. "main" is the leaf,
 * "accent" the frame, "metal" the hardware.
 */
export function openingParts(wall: Wall, o: Opening, width: number): Part[] {
  const w = width;
  const h = o.height;
  const th = wall.thickness;
  const f = Math.min(o.frame, w / 6, h / 6);
  const depth = o.frameDepth > 0 ? o.frameDepth : th + 16;
  const inner = w - f * 2;
  const clear = h - f * (o.kind === "door" ? 1 : 2);
  const foot = o.kind === "door" ? 0 : f;
  const angle = o.swing * o.open;
  const parts: Part[] = [];

  const frame = (d = depth) => {
    if (f <= 0) return;
    parts.push(
      box("accent", -w / 2 + f / 2, 0, 0, f, d, h), box("accent", w / 2 - f / 2, 0, 0, f, d, h),
      box("accent", 0, 0, h - f, inner, d, f),
      ...(o.kind === "window" ? [box("accent", 0, 0, 0, inner, d, f)] : []),
    );
  };

  /** Handle pair on a leaf that starts at x = 0 and reaches to `size`. */
  const handles = (size: number, dir: number, thick: number): Part[] => {
    const x = dir * (size - 70);
    const y = Math.min(1000, clear * 0.48);
    return [1, -1].flatMap((s) => {
      const z = s * (thick / 2 + 4);
      switch (o.hardware) {
        case "lever": return [box("metal", x, z, y - 60, 34, 8, 150, 2), cyl("metal", x, z + s * 22, y + 12, 16, 40, 1, { rx: 90 }), box("metal", x - dir * 50, z + s * 44, y + 24, 126, 14, 16, 5)];
        case "knob": return [cyl("metal", x, z + s * 14, y - 4, 20, 40, 1, { rx: 90 }), ball("metal", x, z + s * 42, y - 12, 56)];
        case "bar": return [box("metal", x, z + s * 48, clear * 0.24, 26, 26, clear * 0.5, 8), ...[0.3, 0.68].map((k) => box("metal", x, z + s * 22, clear * k, 18, 50, 18))];
        case "pull": return [box("metal", x, z, y - 80, 34, 6, 200, 2)];
        default: return [];
      }
    });
  };

  /** A leaf from the hinge at x = 0, towards `dir`. */
  const leaf = (size: number, dir: number, glazed: boolean, withHandle = true, thick = o.leaf): Part[] => {
    const c = (dir * size) / 2;
    const gap = 4;
    const body: Part[] = [];
    if (o.style === "glass") {
      body.push(box("glass", c, 0, gap, size - gap * 2, thick, clear - gap * 2), box("accent", c, 0, gap, size - gap * 2, thick + 8, 70), box("accent", c, 0, clear - 74, size - gap * 2, thick + 8, 70));
    } else if (glazed) {
      const rail = Math.min(90, size * 0.16);
      body.push(
        ...[-1, 1].map((s) => box("main", c + s * (size / 2 - rail / 2 - gap), 0, gap, rail, thick, clear - gap * 2)),
        box("main", c, 0, gap, size - rail * 2, thick, o.style === "french" ? 260 : rail), box("main", c, 0, clear - rail - gap, size - rail * 2, thick, rail),
        box("glass", c, 0, gap + rail, size - rail * 2, 8, clear - rail * 2),
        ...(o.style === "french" ? [0.36, 0.58, 0.79].map((k) => box("main", c, 0, clear * k, size - rail * 2, thick * 0.7, 24)) : []),
      );
    } else {
      body.push(box("main", c, 0, gap, size - gap * 2, thick, clear - gap * 2, 2));
      if (o.style === "entrance") body.push(...[0.2, 0.4, 0.6, 0.8].map((k) => box("dark", c, 0, clear * k, size - 80, thick + 3, 9)));
      else if (o.style !== "pivot") body.push(...[-1, 1].flatMap((s) => [[0.1, 0.32], [0.5, 0.42]].map(([y, k]) => box("main", c, s * (thick / 2), clear * y, size * 0.66, 9, clear * k, 3))));
    }
    return withHandle ? [...body, ...handles(size, dir, thick)] : body;
  };

  const swing = (x: number, dir: 1 | -1, size: number, glazed: boolean) =>
    parts.push(...turn(leaf(size, dir, glazed), dir * angle, x, depth / 2 - o.leaf / 2 - 8));

  if (o.kind === "door") {
    const dir = o.hinge === "left" ? 1 : -1;
    const hinge = (-dir * inner) / 2;
    switch (o.style) {
      case "double":
      case "french":
        frame();
        swing(-inner / 2, 1, inner / 2, o.style === "french");
        swing(inner / 2, -1, inner / 2, o.style === "french");
        break;
      case "sliding": {
        frame();
        const n = Math.max(2, o.panels);
        const size = (inner + 60 * (n - 1)) / n;
        for (let i = 0; i < n; i++) {
          const shut = -inner / 2 + i * (size - 60);
          // Every second panel slides over its neighbour
          const x = i % 2 ? shut - o.open * (size - 60) : shut;
          parts.push(...turn(leaf(size, 1, true, i % 2 === 1), 0, x, i % 2 ? o.leaf * 0.6 : -o.leaf * 0.6));
        }
        break;
      }
      case "pocket": {
        frame();
        const thick = Math.min(o.leaf, th * 0.5);
        const slide = o.open * (inner - 80);
        parts.push(...turn(leaf(inner, dir, false, true, thick), 0, hinge - dir * slide, 0));
        break;
      }
      case "folding": {
        frame();
        const n = Math.max(2, o.panels);
        const size = inner / n;
        const lean = Math.min(85, o.swing) * o.open;
        const step = size * Math.cos(lean * RAD);
        for (let i = 0; i < n; i++) {
          const z = i % 2 ? size * Math.sin(lean * RAD) : 0;
          parts.push(...turn(leaf(size, dir, true, i === n - 1), dir * (i % 2 ? -lean : lean), hinge + dir * step * i, z));
        }
        break;
      }
      case "pivot": {
        frame();
        const back = inner * 0.2;
        const body = leaf(inner, dir, false).map((p) => ({ ...p, x: p.x - dir * back }));
        parts.push(...turn(body, dir * angle, hinge + dir * back, 0));
        break;
      }
      case "garage": {
        frame();
        const n = Math.max(3, o.panels);
        const ph = clear / n;
        const lift = o.open * clear;
        for (let i = 0; i < n; i++) {
          const y = ph * i + lift;
          // Raised panels lie flat under the ceiling, behind the opening
          if (y + ph > clear + 1) parts.push(box("main", 0, th / 2 + (y + ph - clear), clear - 40, inner, ph - 8, 40, 4));
          else parts.push(box("main", 0, th * 0.2, y + 4, inner, 40, ph - 8, 4));
        }
        break;
      }
      case "entrance": {
        frame();
        const lite = Math.min(320, inner * 0.24);
        const size = inner - lite - 45;
        swing(hinge, dir, size, false);
        parts.push(box("accent", hinge + dir * (size + 22), 0, 0, 45, depth, clear), box("glass", hinge + dir * (inner - lite / 2), 0, 0, lite, 14, clear));
        break;
      }
      default:
        frame();
        swing(hinge, dir, inner, false);
    }
    return parts;
  }

  /* Windows */
  const n = o.panels;
  const cell = inner / n;
  const opens = operablePanels(o);
  const sash = (size: number, height: number, bar = 42): Part[] => [
    ...[-1, 1].map((s) => box("accent", s * (size / 2 - bar / 2), 0, 0, bar, 46, height)),
    box("accent", 0, 0, 0, size - bar * 2, 46, bar), box("accent", 0, 0, height - bar, size - bar * 2, 46, bar),
    box("glass", 0, 0, bar, size - bar * 2, 10, height - bar * 2),
  ];
  const lift = (list: Part[], dy: number) => list.map((p) => ({ ...p, y: p.y + dy }));
  const ledge = () => {
    if (o.sill > 100) parts.push(box("accent", 0, 0, -25, w + 60, th + 90, 25, 4));
  };

  switch (o.style) {
    case "sliding-window":
      frame();
      ledge();
      for (let i = 0; i < n; i++) {
        const shift = opens[i] && i % 2 ? -o.open * cell : 0;
        parts.push(...turn(lift(sash(cell + 30, clear), foot), 0, -inner / 2 + cell * (i + 0.5) + shift, i % 2 ? 26 : -26));
      }
      break;
    case "casement":
      frame();
      ledge();
      for (let i = 0; i < n; i++) {
        const left = i % 2 === (o.hinge === "left" ? 0 : 1);
        const dir = left ? 1 : -1;
        const x = -inner / 2 + cell * (left ? i : i + 1);
        const panel = lift(sash(cell - 6, clear), foot).map((p) => ({ ...p, x: p.x + (dir * cell) / 2 }));
        parts.push(...turn(panel, opens[i] ? dir * angle : 0, x, th * 0.2));
      }
      break;
    case "awning":
      frame();
      ledge();
      for (let i = 0; i < n; i++) {
        const a = opens[i] ? angle * RAD : 0;
        // Hinged along the top: each bar swings out and up around that edge
        parts.push(...sash(cell - 6, clear).map((p) => {
          const drop = clear - (p.y + p.h / 2);
          return { ...p, x: p.x - inner / 2 + cell * (i + 0.5), z: Math.sin(a) * drop, y: foot + clear - Math.cos(a) * drop - p.h / 2, rx: -a / RAD };
        }));
      }
      break;
    case "double-hung":
      frame();
      ledge();
      for (let i = 0; i < n; i++) {
        const x = -inner / 2 + cell * (i + 0.5);
        const up = opens[i] ? o.open * (clear / 2 - 40) : 0;
        parts.push(...turn(lift(sash(cell, clear / 2 + 21), foot + clear / 2 - 21), 0, x, -24), ...turn(lift(sash(cell, clear / 2 + 21), foot + up), 0, x, 24));
      }
      break;
    case "bay": {
      const d = Math.max(150, o.depth);
      const cut = Math.min(w * 0.225, d);
      const z0 = th / 2;
      const flank = Math.hypot(cut, d);
      const deg = Math.atan2(d, cut) / RAD;
      const front = w - cut * 2;
      const n2 = Math.max(1, n - 2);
      parts.push(
        ...cellsOf(n2, front).flatMap((x) => turn(sash(front / n2, h, 55), 0, x, z0 + d)),
        ...turn(sash(flank, h, 55), deg, -w / 2 + cut / 2, z0 + d / 2), ...turn(sash(flank, h, 55), -deg, w / 2 - cut / 2, z0 + d / 2),
      );
      // Floor and roof of the bay, in strips that follow its shape
      const strips = 6;
      for (let i = 0; i < strips; i++) {
        const k = (i + 0.5) / strips;
        const sw = w - cut * 2 * k;
        parts.push(box("accent", 0, z0 + d * k, -90, sw + 60, d / strips + 2, 90), box("accent", 0, z0 + d * k, h, sw + 60, d / strips + 2, 90));
      }
      break;
    }
    case "corner": {
      ledge();
      const near = o.t - o.width / 2 < 5 ? -1 : 1;
      // No post at the corner: the glass meets the next window there
      parts.push(
        box("accent", 0, 0, 0, w, 60, f), box("accent", 0, 0, h - f, w, 60, f),
        box("accent", -near * (w / 2 - f / 2), 0, 0, f, 60, h), box("glass", 0, 0, f, w - 10, 12, h - f * 2),
        ...inside(n).map((i) => box("accent", -w / 2 + (w * i) / n, 0, f, f * 0.8, 60, h - f * 2)),
      );
      break;
    }
    case "glass-wall":
      parts.push(
        ...cellsOf(n, w).map((x) => box("glass", x, 0, f, w / n - 6, 14, h - f * 2)),
        box("accent", 0, 0, 0, w, 60, f), box("accent", 0, 0, h - f, w, 60, f),
        ...[0, ...inside(n), n].map((i) => box("accent", Math.max(-w / 2 + f / 2, Math.min(w / 2 - f / 2, -w / 2 + (w * i) / n)), 0, f, f, 50, h - f * 2)),
      );
      break;
    default:
      frame(o.style === "full-height" ? Math.min(depth, 100) : depth);
      if (o.style !== "full-height") ledge();
      parts.push(
        box("glass", 0, 0, foot, inner, 14, clear),
        ...inside(n).map((i) => box("accent", -inner / 2 + cell * i, 0, foot, f * 0.8, 60, clear)),
      );
  }
  return parts;
}

const cellsOf = (n: number, width: number) => Array.from({ length: n }, (_, i) => -width / 2 + (width * (i + 0.5)) / n);
const inside = (n: number) => Array.from({ length: n - 1 }, (_, i) => i + 1);
