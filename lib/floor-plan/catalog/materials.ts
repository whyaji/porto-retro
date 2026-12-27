import type { Finish } from "../model/schema";

export type TextureKey =
  | "plain" | "plaster" | "wood" | "planks" | "herringbone" | "tile" | "tileLarge" | "subway" | "brick"
  | "concrete" | "block" | "marble" | "stone" | "terrazzo" | "carpet" | "fabric" | "leather" | "metal"
  | "grass" | "gravel" | "decking" | "water";

export interface Material {
  id: string;
  name: string;
  texture: TextureKey;
  color: string;
  roughness: number;
  metalness?: number;
  use: ("wall" | "floor" | "ceiling" | "object" | "joinery")[];
}

export const MATERIALS: Material[] = [
  { id: "paint", name: "Painted plaster", texture: "plaster", color: "#f1efe9", roughness: 0.92, use: ["wall", "ceiling", "object", "joinery"] },
  { id: "gypsum", name: "Gypsum board", texture: "plain", color: "#f6f5f2", roughness: 0.95, use: ["wall", "ceiling"] },
  { id: "brick", name: "Red brick", texture: "brick", color: "#a65a45", roughness: 0.95, use: ["wall"] },
  { id: "white-brick", name: "White brick", texture: "brick", color: "#e6e2da", roughness: 0.95, use: ["wall"] },
  { id: "concrete", name: "Exposed concrete", texture: "concrete", color: "#b4b3af", roughness: 0.9, use: ["wall", "floor", "ceiling", "object"] },
  { id: "block", name: "Concrete block", texture: "block", color: "#b9b7b0", roughness: 0.95, use: ["wall"] },
  { id: "stone", name: "Natural stone", texture: "stone", color: "#a9a294", roughness: 0.9, use: ["wall", "floor", "object"] },
  { id: "timber", name: "Timber cladding", texture: "planks", color: "#b1835a", roughness: 0.75, use: ["wall", "ceiling"] },
  { id: "wall-tile", name: "Subway tile", texture: "subway", color: "#eef0ee", roughness: 0.25, use: ["wall"] },
  { id: "glass-wall", name: "Glass", texture: "plain", color: "#cfe3e4", roughness: 0.05, use: ["wall", "object"] },
  { id: "oak", name: "Oak", texture: "wood", color: "#c9a272", roughness: 0.6, use: ["object", "joinery"] },
  { id: "walnut", name: "Walnut", texture: "wood", color: "#7a5539", roughness: 0.55, use: ["object", "joinery"] },
  { id: "teak", name: "Teak", texture: "wood", color: "#a8703e", roughness: 0.6, use: ["object", "joinery"] },
  { id: "ash", name: "Light ash", texture: "wood", color: "#dcc6a2", roughness: 0.6, use: ["object", "joinery"] },
  { id: "lacquer", name: "Lacquered panel", texture: "plain", color: "#f4f3ef", roughness: 0.35, use: ["object", "joinery"] },
  { id: "fabric", name: "Woven fabric", texture: "fabric", color: "#8c9691", roughness: 1, use: ["object"] },
  { id: "leather", name: "Leather", texture: "leather", color: "#8a5a3b", roughness: 0.5, use: ["object"] },
  { id: "steel", name: "Brushed steel", texture: "metal", color: "#c3c7c9", roughness: 0.35, metalness: 0.85, use: ["object", "joinery"] },
  { id: "black-steel", name: "Black steel", texture: "metal", color: "#2e3133", roughness: 0.5, metalness: 0.6, use: ["object", "joinery"] },
  { id: "aluminium", name: "Aluminium", texture: "plain", color: "#d3d6d7", roughness: 0.4, metalness: 0.7, use: ["object", "joinery"] },
  { id: "upvc", name: "uPVC", texture: "plain", color: "#f7f7f5", roughness: 0.45, use: ["joinery"] },
  { id: "ceramic", name: "Glazed ceramic", texture: "plain", color: "#fbfbf9", roughness: 0.12, use: ["object"] },
  { id: "marble", name: "Marble", texture: "marble", color: "#ecebe7", roughness: 0.2, use: ["floor", "wall", "object"] },
  { id: "oak-floor", name: "Oak planks", texture: "planks", color: "#c8a27a", roughness: 0.55, use: ["floor"] },
  { id: "walnut-floor", name: "Walnut planks", texture: "planks", color: "#80593c", roughness: 0.5, use: ["floor"] },
  { id: "herringbone", name: "Oak herringbone", texture: "herringbone", color: "#c39a6b", roughness: 0.5, use: ["floor"] },
  { id: "tile-white", name: "White tile 60 × 60", texture: "tileLarge", color: "#eceae5", roughness: 0.2, use: ["floor"] },
  { id: "tile-grey", name: "Grey tile 60 × 60", texture: "tileLarge", color: "#b3b5b3", roughness: 0.3, use: ["floor"] },
  { id: "tile-small", name: "Mosaic tile 20 × 20", texture: "tile", color: "#cfdcd8", roughness: 0.3, use: ["floor", "wall"] },
  { id: "terrazzo", name: "Terrazzo", texture: "terrazzo", color: "#dedad1", roughness: 0.25, use: ["floor"] },
  { id: "carpet", name: "Carpet", texture: "carpet", color: "#a9a7a0", roughness: 1, use: ["floor"] },
  { id: "decking", name: "Timber decking", texture: "decking", color: "#9b6f49", roughness: 0.8, use: ["floor"] },
  { id: "paving", name: "Stone paving", texture: "stone", color: "#c0bab0", roughness: 0.95, use: ["floor"] },
  { id: "grass", name: "Grass", texture: "grass", color: "#7f9f5c", roughness: 1, use: ["floor"] },
  { id: "gravel", name: "Gravel", texture: "gravel", color: "#bdb6a8", roughness: 1, use: ["floor"] },
  { id: "acoustic", name: "Acoustic panel", texture: "tileLarge", color: "#f0f0ed", roughness: 1, use: ["ceiling"] },
];

