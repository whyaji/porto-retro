import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Part, Slot } from "../catalog/kit";
import { RAD, type Pt } from "../geometry/vec";

/** Texture coordinates are metres, so patterns keep their real size. */
const UV = 1 / 1000;

function scaleBoxUv(g: THREE.BufferGeometry, w: number, h: number, d: number) {
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  const per = uv.count / 6;
  const sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = sizes[Math.min(5, Math.floor(i / per))];
    // Grain follows the longer side
    const long = u >= v;
    const a = uv.getX(i) * u * UV;
    const b = uv.getY(i) * v * UV;
    uv.setXY(i, long ? a : b, long ? b : a);
  }
}

function partGeometry(p: Part): THREE.BufferGeometry {
  let g: THREE.BufferGeometry;
  if (p.g === "box") {
    const r = Math.min(p.r ?? 0, p.w / 2.05, p.d / 2.05, p.h / 2.05);
    // Small radii are invisible at room scale and cost many triangles
    g = r >= 8 ? new RoundedBoxGeometry(p.w, p.h, p.d, r > 40 ? 3 : 2, r) : new THREE.BoxGeometry(p.w, p.h, p.d);
    scaleBoxUv(g, p.w, p.h, p.d);
  } else if (p.g === "cyl") {
    const radius = p.w / 2;
    const sides = Math.round(Math.min(40, Math.max(10, 8 + Math.sqrt(p.w) * 0.9)));
    g = new THREE.CylinderGeometry(radius * (p.r ?? 1), radius, p.h, sides);
    g.scale(1, 1, p.d / p.w);
    const uv = g.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * p.w * UV, uv.getY(i) * p.h * UV);
  } else {
    g = new THREE.SphereGeometry(0.5, 14, 10);
    g.scale(p.w, p.h, p.d);
  }
  if (p.rx) g.rotateX(p.rx * RAD);
  if (p.rz) g.rotateZ(p.rz * RAD);
  if (p.ry) g.rotateY(-p.ry * RAD);
  g.translate(p.x, p.y + p.h / 2, p.z);
  if (!g.index) return g;
  const plain = g.toNonIndexed();
  g.dispose();
  return plain;
}

export const mirrorParts = (parts: Part[]): Part[] =>
  parts.map((p) => ({ ...p, x: -p.x, ry: p.ry ? -p.ry : p.ry, rz: p.rz ? -p.rz : p.rz }));

/** One geometry per material slot, so an object needs few draw calls. */
export function partsToGeometry(parts: Part[]): Map<Slot, THREE.BufferGeometry> {
  const slots = new Map<Slot, THREE.BufferGeometry[]>();
  for (const p of parts) {
    if (!(p.w > 0 && p.d > 0 && p.h > 0)) continue;
    slots.set(p.m, [...(slots.get(p.m) ?? []), partGeometry(p)]);
  }
  const out = new Map<Slot, THREE.BufferGeometry>();
  for (const [slot, list] of slots) {
    const merged = mergeGeometries(list);
    list.forEach((g) => g.dispose());
    if (merged) out.set(slot, merged);
  }
  return out;
}

/** Collects flat faces and turns them into one geometry. */
export class FaceBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];

  get empty() {
    return this.pos.length === 0;
  }

  private tri(pts: THREE.Vector3[], uvs: [number, number][], n: THREE.Vector3) {
    const cross = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0]));
    const order = cross.dot(n) >= 0 ? [0, 1, 2] : [0, 2, 1];
    for (const i of order) {
      this.pos.push(pts[i].x, pts[i].y, pts[i].z);
      this.nor.push(n.x, n.y, n.z);
      this.uv.push(uvs[i][0] * UV, uvs[i][1] * UV);
    }
  }

  /** Vertical face from a to b in plan. `out` is any plan point on its outer side. */
  wall(a: Pt, b: Pt, y0: number, y1: number, normal: Pt, u0 = 0) {
    if (y1 - y0 < 0.5) return;
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l < 0.5) return;
    const n = new THREE.Vector3(normal.x, 0, normal.y).normalize();
    const v = [new THREE.Vector3(a.x, y0, a.y), new THREE.Vector3(b.x, y0, b.y), new THREE.Vector3(b.x, y1, b.y), new THREE.Vector3(a.x, y1, a.y)];
    const t: [number, number][] = [[u0, y0], [u0 + l, y0], [u0 + l, y1], [u0, y1]];
    this.tri([v[0], v[1], v[2]], [t[0], t[1], t[2]], n);
    this.tri([v[0], v[2], v[3]], [t[0], t[2], t[3]], n);
  }

  /** Horizontal face. */
  flat(poly: Pt[], holes: Pt[][], y: number, up: boolean) {
    const clean = (l: Pt[]) => l.filter((p, i) => {
      const q = l[(i + 1) % l.length];
      return Math.hypot(p.x - q.x, p.y - q.y) > 0.2;
    });
    const loops = [clean(poly), ...holes.map(clean)].filter((l) => l.length > 2);
    if (!loops.length) return;
    const v2 = loops.map((l) => l.map((p) => new THREE.Vector2(p.x, p.y)));
    const all = loops.flat();
    const n = new THREE.Vector3(0, up ? 1 : -1, 0);
    for (const face of THREE.ShapeUtils.triangulateShape(v2[0], v2.slice(1))) {
      this.tri(
        face.map((i) => new THREE.Vector3(all[i].x, y, all[i].y)),
        face.map((i): [number, number] => [all[i].x, all[i].y]), n,
      );
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}
