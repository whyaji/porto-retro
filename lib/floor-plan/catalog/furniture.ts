import type { Item, ParamValue } from "../model/schema";
import { finish } from "./materials";

export type CategoryId =
  | "living" | "bedroom" | "kitchen" | "bathroom" | "dining" | "office" | "outdoor" | "architecture"
  | "electrical" | "plumbing";

export const CATEGORIES: { id: CategoryId; name: string }[] = [
  { id: "living", name: "Living room" },
  { id: "bedroom", name: "Bedroom" },
  { id: "kitchen", name: "Kitchen" },
  { id: "bathroom", name: "Bathroom" },
  { id: "dining", name: "Dining room" },
  { id: "office", name: "Office" },
  { id: "outdoor", name: "Outdoor and garden" },
  { id: "architecture", name: "Architectural elements" },
  { id: "electrical", name: "Electrical" },
  { id: "plumbing", name: "Plumbing" },
];

export const STYLES: [string, string][] = [
  ["modern", "Modern"], ["scandinavian", "Scandinavian"], ["classic", "Classic"], ["industrial", "Industrial"],
];

export interface CatalogItem {
  id: string;
  name: string;
  category: CategoryId;
  shape: string;
  w: number;
  d: number;
  h: number;
  /** Height above the floor. "ceiling" hangs it from the ceiling. */
  z?: number | "ceiling";
  material?: string;
  color?: string;
  accent?: string;
  /** Takes its colors from the chosen furniture style. */
  styled?: "wood" | "soft";
  /** Turns its back to the nearest wall when placed. */
  wall?: boolean;
  params?: Record<string, ParamValue>;
  /** Saved by the user from the inspector. */
  saved?: Pick<Item, "style" | "finish" | "scale">;
}

type Row = [id: string, name: string, shape: string, w: number, d: number, h: number, extra?: Partial<CatalogItem>];

const soft = { styled: "soft" as const };
const wood = { styled: "wood" as const };
const back = { wall: true };
const white = { material: "ceramic", accent: "#dfe5e4", wall: true };
const steel = { material: "steel", wall: true };
const lacquer = { material: "lacquer", accent: "#e3dfd6", wall: true };

