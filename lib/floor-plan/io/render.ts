import { rotate } from "../geometry/vec";
import { drawPrims } from "../drawing/canvas";
import { resolveColor, type Prim } from "../drawing/prims";
import type { Sheet } from "./sheet";

const n = (v: number) => Number(v.toFixed(3));
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function primsToSvg(prims: Prim[], palette: Sheet["palette"]): string {
  return prims.map((p) => {
    if (p.k === "text") {
      const y = (p.dy ?? 0) * p.size + p.size * 0.35;
      const halo = p.halo ? ` stroke="${palette.paper}" stroke-width="${n(p.size * 0.25)}" stroke-opacity=".8" paint-order="stroke"` : "";
      const anchor = p.align === "center" ? "middle" : p.align === "right" ? "end" : "start";
      return `<text transform="translate(${n(p.x)} ${n(p.y)})${p.rot ? ` rotate(${n(p.rot)})` : ""}" y="${n(y)}" font-size="${n(p.size)}" text-anchor="${anchor}"${p.bold ? ' font-weight="600"' : ""} fill="${resolveColor(p.color, palette)}"${halo}>${esc(p.text)}</text>`;
    }
    const d = [p.pts, ...(p.holes ?? [])]
      .map((l, i) => `M${l.map((q) => `${n(q.x)} ${n(q.y)}`).join("L")}${p.closed || i ? "Z" : ""}`).join("");
    const stroke = p.stroke
      ? ` stroke="${resolveColor(p.stroke, palette)}" stroke-width="${n(p.lw ?? 1)}"${p.dash ? ` stroke-dasharray="${p.dash.map(n).join(" ")}"` : ""}${p.square ? ' stroke-linecap="square"' : ""}` : "";
    return `<path d="${d}" fill="${p.fill ? resolveColor(p.fill, palette) : "none"}"${p.holes?.length ? ' fill-rule="evenodd"' : ""}${stroke}${p.alpha !== undefined && p.alpha < 1 ? ` opacity="${n(p.alpha)}"` : ""}/>`;
  }).join("");
}

export function sheetToSvg(sheet: Sheet): string {
  const body = sheet.groups.map((g, i) => {
    const inner = primsToSvg(g.prims, sheet.palette);
    if (!g.clip) return `<g>${inner}</g>`;
    const { x, y, w, h } = g.clip;
    return `<clipPath id="c${i}"><rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"/></clipPath><g clip-path="url(#c${i})">${inner}</g>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sheet.w}mm" height="${sheet.h}mm" viewBox="0 0 ${sheet.w} ${sheet.h}" font-family="Archivo, Helvetica, Arial, sans-serif" stroke-linejoin="round"><rect width="100%" height="100%" fill="#ffffff"/>${body}</svg>`;
}

export async function sheetToImage(sheet: Sheet, dpi: number, type: "image/png" | "image/jpeg"): Promise<Blob> {
  const k = dpi / 25.4;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sheet.w * k);
  canvas.height = Math.round(sheet.h * k);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const g of sheet.groups) {
    ctx.save();
    if (g.clip) {
      ctx.beginPath();
      ctx.rect(g.clip.x * k, g.clip.y * k, g.clip.w * k, g.clip.h * k);
      ctx.clip();
    }
    // Pens are paper millimetres here, so they scale with the resolution
    drawPrims(ctx, g.prims, { zoom: k, x: 0, y: 0 }, { palette: sheet.palette, pen: k, allText: true });
    ctx.restore();
  }
  return new Promise((done, fail) =>
    canvas.toBlob((b) => (b ? done(b) : fail(new Error("The image is too large for this browser"))), type, 0.93));
}

export async function sheetsToPdf(sheets: Sheet[], title: string): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const orient = (s: Sheet) => (s.w > s.h ? "landscape" : "portrait");
  const doc = new jsPDF({ unit: "mm", format: [sheets[0].w, sheets[0].h], orientation: orient(sheets[0]), compress: true });
  doc.setProperties({ title });

  sheets.forEach((sheet, i) => {
    if (i) doc.addPage([sheet.w, sheet.h], orient(sheet));
    doc.setLineJoin("round");
    for (const g of sheet.groups) {
      doc.saveGraphicsState();
      if (g.clip) {
        doc.rect(g.clip.x, g.clip.y, g.clip.w, g.clip.h, null);
        doc.clip();
        doc.discardPath();
      }
      let alpha = 1;
      for (const p of g.prims) {
        const next = p.k === "poly" ? p.alpha ?? 1 : 1;
        if (next !== alpha) {
          alpha = next;
          doc.setGState(doc.GState({ opacity: alpha, "stroke-opacity": alpha }));
        }
        if (p.k === "text") {
          doc.setFont("helvetica", p.bold ? "bold" : "normal");
          doc.setFontSize(p.size * 2.8346);
          doc.setTextColor(resolveColor(p.color, sheet.palette));
          // Baseline start, worked out here so rotated text stays centred
          const width = doc.getTextWidth(p.text);
          const shift = p.align === "center" ? -width / 2 : p.align === "right" ? -width : 0;
          const at = rotate({ x: shift, y: (p.dy ?? 0) * p.size + p.size * 0.35 }, p.rot ?? 0);
          if (p.halo) {
            doc.setDrawColor(sheet.palette.paper);
            doc.setLineWidth(p.size * 0.25);
            doc.setLineDashPattern([], 0);
            doc.text(p.text, p.x + at.x, p.y + at.y, { angle: -(p.rot ?? 0), renderingMode: "stroke" });
          }
          doc.text(p.text, p.x + at.x, p.y + at.y, { angle: -(p.rot ?? 0), renderingMode: "fill" });
          continue;
        }
        const trace = () => {
          for (const [loop, closed] of [[p.pts, p.closed] as const, ...(p.holes ?? []).map((l) => [l, true] as const)]) {
            loop.forEach((q, k) => (k ? doc.lineTo(q.x, q.y) : doc.moveTo(q.x, q.y)));
            if (closed) doc.close();
          }
        };
        if (p.fill) {
          doc.setFillColor(resolveColor(p.fill, sheet.palette));
          trace();
          doc.fillEvenOdd();
        }
        if (p.stroke) {
          doc.setDrawColor(resolveColor(p.stroke, sheet.palette));
          doc.setLineWidth(p.lw ?? 0.14);
          doc.setLineDashPattern(p.dash ?? [], 0);
          doc.setLineCap(p.square ? "projecting" : "butt");
          trace();
          doc.stroke();
        }
      }
      doc.restoreGraphicsState();
    }
  });
  return doc.output("blob");
}

/** Browser download. The link is released after the browser has taken the file. */
export function download(data: Blob | string, name: string, type = "text/plain") {
  const url = URL.createObjectURL(typeof data === "string" ? new Blob([data], { type }) : data);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const fileName = (...parts: string[]) =>
  parts.map((p) => p.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")).filter(Boolean).join("-") || "floor-plan";