export const TEXTURES: [string, string][] = [
  ["auto", "Match material"], ["plain", "None"], ["plaster", "Plaster"], ["wood", "Wood grain"],
  ["planks", "Planks"], ["herringbone", "Herringbone"], ["tile", "Small tile"], ["tileLarge", "Large tile"],
  ["subway", "Subway tile"], ["brick", "Brick"], ["block", "Block"], ["concrete", "Concrete"],
  ["marble", "Marble"], ["stone", "Stone"], ["terrazzo", "Terrazzo"], ["carpet", "Carpet"],
  ["fabric", "Fabric"], ["leather", "Leather"], ["metal", "Brushed metal"], ["decking", "Decking"],
  ["grass", "Grass"], ["gravel", "Gravel"],
];

const byId = new Map(MATERIALS.map((m) => [m.id, m]));
export const materialOf = (id: string): Material => byId.get(id) ?? MATERIALS[0];
export const colorOf = (f: Finish): string => f.color ?? materialOf(f.material).color;
export const textureOf = (f: Finish): TextureKey =>
  f.texture === "auto" ? materialOf(f.material).texture : (f.texture as TextureKey);

export const finish = (material: string, color: string | null = null, opacity = 1): Finish => ({
  material, color, texture: "auto", surface: "auto", opacity,
});

export const CONSTRUCTIONS: [string, string][] = [
  ["brick", "Brick masonry"], ["light-block", "Lightweight block"], ["concrete", "Reinforced concrete"],
  ["timber-frame", "Timber frame"], ["steel-stud", "Steel stud partition"], ["glass", "Glazed partition"],
];

export interface WallPreset {
  id: string;
  name: string;
  thickness: number;
  kind: "exterior" | "interior";
  construction: string;
  material: string;
}

export const WALL_PRESETS: WallPreset[] = [
  { id: "ext-brick", name: "Exterior brick", thickness: 200, kind: "exterior", construction: "brick", material: "paint" },
  { id: "ext-double", name: "Double brick", thickness: 250, kind: "exterior", construction: "brick", material: "brick" },
  { id: "ext-block", name: "Lightweight block", thickness: 150, kind: "exterior", construction: "light-block", material: "paint" },
  { id: "ext-concrete", name: "Concrete wall", thickness: 200, kind: "exterior", construction: "concrete", material: "concrete" },
  { id: "int-brick", name: "Interior brick", thickness: 120, kind: "interior", construction: "brick", material: "paint" },
  { id: "int-stud", name: "Stud partition", thickness: 100, kind: "interior", construction: "steel-stud", material: "gypsum" },
  { id: "int-timber", name: "Timber frame", thickness: 90, kind: "interior", construction: "timber-frame", material: "timber" },
  { id: "int-glass", name: "Glazed partition", thickness: 60, kind: "interior", construction: "glass", material: "glass-wall" },
];

export interface RoomCategory {
  id: string;
  name: string;
  color: string;
  /** Stronger color for layout mode and the distribution charts. */
  block: string;
  floor: string;
}

export const ROOM_CATEGORIES: RoomCategory[] = [
  { id: "living", name: "Living room", color: "#f3e6cf", block: "#e9b04e", floor: "oak-floor" },
  { id: "bedroom", name: "Bedroom", color: "#dfe7ef", block: "#7fb0e0", floor: "oak-floor" },
  { id: "master", name: "Master bedroom", color: "#d3dfec", block: "#4c78c4", floor: "walnut-floor" },
  { id: "bathroom", name: "Bathroom", color: "#cfe6e4", block: "#4fb8ad", floor: "tile-small" },
  { id: "kitchen", name: "Kitchen", color: "#f4dcc8", block: "#e98350", floor: "tile-grey" },
  { id: "dining", name: "Dining room", color: "#f2ddd6", block: "#d97fb0", floor: "oak-floor" },
  { id: "laundry", name: "Laundry room", color: "#dbe3e6", block: "#9a8fd0", floor: "tile-small" },
  { id: "storage", name: "Storage room", color: "#e2dfd8", block: "#b39a78", floor: "concrete" },
  { id: "office", name: "Office", color: "#dce5d6", block: "#9dbb4a", floor: "herringbone" },
  { id: "garage", name: "Garage", color: "#dcdcdb", block: "#9aa1a4", floor: "concrete" },
  { id: "hallway", name: "Hallway", color: "#ece8df", block: "#cdbb8a", floor: "tile-white" },
  { id: "balcony", name: "Balcony", color: "#d9e6d3", block: "#7fbf6a", floor: "decking" },
  { id: "terrace", name: "Terrace", color: "#d5e3c9", block: "#5fa35a", floor: "paving" },
  { id: "custom", name: "Custom room", color: "#eceae5", block: "#b9b5ab", floor: "tile-white" },
];
const roomById = new Map(ROOM_CATEGORIES.map((c) => [c.id, c]));
export const roomCategory = (id: string): RoomCategory => roomById.get(id) ?? ROOM_CATEGORIES[13];
