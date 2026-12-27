import { boxesMeet, RAD, type Box } from "../geometry/vec";
import type { PlanGroup } from "./plan";
import { resolveColor, type Palette, type PolyPrim, type Prim } from "./prims";

export interface Camera {
  /** Pixels per unit. */
  zoom: number;
  x: number;
  y: number;
}

export const FONT = "var(--fp-font), 'Archivo', system-ui, sans-serif";
let fontFamily = "system-ui, sans-serif";
/** Canvas text cannot read CSS variables, so the editor passes the real name. */
export const setCanvasFont = (family: string) => {
  if (family) fontFamily = family;
};

const paths = new WeakMap<PolyPrim, Path2D>();

function pathOf(p: PolyPrim): Path2D {
  let path = paths.get(p);
  if (!path) {
    path = new Path2D();
    for (const [loop, closed] of [[p.pts, p.closed] as const, ...(p.holes ?? []).map((h) => [h, true] as const)]) {
      loop.forEach((q, i) => (i ? path!.lineTo(q.x, q.y) : path!.moveTo(q.x, q.y)));
      if (closed) path.closePath();
    }
    paths.set(p, path);
  }
  return path;
}

interface DrawOptions {
  palette: Palette;
  /** Scales pens and pixel-sized text, for high-resolution images. */
  pen?: number;
  /** Keeps text of any size. The screen leaves out labels that are too small to read. */
  allText?: boolean;
}

/**
 * Draws primitives. Expects the context transform to map CSS pixels, and leaves
 * it that way.
 */
export function drawPrims(ctx: CanvasRenderingContext2D, prims: Prim[], cam: Camera, { palette, pen = 1, allText = false }: DrawOptions) {
  const base = ctx.getTransform();
  const enter = () => ctx.setTransform(base.multiply(new DOMMatrix([cam.zoom, 0, 0, cam.zoom, -cam.x * cam.zoom, -cam.y * cam.zoom])));
  enter();
  ctx.lineJoin = "round";
  ctx.lineCap = "butt";
  let alpha = 1;

  for (const p of prims) {
    if (p.k === "poly") {
      const next = p.alpha ?? 1;
      if (next !== alpha) ctx.globalAlpha = alpha = next;
      const path = pathOf(p);
      if (p.fill) {
        ctx.fillStyle = resolveColor(p.fill, palette);
        ctx.fill(path, "evenodd");
      }
      if (p.stroke) {
        ctx.strokeStyle = resolveColor(p.stroke, palette);
        ctx.lineWidth = ((p.lw ?? 1) * pen) / cam.zoom;
        ctx.setLineDash(p.dash ? p.dash.map((d) => (d * pen) / cam.zoom) : []);
        ctx.lineCap = p.square ? "square" : "butt";
        ctx.stroke(path);
      }
      continue;
    }
    const shrink = p.fit ? Math.min(1, (p.fit.width * cam.zoom) / (p.fit.px * pen)) : 1;
    const size = p.unit === "mm" ? p.size * cam.zoom : p.size * pen * shrink;
    if (!allText && size < (p.fit ? 5.5 * pen : 3)) continue;
    if (alpha !== 1) ctx.globalAlpha = alpha = 1;
    ctx.setTransform(base);
    ctx.translate((p.x - cam.x) * cam.zoom, (p.y - cam.y) * cam.zoom);
    if (p.rot) ctx.rotate(p.rot * RAD);
    ctx.font = `${p.bold ? 650 : 500} ${size}px ${fontFamily}`;
    ctx.textAlign = p.align;
    ctx.textBaseline = "middle";
    const y = (p.dy ?? 0) * size;
    if (p.halo) {
      ctx.setLineDash([]);
      ctx.strokeStyle = palette.paper;
      ctx.lineWidth = size * 0.28;
      ctx.globalAlpha = 0.8;
      ctx.strokeText(p.text, 0, y);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = resolveColor(p.color, palette);
    ctx.fillText(p.text, 0, y);
    enter();
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.setTransform(base);
}

/** Draws the groups that touch the visible area. Tiny ones become a plain box. */
export function drawGroups(ctx: CanvasRenderingContext2D, groups: PlanGroup[], cam: Camera, view: Box, options: DrawOptions) {
  for (const g of groups) {
    if (!boxesMeet(g.box, view)) continue;
    const size = Math.max(g.box.x1 - g.box.x0, g.box.y1 - g.box.y0) * cam.zoom;
    const simple = g.id && size < 7;
    drawPrims(ctx, simple ? g.prims.slice(0, 1) : g.prims, cam, options);
  }
}