const ROWS: Record<CategoryId, Row[]> = {
  living: [
    ["sofa-1", "Sofa, 1 seat", "sofa", 950, 900, 820, { ...soft, ...back, params: { seats: 1 } }],
    ["sofa-2", "Sofa, 2 seats", "sofa", 1600, 900, 820, { ...soft, ...back, params: { seats: 2 } }],
    ["sofa-3", "Sofa, 3 seats", "sofa", 2200, 920, 820, { ...soft, ...back, params: { seats: 3 } }],
    ["sofa-l", "L-shaped sofa", "cornerSofa", 2700, 1700, 820, { ...soft, ...back, params: { seats: 2 } }],
    ["armchair", "Armchair", "sofa", 800, 820, 850, { ...soft, params: { seats: 1 } }],
    ["ottoman", "Ottoman", "bench", 700, 500, 420, soft],
    ["coffee-table", "Coffee table", "table", 1100, 600, 400, { ...wood, params: { shelf: true } }],
    ["coffee-table-round", "Round coffee table", "table", 800, 800, 400, { ...wood, params: { round: true } }],
    ["side-table", "Side table", "table", 450, 450, 550, { ...wood, params: { round: true } }],
    ["tv-cabinet", "TV cabinet", "cabinet", 1800, 420, 480, { ...wood, ...back, params: { doors: 4 } }],
    ["tv-55", "Television 55 in", "tv", 1230, 260, 760, { ...back, z: 480, params: { stand: true } }],
    ["tv-wall", "Wall-mounted television", "tv", 1450, 60, 830, { ...back, z: 900, params: { stand: false } }],
    ["bookshelf", "Bookshelf", "shelf", 900, 320, 2000, { ...wood, ...back }],
    ["bookshelf-low", "Low bookshelf", "shelf", 1400, 320, 900, { ...wood, ...back, params: { shelves: 2 } }],
    ["floor-lamp", "Floor lamp", "lamp", 420, 420, 1600, { material: "black-steel", accent: "#f3e3bd" }],
    ["rug", "Rug", "rug", 2400, 1700, 8, { material: "fabric", color: "#c9b79c", accent: "#e7dfd0" }],
    ["rug-round", "Round rug", "rug", 2000, 2000, 8, { material: "fabric", color: "#b7a793", accent: "#e6ddcf", params: { round: true } }],
    ["plant", "Potted plant", "plant", 700, 700, 1400, { material: "ceramic", color: "#d9d4c8" }],
    ["plant-small", "Small plant", "plant", 400, 400, 650, { material: "ceramic", color: "#b5694c" }],
  ],
  bedroom: [
    ["bed-single", "Single bed", "bed", 1000, 2050, 520, { ...wood, ...back, accent: "#a9b7bd", params: { pillows: 1 } }],
    ["bed-double", "Double bed", "bed", 1400, 2050, 520, { ...wood, ...back, accent: "#b8b09e", params: { pillows: 2 } }],
    ["bed-queen", "Queen bed", "bed", 1650, 2100, 540, { ...wood, ...back, accent: "#8fa39b", params: { pillows: 2 } }],
    ["bed-king", "King bed", "bed", 1950, 2150, 560, { ...wood, ...back, accent: "#7e8b96", params: { pillows: 2, headboard: 1200 } }],
    ["bed-bunk", "Bunk bed", "bunk", 1050, 2050, 1750, { ...wood, ...back, accent: "#9fb4c2" }],
    ["wardrobe-2", "Wardrobe, 2 doors", "cabinet", 1000, 600, 2200, { ...wood, ...back, params: { doors: 2, rail: true } }],
    ["wardrobe-4", "Wardrobe, 4 doors", "cabinet", 2000, 600, 2200, { ...wood, ...back, params: { doors: 4, rail: true } }],
    ["bedside", "Bedside table", "cabinet", 480, 400, 520, { ...wood, ...back, params: { doors: 0, drawers: 2 } }],
    ["dresser", "Chest of drawers", "cabinet", 1000, 480, 850, { ...wood, ...back, params: { doors: 0, drawers: 4 } }],
    ["dressing-table", "Dressing table", "desk", 1100, 450, 760, { ...wood, ...back, params: { drawers: 2 } }],
    ["bedroom-bench", "Bedroom bench", "bench", 1300, 420, 450, soft],
    ["study-desk", "Study desk", "desk", 1200, 600, 750, { ...wood, ...back, params: { drawers: 3 } }],
    ["bedroom-chair", "Chair", "chair", 450, 480, 850, wood],
  ],
  kitchen: [
    ["base-cabinet-60", "Lower cabinet 60", "counter", 600, 600, 900, { ...lacquer, params: { doors: 1 } }],
    ["base-cabinet-120", "Lower cabinet 120", "counter", 1200, 600, 900, { ...lacquer, params: { doors: 2, drawers: 2 } }],
    ["countertop", "Countertop run", "counter", 2400, 600, 900, { ...lacquer, params: { doors: 4 } }],
    ["corner-cabinet", "Corner cabinet", "counter", 900, 900, 900, { ...lacquer, params: { doors: 1 } }],
    ["upper-cabinet-60", "Upper cabinet 60", "cabinet", 600, 350, 720, { ...lacquer, z: 1450, params: { doors: 1, hanging: true } }],
    ["upper-cabinet-120", "Upper cabinet 120", "cabinet", 1200, 350, 720, { ...lacquer, z: 1450, params: { doors: 2, hanging: true } }],
    ["tall-cabinet", "Tall kitchen cabinet", "cabinet", 600, 600, 2200, { ...lacquer, params: { doors: 1 } }],
    ["island", "Kitchen island", "counter", 2000, 1000, 920, { material: "walnut", accent: "#8a6245", params: { doors: 3, overhang: 300 } }],
    ["fridge", "Refrigerator", "fridge", 700, 700, 1800, { ...steel, params: { doors: 2 } }],
    ["fridge-wide", "Side-by-side refrigerator", "fridge", 910, 750, 1800, { ...steel, params: { doors: 4 } }],
    ["stove", "Stove with oven", "stove", 600, 600, 900, { ...steel, params: { oven: true } }],
    ["cooktop", "Built-in cooktop", "stove", 600, 520, 60, { material: "black-steel", wall: true, z: 900, params: { oven: false } }],
    ["oven", "Built-in oven", "oven", 600, 560, 600, steel],
    ["microwave", "Microwave", "microwave", 500, 380, 300, { ...steel, z: 900 }],
    ["kitchen-sink", "Kitchen sink", "kitchenSink", 800, 600, 900, { ...lacquer, params: { bowls: 1, doors: 2 } }],
    ["kitchen-sink-double", "Double-bowl sink", "kitchenSink", 1200, 600, 900, { ...lacquer, params: { bowls: 2, doors: 2 } }],
    ["dishwasher", "Dishwasher", "dishwasher", 600, 600, 850, steel],
    ["kitchen-table", "Kitchen dining table", "table", 1200, 750, 750, wood],
    ["kitchen-chair", "Kitchen dining chair", "chair", 440, 470, 850, wood],
  ],
  bathroom: [
    ["toilet", "Toilet", "toilet", 380, 700, 780, white],
    ["washbasin", "Washbasin", "basin", 550, 450, 850, { ...white, params: { pedestal: true } }],
    ["washbasin-wall", "Wall-hung washbasin", "basin", 600, 460, 180, { ...white, z: 700, params: { pedestal: false } }],
    ["vanity", "Vanity cabinet", "vanity", 900, 500, 920, { material: "oak", accent: "#d3b083", wall: true, params: { doors: 2 } }],
    ["vanity-double", "Double vanity", "vanity", 1500, 500, 920, { material: "oak", accent: "#d3b083", wall: true, params: { doors: 4, basins: 2 } }],
    ["bathtub", "Bathtub", "bathtub", 1700, 750, 580, white],
    ["bathtub-free", "Freestanding bathtub", "bathtub", 1700, 800, 600, { ...white, wall: false, params: { freestanding: true } }],
    ["shower", "Shower enclosure", "shower", 900, 900, 2100, { ...white, params: { sides: "corner" } }],
    ["shower-walk-in", "Walk-in shower", "shower", 1400, 900, 2100, { ...white, params: { sides: "front" } }],
    ["shower-head", "Shower head", "showerHead", 220, 380, 100, { ...steel, z: 2050 }],
    ["bath-mirror", "Bathroom mirror", "mirror", 800, 30, 900, { material: "aluminium", wall: true, z: 1100 }],
    ["bath-mirror-round", "Round mirror", "mirror", 700, 30, 700, { material: "black-steel", wall: true, z: 1200, params: { round: true } }],
    ["towel-rack", "Towel rack", "towelRack", 600, 120, 700, { ...steel, z: 900, accent: "#c7b299" }],
    ["bath-cabinet", "Bathroom cabinet", "cabinet", 400, 350, 1600, { material: "lacquer", accent: "#e9e6df", wall: true, params: { doors: 1, drawers: 1 } }],
  ],
  dining: [
    ["dining-set-4", "Dining set, 4 seats", "tableSet", 1860, 1460, 750, { ...wood, params: { seats: 4 } }],
    ["dining-set-6", "Dining set, 6 seats", "tableSet", 2260, 1560, 750, { ...wood, params: { seats: 6 } }],
    ["dining-set-8", "Dining set, 8 seats", "tableSet", 2860, 1660, 750, { ...wood, params: { seats: 8 } }],
    ["dining-set-round", "Round dining set", "tableSet", 1860, 1860, 750, { ...wood, params: { seats: 5, round: true } }],
    ["dining-table-4", "Dining table 120 × 80", "table", 1200, 800, 750, wood],
    ["dining-table-6", "Dining table 160 × 90", "table", 1600, 900, 750, wood],
    ["dining-table-8", "Dining table 220 × 100", "table", 2200, 1000, 750, wood],
    ["dining-table-round", "Round dining table", "table", 1200, 1200, 750, { ...wood, params: { round: true } }],
    ["dining-chair", "Dining chair", "chair", 450, 490, 900, wood],
    ["dining-chair-soft", "Upholstered chair", "chair", 500, 520, 880, soft],
    ["bar-stool", "Bar stool", "stool", 380, 380, 750, wood],
    ["sideboard", "Sideboard", "cabinet", 1600, 450, 800, { ...wood, ...back, params: { doors: 4 } }],
    ["display-cabinet", "Display cabinet", "cabinet", 1000, 420, 1950, { ...wood, ...back, params: { doors: 2, glass: true } }],
  ],
  office: [
    ["office-desk", "Office desk", "desk", 1400, 700, 750, { ...wood, params: { drawers: 3 } }],
    ["executive-desk", "Executive desk", "desk", 2000, 900, 760, { material: "walnut", accent: "#6b4830", params: { drawers: 4, panel: true } }],
    ["office-chair", "Office chair", "officeChair", 650, 650, 1150, { material: "fabric", color: "#3d4447" }],
    ["executive-chair", "Executive chair", "officeChair", 720, 720, 1280, { material: "leather", color: "#3a2e28" }],
    ["meeting-table-6", "Meeting table, 6 seats", "tableSet", 2660, 1760, 750, { ...wood, params: { seats: 6 } }],
    ["meeting-table-12", "Meeting table, 12 seats", "tableSet", 4260, 1960, 750, { ...wood, params: { seats: 12 } }],
    ["filing-cabinet", "Filing cabinet", "cabinet", 460, 620, 1320, { material: "steel", accent: "#cdd1d2", wall: true, params: { doors: 0, drawers: 4 } }],
    ["computer", "Computer", "computer", 900, 480, 480, { material: "lacquer", color: "#3a3f42", z: 750 }],
    ["monitor", "Monitor", "monitor", 620, 200, 480, { z: 750 }],
    ["office-shelf", "Office bookshelf", "shelf", 1200, 350, 2000, { ...wood, ...back }],
  ],
  outdoor: [
    ["outdoor-sofa", "Outdoor sofa", "sofa", 1900, 850, 750, { material: "teak", accent: "#e5e0d3", params: { seats: 2 } }],
    ["garden-table", "Garden table", "table", 1500, 900, 740, { material: "teak" }],
    ["garden-set", "Garden dining set", "tableSet", 2160, 1560, 740, { material: "teak", accent: "#b88a58", params: { seats: 4 } }],
    ["outdoor-chair", "Outdoor chair", "chair", 550, 560, 850, { material: "teak" }],
    ["lounger", "Sun lounger", "bench", 700, 1950, 380, { material: "fabric", color: "#e8e4d8" }],
    ["pool", "Swimming pool", "pool", 8000, 4000, 700, { material: "stone" }],
    ["garden-plant", "Garden plant", "plant", 800, 800, 900, { material: "stone", color: "#9b948a" }],
    ["hedge", "Hedge", "hedge", 2000, 500, 1000, {}],
    ["tree", "Tree", "tree", 3500, 3500, 5500, { params: { kind: "broadleaf" } }],
    ["tree-conifer", "Conifer", "tree", 2200, 2200, 6000, { params: { kind: "conifer" } }],
    ["tree-palm", "Palm tree", "tree", 3200, 3200, 6000, { params: { kind: "palm" } }],
    ["pergola", "Pergola", "pergola", 3600, 3000, 2600, { material: "teak" }],
    ["garden-light", "Garden light", "gardenLight", 160, 160, 700, { material: "black-steel", accent: "#f6d98a" }],
    ["parking", "Car parking space", "parking", 2500, 5000, 1500, { material: "lacquer", color: "#8c999c", accent: "#b13a32" }],
    ["parking-empty", "Empty parking space", "parking", 2500, 5000, 10, { params: { car: false } }],
  ],
  architecture: [
    ["stair-straight", "Straight staircase", "stair", 1000, 4200, 3200, { material: "oak", params: { kind: "straight", steps: 16 } }],
    ["stair-l", "L-shaped staircase", "stair", 2400, 2600, 3200, { material: "oak", params: { kind: "l", steps: 17 } }],
    ["stair-u", "U-shaped staircase", "stair", 2200, 2900, 3200, { material: "oak", params: { kind: "u", steps: 18 } }],
    ["stair-spiral", "Spiral staircase", "stair", 1800, 1800, 3200, { material: "oak", params: { kind: "spiral", steps: 15 } }],
    ["railing", "Railing", "railing", 2000, 50, 1000, { material: "black-steel", params: { infill: "bars" } }],
    ["railing-glass", "Glass railing", "railing", 2000, 50, 1000, { material: "steel", params: { infill: "glass" } }],
    ["column-square", "Square column", "column", 300, 300, 2800, { material: "concrete" }],
    ["column-round", "Round column", "column", 300, 300, 2800, { material: "concrete", params: { round: true } }],
    ["pillar", "Classical pillar", "column", 420, 420, 2800, { material: "stone", color: "#ddd8cd", params: { round: true, capital: true } }],
    ["elevator", "Elevator", "elevator", 1800, 1900, 2800, { material: "concrete", wall: true }],
    ["built-in", "Built-in cabinet", "cabinet", 2400, 600, 2700, { ...lacquer, params: { doors: 5 } }],
    ["divider-slat", "Slatted room divider", "divider", 1800, 80, 2400, { material: "oak", params: { slats: 14 } }],
    ["divider-solid", "Solid room divider", "divider", 1600, 60, 1800, { material: "lacquer", params: { solid: true } }],
    ["fireplace", "Fireplace", "fireplace", 1400, 450, 1150, { material: "stone", accent: "#7a5539", wall: true }],
    ["balcony", "Balcony", "balcony", 3000, 1300, 1150, { material: "concrete", wall: true }],
    ["skylight", "Skylight", "skylight", 1200, 1200, 200, { material: "aluminium", color: "#4a4f52", z: "ceiling" }],
    ["object", "Custom box", "block", 1000, 1000, 1000, { material: "lacquer" }],
  ],
  electrical: [
    ["ceiling-light", "Ceiling light", "ceilingLight", 450, 450, 110, { material: "aluminium", accent: "#f6e6b8", z: "ceiling" }],
    ["pendant", "Pendant light", "pendant", 420, 420, 900, { material: "black-steel", accent: "#f6e6b8", z: "ceiling" }],
    ["downlight", "Recessed downlight", "ceilingLight", 120, 120, 40, { material: "aluminium", accent: "#f6e6b8", z: "ceiling" }],
    ["ceiling-fan", "Ceiling fan", "fan", 1300, 1300, 400, { material: "walnut", z: "ceiling", params: { blades: 4 } }],
    ["outlet", "Power outlet", "outlet", 200, 100, 90, { wall: true, z: 300, params: { sockets: 2 } }],
    ["switch", "Light switch", "lightSwitch", 160, 100, 90, { wall: true, z: 1200 }],
    ["breaker", "Distribution board", "breaker", 400, 120, 550, { material: "steel", wall: true, z: 1400 }],
    ["air-conditioner", "Air conditioner", "airCon", 850, 220, 300, { material: "lacquer", wall: true, z: 2300 }],
  ],
  plumbing: [
    ["washer", "Washing machine", "washer", 600, 600, 850, { ...lacquer }],
    ["water-heater", "Water heater", "waterHeater", 450, 450, 900, { material: "lacquer", wall: true, z: 1500 }],
    ["floor-drain", "Floor drain", "drain", 150, 150, 6, { material: "steel" }],
    ["wall-tap", "Wall tap", "wallTap", 120, 160, 160, { ...steel, z: 550 }],
    ["utility-sink", "Utility sink", "kitchenSink", 600, 500, 850, { ...steel, params: { bowls: 1, cabinet: false, doors: 1 } }],
    ["water-tank", "Water tank", "waterTank", 1100, 1100, 1400, { material: "lacquer", color: "#e08b3c" }],
  ],
};

