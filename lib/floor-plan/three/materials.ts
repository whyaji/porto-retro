import * as THREE from "three";
import { colorOf, materialOf, textureOf, type TextureKey } from "../catalog/materials";
import type { Slot } from "../catalog/kit";
import { GLASS_COLOR } from "../catalog/openings";
import type { Finish, Opening, Settings } from "../model/schema";

/**
 * Materials with textures painted in the browser. Textures are grey, and the
 * finish color tints them, so one pattern serves every color.
 */

type Paint = (g: CanvasRenderingContext2D, n: number, rand: () => number) => void;

const grey = (v: number) => {
  const c = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgb(${c},${c},${c})`;
};

const speckle = (g: CanvasRenderingContext2D, n: number, rand: () => number, count: number, size: number, lo: number, hi: number) => {
  for (let i = 0; i < count; i++) {
    g.fillStyle = grey(lo + rand() * (hi - lo));
    const s = size * (0.4 + rand());
    g.fillRect(rand() * n, rand() * n, s, s);
  }
};

const grain = (g: CanvasRenderingContext2D, rand: () => number, x: number, y: number, w: number, h: number, base: number) => {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = grey(base);
  g.fillRect(x, y, w, h);
  for (let i = 0; i < h / 2.2; i++) {
    g.strokeStyle = grey(base - 0.05 - rand() * 0.13);
    g.globalAlpha = 0.35;
    g.lineWidth = 0.6 + rand();
    const y0 = y + rand() * h;
    const bend = (rand() - 0.5) * h * 0.16;
    g.beginPath();
    g.moveTo(x, y0);
    g.bezierCurveTo(x + w * 0.33, y0 + bend, x + w * 0.66, y0 - bend, x + w, y0);
    g.stroke();
  }
  g.restore();
};

/** Bricks, tiles, and planks: rows of cells with a joint between them. */
const courses = (rows: number, cols: number, offset: number, joint: number, jointTone: number, cell: (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rand: () => number) => void): Paint =>
  (g, n, rand) => {
    g.fillStyle = grey(jointTone);
    g.fillRect(0, 0, n, n);
    const h = n / rows;
    const w = n / cols;
    for (let r = 0; r < rows; r++) {
      const shift = (r * offset * w) % w;
      for (let c = -1; c <= cols; c++) {
        // Cells that cross the edge repeat with the same tone, so tiles meet
        const seed = seeded(r * 97 + ((c + cols) % cols) * 13 + 7);
        cell(g, c * w + shift + joint / 2, r * h + joint / 2, w - joint, h - joint, seed);
      }
    }
    void rand;
  };
const flat = (lo: number, hi: number) => (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rand: () => number) => {
  g.fillStyle = grey(lo + rand() * (hi - lo));
  g.fillRect(x, y, w, h);
};

/** Physical width of one repeat in metres, and how to paint it. */
const PAINTS: Record<Exclude<TextureKey, "plain">, [size: number, paint: Paint]> = {
  plaster: [1.6, (g, n, r) => { g.fillStyle = grey(0.98); g.fillRect(0, 0, n, n); speckle(g, n, r, 2600, 2, 0.94, 1); }],
  wood: [1.2, (g, n, r) => grain(g, r, 0, 0, n, n, 0.97)],
  planks: [1.44, courses(8, 1, 0.37, 1.5, 0.45, (g, x, y, w, h, r) => grain(g, r, x, y, w, h, 0.84 + r() * 0.16))],
  decking: [1.12, courses(8, 1, 0, 5, 0.22, (g, x, y, w, h, r) => grain(g, r, x, y, w, h, 0.86 + r() * 0.14))],
  herringbone: [0.96, (g, n) => {
    g.fillStyle = grey(0.5);
    g.fillRect(0, 0, n, n);
    // Blocks of 4:1, laid at right angles so the pattern repeats exactly
    const u = n / 8;
    for (let i = -8; i < 16; i++) {
      for (let k = -2; k < 3; k++) {
        const s = seeded(((i % 8) + 8) % 8 * 31 + 5);
        grain(g, s, i * u + k * n + 0.7, i * u + 0.7, 4 * u - 1.4, u - 1.4, 0.84 + s() * 0.16);
        g.save();
        g.translate((i + 4) * u + k * n + u, i * u - 3 * u);
        g.rotate(Math.PI / 2);
        grain(g, s, 0.7, 0.7, 4 * u - 1.4, u - 1.4, 0.78 + s() * 0.16);
        g.restore();
      }
    }
  }],
  tile: [0.8, courses(4, 4, 0, 3, 0.72, flat(0.92, 1))],
  tileLarge: [1.2, courses(2, 2, 0, 2, 0.7, flat(0.96, 1))],
  subway: [0.8, courses(8, 4, 0.5, 3, 0.7, flat(0.93, 1))],
  brick: [0.96, courses(12, 4, 0.5, 5, 0.86, (g, x, y, w, h, r) => { flat(0.7, 1)(g, x, y, w, h, r); g.fillStyle = grey(0.62); for (let i = 0; i < 9; i++) g.fillRect(x + r() * w, y + r() * h, 1.5, 1.5); })],
  block: [1.6, courses(8, 4, 0.5, 4, 0.75, flat(0.88, 1))],
  concrete: [2.4, (g, n, r) => { g.fillStyle = grey(0.93); g.fillRect(0, 0, n, n); for (let i = 0; i < 40; i++) { const x = r() * n, y = r() * n, s = n * (0.05 + r() * 0.16); const c = g.createRadialGradient(x, y, 0, x, y, s); c.addColorStop(0, `rgba(${r() > 0.5 ? "255,255,255" : "90,90,90"},0.12)`); c.addColorStop(1, "rgba(128,128,128,0)"); g.fillStyle = c; g.fillRect(x - s, y - s, s * 2, s * 2); } speckle(g, n, r, 1500, 1.6, 0.78, 1); }],
  marble: [2, (g, n, r) => { g.fillStyle = grey(0.98); g.fillRect(0, 0, n, n); for (let i = 0; i < 16; i++) { g.strokeStyle = grey(0.6 + r() * 0.25); g.globalAlpha = 0.18 + r() * 0.25; g.lineWidth = 0.6 + r() * 2.4; let x = r() * n, y = -10; g.beginPath(); g.moveTo(x, y); while (y < n) { x += (r() - 0.35) * n * 0.12; y += n * 0.07; g.lineTo(x, y); } g.stroke(); } g.globalAlpha = 1; }],
  stone: [1.6, courses(5, 3, 0.4, 5, 0.6, (g, x, y, w, h, r) => { flat(0.78, 1)(g, x, y, w, h, r); g.fillStyle = grey(0.74); for (let i = 0; i < 26; i++) g.fillRect(x + r() * w, y + r() * h, 2, 1.5); })],
  terrazzo: [0.9, (g, n, r) => { g.fillStyle = grey(0.95); g.fillRect(0, 0, n, n); for (let i = 0; i < 420; i++) { g.fillStyle = grey(0.5 + r() * 0.5); g.beginPath(); g.ellipse(r() * n, r() * n, 1 + r() * n * 0.011, 1 + r() * n * 0.007, r() * 3, 0, 7); g.fill(); } }],
  carpet: [0.7, (g, n, r) => { g.fillStyle = grey(0.86); g.fillRect(0, 0, n, n); speckle(g, n, r, 9000, 1.8, 0.68, 1); }],
  fabric: [0.16, (g, n) => { g.fillStyle = grey(0.9); g.fillRect(0, 0, n, n); const s = n / 32; for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { g.fillStyle = grey((x + y) % 2 ? 0.82 : 0.98); g.fillRect(x * s + 0.5, y * s + 0.5, s - 1, s - 1); } }],
  leather: [0.5, (g, n, r) => { g.fillStyle = grey(0.92); g.fillRect(0, 0, n, n); g.strokeStyle = grey(0.76); g.globalAlpha = 0.4; for (let i = 0; i < 700; i++) { const x = r() * n, y = r() * n; g.beginPath(); g.arc(x, y, 2 + r() * 5, r() * 6, r() * 6 + 1.6); g.stroke(); } g.globalAlpha = 1; }],
  metal: [0.6, (g, n, r) => { g.fillStyle = grey(0.94); g.fillRect(0, 0, n, n); for (let i = 0; i < n; i++) { g.fillStyle = grey(0.86 + r() * 0.14); g.globalAlpha = 0.5; g.fillRect(0, i, n, 1); } g.globalAlpha = 1; }],
  grass: [1.4, (g, n, r) => { g.fillStyle = grey(0.8); g.fillRect(0, 0, n, n); for (let i = 0; i < 6000; i++) { g.strokeStyle = grey(0.55 + r() * 0.45); const x = r() * n, y = r() * n; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 4, y - 2 - r() * 5); g.stroke(); } }],
  gravel: [0.9, (g, n, r) => { g.fillStyle = grey(0.6); g.fillRect(0, 0, n, n); for (let i = 0; i < 1500; i++) { g.fillStyle = grey(0.66 + r() * 0.34); g.beginPath(); g.ellipse(r() * n, r() * n, 2 + r() * 4, 2 + r() * 3, r() * 3, 0, 7); g.fill(); } }],
  water: [3, (g, n, r) => { g.fillStyle = grey(0.88); g.fillRect(0, 0, n, n); g.strokeStyle = grey(1); g.globalAlpha = 0.3; for (let i = 0; i < 60; i++) { g.lineWidth = 1 + r() * 3; const x = r() * n, y = r() * n; g.beginPath(); g.ellipse(x, y, 12 + r() * 34, 5 + r() * 14, r() * 3, 0, 7); g.stroke(); } g.globalAlpha = 1; }],
};

function seeded(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export type TextureQuality = Settings["display"]["textures"];

const SLOT_LOOK: Record<Exclude<Slot, "main" | "accent" | "glass">, THREE.MeshStandardMaterialParameters> = {
  metal: { color: "#b9bfc1", roughness: 0.3, metalness: 0.85 },
  dark: { color: "#2d3133", roughness: 0.55, metalness: 0.2 },
  white: { color: "#f6f5f1", roughness: 0.55 },
  mirror: { color: "#dfe9ec", roughness: 0.03, metalness: 1 },
  water: { color: "#4aa3cf", roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.82 },
  leaf: { color: "#5f8a4a", roughness: 0.95 },
  trunk: { color: "#6d5039", roughness: 0.95 },
  soil: { color: "#4a392c", roughness: 1 },
  screen: { color: "#0d1417", roughness: 0.15, metalness: 0.4 },
  glow: { color: "#fff1cf", emissive: "#ffd98a", emissiveIntensity: 0.55, roughness: 0.7 },
  wood: { color: "#a77f55", roughness: 0.6 },
  paper: { color: "#e6e3dc", roughness: 0.35 },
};

/** Creates each distinct material once and keeps it for reuse. */
export class MaterialLibrary {
  private textures = new Map<string, THREE.CanvasTexture>();
  private materials = new Map<string, THREE.Material>();
  constructor(private quality: TextureQuality) {}

  setQuality(quality: TextureQuality): boolean {
    if (quality === this.quality) return false;
    this.dispose();
    this.quality = quality;
    return true;
  }

  dispose() {
    this.textures.forEach((t) => t.dispose());
    this.materials.forEach((m) => m.dispose());
    this.textures.clear();
    this.materials.clear();
  }

  private texture(key: TextureKey): THREE.CanvasTexture | null {
    if (this.quality === "off" || key === "plain") return null;
    let t = this.textures.get(key);
    if (!t) {
      const n = this.quality === "high" ? 1024 : 512;
      const [size, paint] = PAINTS[key];
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = n;
      const g = canvas.getContext("2d")!;
      // Paint at one resolution, so detail looks the same at both qualities
      g.scale(n / 512, n / 512);
      paint(g, 512, seeded(key.length * 131 + key.charCodeAt(0)));
      t = new THREE.CanvasTexture(canvas);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1 / size, 1 / size);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = this.quality === "high" ? 8 : 4;
      this.textures.set(key, t);
    }
    return t;
  }

  private get(key: string, make: () => THREE.Material): THREE.Material {
    let m = this.materials.get(key);
    if (!m) {
      m = make();
      this.materials.set(key, m);
    }
    return m;
  }

  finish(f: Finish): THREE.Material {
    return this.get(`f|${f.material}|${f.color}|${f.texture}|${f.surface}|${f.opacity}`, () => {
      const base = materialOf(f.material);
      const map = this.texture(textureOf(f));
      const roughness = { auto: base.roughness, matte: 0.95, satin: 0.45, gloss: 0.08 }[f.surface];
      const opacity = f.material === "glass-wall" ? Math.min(f.opacity, 0.32) : f.opacity;
      return new THREE.MeshStandardMaterial({
        color: colorOf(f), roughness, metalness: base.metalness ?? 0, map,
        ...(this.quality === "high" && map ? { bumpMap: map, bumpScale: 0.6 } : {}),
        transparent: opacity < 1, opacity, depthWrite: opacity > 0.6,
      });
    });
  }

  /** Second color of an object, with the feel of its main material. */
  accent(color: string, main: Finish): THREE.Material {
    return this.get(`a|${color}|${main.material}|${main.opacity}`, () => {
      const base = materialOf(main.material);
      return new THREE.MeshStandardMaterial({
        color, roughness: base.roughness, metalness: base.metalness ?? 0, map: this.texture(base.texture),
        transparent: main.opacity < 1, opacity: main.opacity,
      });
    });
  }

  plain(color: string, roughness = 0.6, metalness = 0): THREE.Material {
    return this.get(`p|${color}|${roughness}|${metalness}`, () => new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  }

  glass(kind: Opening["glass"] = "clear", opacity = 0.25): THREE.Material {
    return this.get(`g|${kind}|${opacity}`, () => new THREE.MeshStandardMaterial({
      color: GLASS_COLOR[kind], transparent: true, depthWrite: false, side: THREE.DoubleSide,
      opacity: kind === "frosted" ? Math.max(0.6, opacity) : kind === "clear" ? opacity : Math.max(0.35, opacity),
      roughness: kind === "frosted" ? 0.9 : 0.04, metalness: kind === "reflective" ? 0.75 : 0.1,
    }));
  }

  slot(slot: Slot, lit: boolean): THREE.Material {
    if (slot === "glass") return this.glass();
    if (slot === "main" || slot === "accent") return this.plain("#cccccc");
    return this.get(`s|${slot}|${slot === "glow" && lit}`, () => {
      const m = new THREE.MeshStandardMaterial(SLOT_LOOK[slot]);
      if (slot === "glow" && lit) m.emissiveIntensity = 2.2;
      if (slot === "wood") m.map = this.texture("wood");
      if (slot === "water") m.map = this.texture("water");
      return m;
    });
  }
}

