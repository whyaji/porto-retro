import { operablePanels } from "../catalog/openings";
import { axisOf, openingFrame } from "../geometry/walls";
import { RAD, type Pt } from "../geometry/vec";
import type { Opening, Wall } from "../model/schema";
import { line, poly, type Prim } from "./prims";

const DASH = [5, 4];

/** Plan symbol of a door or window, in world coordinates. */
export function openingPrims(wall: Wall, o: Opening): Prim[] {
  const f = openingFrame(wall, o);
  const w = f.width;
  const hw = w / 2;
  const th = wall.thickness;
  const v0 = th / 2;
  const at = f.at;
  const out: Prim[] = [];
  const fill = `~${o.finish.color ?? "#c9a272"}`;
  const glass = "~#7fb6bf";

  const quad = (u0: number, va: number, u1: number, vb: number, color: string, lw = 0.7) =>
    out.push(poly([at(u0, va), at(u1, va), at(u1, vb), at(u0, vb)], { fill: color, stroke: "@ink", lw }));
  const seg = (u0: number, va: number, u1: number, vb: number, lw = 0.6, dash?: number[]) =>
    out.push(line(at(u0, va), at(u1, vb), "@ink", lw, dash));

  /** A hinged leaf with its swing arc. `dir` points from the hinge to the latch. */
  const swing = (hinge: number, dir: 1 | -1, size: number, deg: number, v: number, color: string, thick = o.leaf, thin = false) => {
    const point = (r: number, a: number): Pt => at(hinge + dir * r * Math.cos(a * RAD), v + r * Math.sin(a * RAD));
    const c = Math.cos(deg * RAD);
    const s = Math.sin(deg * RAD);
    const shift = (r: number): Pt => at(hinge + dir * (r * c + thick * s), v + r * s - thick * c);
    if (deg > 0) {
      const steps = Math.max(3, Math.ceil(deg / 5));
      out.push({
        k: "poly", closed: false, stroke: "@soft", lw: thin ? 0.45 : 0.6, dash: thin ? DASH : undefined,
        pts: Array.from({ length: steps + 1 }, (_, i) => point(size, (deg * i) / steps)),
      });
    }
    out.push(poly([point(0, deg), point(size, deg), shift(size), shift(0)], { fill: color, stroke: "@ink", lw: thin ? 0.5 : 0.8 }));
  };

  const jamb = Math.min(o.frame, w / 6);
  const depth = o.frameDepth > 0 ? Math.min(o.frameDepth, th) / 2 : v0;
  const jambs = () => {
    if (jamb <= 0) return;
    quad(-hw, -depth, -hw + jamb, depth, `~${o.frameColor}`, 0.5);
    quad(hw - jamb, -depth, hw, depth, `~${o.frameColor}`, 0.5);
  };
  const inner = hw - jamb;

  if (o.kind === "door") {
    const dir = o.hinge === "left" ? 1 : -1;
    const hinge = -dir * inner;
    switch (o.style) {
      case "double":
      case "french": {
        const color = o.style === "french" ? glass : fill;
        swing(-inner, 1, inner, o.swing, depth, color);
        swing(inner, -1, inner, o.swing, depth, color);
        if (o.style === "french") seg(-inner, depth, inner, depth, 0.45, DASH);
        break;
      }
      case "sliding": {
        const n = Math.max(2, o.panels);
        const size = (inner * 2) / n + 40;
        for (let i = 0; i < n; i++) {
          const u = -inner + (i * (inner * 2 - size)) / (n - 1);
          const v = i % 2 ? 4 : -o.leaf - 4;
          quad(u, v, u + size, v + o.leaf, glass);
        }
        seg(-inner * 0.45 * dir, v0 + 90, inner * 0.45 * dir, v0 + 90, 0.6);
        seg(inner * 0.45 * dir, v0 + 90, inner * 0.3 * dir, v0 + 130, 0.6);
        seg(inner * 0.45 * dir, v0 + 90, inner * 0.3 * dir, v0 + 50, 0.6);
        break;
      }
      case "pocket": {
        // Half open, with the pocket dashed inside the wall
        const t = Math.min(o.leaf, th * 0.5) / 2;
        const slide = inner * 2 * 0.5;
        quad(hinge - dir * (inner * 2 - slide), -t, hinge + dir * slide, t, fill);
        for (const v of [-t - 12, t + 12]) seg(hinge, v, hinge - dir * inner * 2, v, 0.5, DASH);
        seg(hinge - dir * inner * 2, -t - 12, hinge - dir * inner * 2, t + 12, 0.5, DASH);
        break;
      }
      case "folding": {
        const n = Math.max(2, o.panels);
        const size = (inner * 2) / n;
        const lean = Math.max(20, Math.min(85, o.swing)) * RAD;
        for (let i = 0; i < n; i++) {
          const u0 = hinge + dir * size * Math.cos(lean) * i;
          const u1 = hinge + dir * size * Math.cos(lean) * (i + 1);
          const va = depth + (i % 2 ? size * Math.sin(lean) : 0);
          const vb = depth + (i % 2 ? 0 : size * Math.sin(lean));
          out.push(line(at(u0, va), at(u1, vb), "@ink", 2));
        }
        seg(-inner, depth, inner, depth, 0.45, DASH);
        break;
      }
      case "pivot": {
        const back = inner * 2 * 0.2;
        const pivot = hinge + dir * back;
        const c = Math.cos(o.swing * RAD);
        const s = Math.sin(o.swing * RAD);
        const front = inner * 2 - back;
        out.push(poly([
          at(pivot - dir * back * c - dir * 20 * s, -back * s + 20 * c), at(pivot + dir * front * c - dir * 20 * s, front * s + 20 * c),
          at(pivot + dir * front * c + dir * 20 * s, front * s - 20 * c), at(pivot - dir * back * c + dir * 20 * s, -back * s - 20 * c),
        ], { fill, stroke: "@ink", lw: 0.8 }));
        for (const [r, from] of [[front, 0], [back, 180]]) {
          out.push({ k: "poly", closed: false, stroke: "@soft", lw: 0.6, pts: Array.from({ length: 13 }, (_, i) => {
            const a = (from + (o.swing * i) / 12) * RAD;
            return at(pivot + dir * r * Math.cos(a), r * Math.sin(a));
          }) });
        }
        break;
      }
      case "garage": {
        const reach = Math.min(o.height, 2600);
        out.push(poly([at(-inner, v0), at(inner, v0), at(inner, v0 + reach), at(-inner, v0 + reach)], { stroke: "@soft", lw: 0.6, dash: DASH }));
        seg(-inner, v0, inner, v0 + reach, 0.4, DASH);
        seg(inner, v0, -inner, v0 + reach, 0.4, DASH);
        quad(-inner, v0 - 60, inner, v0 - 15, fill);
        break;
      }
      case "entrance": {
        const lite = Math.min(320, inner * 0.45);
        quad(hinge + dir * (inner * 2 - lite), -20, hinge + dir * inner * 2, 20, glass);
        quad(hinge + dir * (inner * 2 - lite - 45), -depth, hinge + dir * (inner * 2 - lite), depth, `~${o.frameColor}`, 0.5);
        swing(hinge, dir, inner * 2 - lite - 45, o.swing, depth, fill);
        seg(-hw, -v0, hw, -v0, 0.6);
        break;
      }
      case "bathroom":
        swing(hinge, dir, inner * 2, o.swing, depth, fill);
        seg(-hw, -v0, hw, -v0, 0.6);
        seg(-hw, v0, hw, v0, 0.6);
        break;
      case "glass":
        swing(hinge, dir, inner * 2, o.swing, depth, glass, Math.max(o.leaf, 25));
        break;
      default:
        swing(hinge, dir, inner * 2, o.swing, depth, fill);
    }
    jambs();
    return out;
  }

  /* Windows */
  const n = o.panels;
  const opens = operablePanels(o);
  const cell = (inner * 2) / n;
  const sillLines = () => {
    seg(-hw, -v0, hw, -v0, 0.7);
    seg(-hw, v0, hw, v0, 0.7);
  };
  const mullions = (half: number) => {
    for (let i = 1; i < n; i++) {
      const u = -inner + cell * i;
      quad(u - jamb / 2, -half, u + jamb / 2, half, `~${o.frameColor}`, 0.5);
    }
  };

  switch (o.style) {
    case "sliding-window": {
      sillLines();
      const lap = 40;
      for (let i = 0; i < n; i++) {
        const v = i % 2 ? 6 : -26;
        quad(-inner + cell * i - (i ? lap : 0), v, -inner + cell * (i + 1) + (i < n - 1 ? lap : 0), v + 20, glass, 0.6);
      }
      for (let i = 0; i < n; i++) {
        if (!opens[i]) continue;
        const u = -inner + cell * (i + 0.5);
        const d = i < n / 2 ? 1 : -1;
        seg(u - d * cell * 0.2, v0 + 60, u + d * cell * 0.2, v0 + 60, 0.5);
        seg(u + d * cell * 0.2, v0 + 60, u + d * cell * 0.1, v0 + 90, 0.5);
      }
      break;
    }
    case "casement":
      sillLines();
      for (let i = 0; i < n; i++) {
        const u0 = -inner + cell * i;
        if (!opens[i]) quad(u0, -10, u0 + cell, 10, glass, 0.6);
        else if (i % 2 === (o.hinge === "left" ? 0 : 1)) swing(u0, 1, cell, o.swing, depth * 0.4, glass, 26, true);
        else swing(u0 + cell, -1, cell, o.swing, depth * 0.4, glass, 26, true);
      }
      mullions(depth * 0.7);
      break;
    case "awning": {
      sillLines();
      quad(-inner, -10, inner, 10, glass, 0.6);
      const reach = Math.min(o.height, 1200) * Math.sin(o.swing * RAD);
      for (let i = 0; i < n; i++) {
        if (!opens[i]) continue;
        const u0 = -inner + cell * i;
        out.push({ k: "poly", closed: false, stroke: "@soft", lw: 0.55, dash: DASH, pts: [at(u0, v0), at(u0, v0 + reach), at(u0 + cell, v0 + reach), at(u0 + cell, v0)] });
      }
      mullions(depth * 0.7);
      break;
    }
    case "double-hung":
      sillLines();
      quad(-inner, -30, inner, -8, glass, 0.6);
      quad(-inner, 8, inner, 30, glass, 0.6);
      mullions(depth * 0.7);
      break;
    case "bay": {
      const d = Math.max(150, o.depth);
      const cut = Math.min(hw * 0.45, d);
      const outer = [at(-hw, v0), at(-hw + cut, v0 + d), at(hw - cut, v0 + d), at(hw, v0)];
      const ins = [at(-hw + 110, v0), at(-hw + cut + 50, v0 + d - 100), at(hw - cut - 50, v0 + d - 100), at(hw - 110, v0)];
      const mids = outer.map((p, i) => ({ x: (p.x + ins[i].x) / 2, y: (p.y + ins[i].y) / 2 }));
      out.push(poly(outer, { fill: "@paper" }));
      for (const [pts, lw] of [[outer, 0.9], [ins, 0.7], [mids, 0.5]] as const) out.push({ k: "poly", closed: false, stroke: "@ink", lw, pts: [...pts] });
      for (const i of [1, 2]) out.push(line(outer[i], ins[i], "@ink", 0.7));
      seg(-hw, -v0, hw, -v0, 0.45, DASH);
      return out;
    }
    case "corner": {
      sillLines();
      // The glass runs through to the corner, where the next wall continues it
      const nearStart = o.t - hw <= axisOf(wall).length - o.t - hw;
      quad(nearStart ? -hw : -inner, -12, nearStart ? inner : hw, 12, glass, 0.6);
      mullions(depth * 0.7);
      const u = nearStart ? hw : -hw;
      quad(Math.min(u, u - Math.sign(u) * jamb), -depth, Math.max(u, u - Math.sign(u) * jamb), depth, `~${o.frameColor}`, 0.5);
      return out;
    }
    case "full-height":
    case "glass-wall": {
      const half = Math.min(v0, 40);
      quad(-inner, -half * 0.35, inner, half * 0.35, glass, 0.6);
      seg(-hw, -half, hw, -half, 0.7);
      seg(-hw, half, hw, half, 0.7);
      mullions(half);
      quad(-hw, -half, -hw + jamb, half, `~${o.frameColor}`, 0.5);
      quad(hw - jamb, -half, hw, half, `~${o.frameColor}`, 0.5);
      return out;
    }
    default:
      sillLines();
      quad(-inner, -10, inner, 10, glass, 0.6);
      mullions(depth * 0.7);
  }
  jambs();
  return out;
}
