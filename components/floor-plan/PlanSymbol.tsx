"use client";

import { memo } from "react";
import type { CatalogItem } from "@/lib/floor-plan/catalog/furniture";
import { styledLook } from "@/lib/floor-plan/catalog/furniture";
import { colorOf } from "@/lib/floor-plan/catalog/materials";
import { openingPrims } from "@/lib/floor-plan/drawing/openings";
import { symbolPrims } from "@/lib/floor-plan/drawing/plan";
import { paletteFor, poly, type Prim } from "@/lib/floor-plan/drawing/prims";
import { boxOf } from "@/lib/floor-plan/geometry/vec";
import { primsToSvg } from "@/lib/floor-plan/io/render";
import { DEFAULT_SETTINGS, makeOpening, makeWall } from "@/lib/floor-plan/model/factory";
import { useUi } from "./runtime";

/** The plan symbol itself as a picture, drawn by the same code as the plan. */
const Drawing = memo(function Drawing({ prims, dark }: { prims: Prim[]; dark: boolean }) {
  const b = boxOf(prims.flatMap((p) => (p.k === "poly" ? p.pts : [])));
  const size = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 1.08;
  const k = size / 64;
  const thin = prims.map((p) => (p.k === "poly" ? { ...p, lw: (p.lw ?? 1) * k, dash: p.dash?.map((v) => v * k * 0.6) } : p));
  const x = (b.x0 + b.x1 - size) / 2;
  const y = (b.y0 + b.y1 - size) / 2;
  return (
    <svg
      viewBox={`${x} ${y} ${size} ${size}`} aria-hidden strokeLinejoin="round"
      dangerouslySetInnerHTML={{ __html: primsToSvg(thin, paletteFor(dark ? "#1f2a26" : "#ffffff")) }}
    />
  );
});

const items = new Map<string, Prim[]>();
export function ItemSymbol({ item, style }: { item: CatalogItem; style: string }) {
  const dark = useUi((s) => s.theme === "dark");
  const key = `${item.id}|${style}|${item.w}|${item.d}`;
  let prims = items.get(key);
  if (!prims) {
    const look = item.saved ? { finish: item.saved.finish, accent: item.accent ?? "#cfd4d1" } : styledLook(item, style);
    prims = symbolPrims(item.shape, item.w, item.d, item.h, item.saved?.style ?? style, item.params ?? {}, colorOf(look.finish), look.accent);
    items.set(key, prims);
  }
  return <Drawing prims={prims} dark={dark} />;
}

const openings = new Map<string, Prim[]>();
export function OpeningSymbol({ style }: { style: string }) {
  const dark = useUi((s) => s.theme === "dark");
  let prims = openings.get(style);
  if (!prims) {
    const probe = makeOpening(style, "w", 0, DEFAULT_SETTINGS);
    const stub = Math.max(260, probe.width * 0.18);
    const length = probe.width + stub * 2;
    const wall = makeWall({ x: 0, y: 0 }, { x: length, y: 0 }, { id: "w", thickness: 150 });
    const block = (x0: number, x1: number) =>
      poly([{ x: x0, y: -75 }, { x: x1, y: -75 }, { x: x1, y: 75 }, { x: x0, y: 75 }], { fill: "@wall", stroke: "@wall", lw: 0.6 });
    prims = [block(0, stub), block(length - stub, length), ...openingPrims(wall, { ...probe, t: length / 2, side: -1 })];
    openings.set(style, prims);
  }
  return <Drawing prims={prims} dark={dark} />;
}