export const CATALOG: CatalogItem[] = CATEGORIES.flatMap(({ id }) =>
  ROWS[id].map(([key, name, shape, w, d, h, extra]) => ({ id: key, name, category: id, shape, w, d, h, ...extra })),
);

const byId = new Map(CATALOG.map((c) => [c.id, c]));
export const catalogItem = (id: string): CatalogItem | undefined => byId.get(id);

const PALETTES: Record<string, { wood: string; softColor: string; softAccent: string; woodAccent: string }> = {
  modern: { wood: "walnut", softColor: "#77827e", softAccent: "#8f9a95", woodAccent: "#8a6448" },
  scandinavian: { wood: "ash", softColor: "#cfc9bc", softAccent: "#e4dfd3", woodAccent: "#ead9bb" },
  classic: { wood: "teak", softColor: "#8c4f45", softAccent: "#a7685c", woodAccent: "#b98650" },
  industrial: { wood: "oak", softColor: "#7b5138", softAccent: "#8f6146", woodAccent: "#a98457" },
};

/** Finish and accent of a catalog object in a furniture style. */
export function styledLook(item: CatalogItem, style: string): Pick<Item, "finish" | "accent"> {
  const p = PALETTES[style] ?? PALETTES.modern;
  if (item.styled === "soft") {
    const material = style === "industrial" ? "leather" : "fabric";
    return { finish: finish(material, p.softColor), accent: p.softAccent };
  }
  if (item.styled === "wood") return { finish: finish(p.wood), accent: item.accent ?? p.woodAccent };
  return {
    finish: finish(item.material ?? "lacquer", item.color ?? null),
    accent: item.accent ?? "#cfd4d1",
  };
}

/** Plan and 3D names of the layer an object belongs to by default. */
export function layerFor(item: Pick<CatalogItem, "category" | "id" | "shape">): string {
  if (item.category === "electrical") return "electrical";
  if (item.category === "plumbing") return "plumbing";
  if (item.shape === "skylight") return "windows";
  if (["stair", "column", "elevator", "balcony", "railing"].includes(item.shape)) return "structural";
  return "furniture";
}
