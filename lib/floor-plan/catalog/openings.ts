import type { Opening } from "../model/schema";

export interface OpeningType {
  id: string;
  kind: "door" | "window";
  name: string;
  width: number;
  height: number;
  sill?: number;
  /** Values that differ from the common door or window defaults. */
  set?: Partial<Pick<Opening,
    "swing" | "panels" | "leaf" | "frame" | "depth" | "operable" | "hardware" | "glass" | "glassOpacity" | "frameColor" | "frameMaterial" | "open">> & {
    material?: string;
    color?: string;
  };
}

export const OPENING_TYPES: OpeningType[] = [
  { id: "single", kind: "door", name: "Single swing door", width: 900, height: 2100 },
  { id: "double", kind: "door", name: "Double swing door", width: 1600, height: 2100, set: { panels: 2 } },
  { id: "sliding", kind: "door", name: "Sliding door", width: 1800, height: 2200, set: { panels: 2, hardware: "pull", material: "aluminium", color: "#4a4f52", frameColor: "#4a4f52", frameMaterial: "aluminium" } },
  { id: "pocket", kind: "door", name: "Pocket door", width: 800, height: 2100, set: { hardware: "pull" } },
  { id: "folding", kind: "door", name: "Folding door", width: 2400, height: 2200, set: { panels: 4, material: "aluminium", color: "#4a4f52", frameColor: "#4a4f52", frameMaterial: "aluminium" } },
  { id: "french", kind: "door", name: "French door", width: 1500, height: 2200, set: { panels: 2, material: "lacquer", color: "#f4f3ef", frameColor: "#f4f3ef" } },
  { id: "pivot", kind: "door", name: "Pivot door", width: 1200, height: 2400, set: { hardware: "bar", material: "walnut" } },
  { id: "garage", kind: "door", name: "Garage door", width: 2700, height: 2300, set: { panels: 5, swing: 90, hardware: "none", material: "steel", color: "#c9ccca", frameColor: "#8d9292" } },
  { id: "entrance", kind: "door", name: "Main entrance door", width: 1300, height: 2300, set: { hardware: "bar", leaf: 55, material: "teak" } },
  { id: "bathroom", kind: "door", name: "Bathroom door", width: 750, height: 2050, set: { hardware: "knob", material: "lacquer", color: "#eceae4" } },
  { id: "glass", kind: "door", name: "Glass door", width: 900, height: 2200, set: { hardware: "bar", leaf: 12, frame: 30, material: "glass-wall", frameColor: "#4a4f52", frameMaterial: "aluminium" } },

  { id: "fixed", kind: "window", name: "Fixed window", width: 1200, height: 1200, set: { operable: "none", panels: 1 } },
  { id: "sliding-window", kind: "window", name: "Sliding window", width: 1600, height: 1200, set: { panels: 2 } },
  { id: "casement", kind: "window", name: "Casement window", width: 1200, height: 1200, set: { panels: 2, swing: 75 } },
  { id: "awning", kind: "window", name: "Awning window", width: 900, height: 600, sill: 1400, set: { panels: 1, swing: 40 } },
  { id: "double-hung", kind: "window", name: "Double-hung window", width: 900, height: 1500, sill: 700, set: { panels: 1 } },
  { id: "bay", kind: "window", name: "Bay window", width: 2400, height: 1500, sill: 600, set: { panels: 3, depth: 600, operable: "none" } },
  { id: "corner", kind: "window", name: "Corner window", width: 1400, height: 1400, sill: 800, set: { panels: 1, operable: "none", frameColor: "#4a4f52" } },
  { id: "full-height", kind: "window", name: "Floor-to-ceiling window", width: 2400, height: 2500, sill: 0, set: { panels: 3, operable: "none", frameColor: "#4a4f52" } },
  { id: "glass-wall", kind: "window", name: "Glass wall", width: 4000, height: 2800, sill: 0, set: { panels: 5, operable: "none", frame: 40, frameColor: "#4a4f52" } },
];

const byId = new Map(OPENING_TYPES.map((o) => [o.id, o]));
export const openingType = (id: string): OpeningType => byId.get(id) ?? OPENING_TYPES[0];

/** Which panel indexes open, given the opening configuration. */
export function operablePanels(o: Pick<Opening, "panels" | "operable">): boolean[] {
  return Array.from({ length: o.panels }, (_, i) => {
    switch (o.operable) {
      case "all": return true;
      case "alternate": return i % 2 === 0;
      case "left": return i === 0;
      case "right": return i === o.panels - 1;
      default: return false;
    }
  });
}

export const GLASS_TYPES: [Opening["glass"], string][] = [
  ["clear", "Clear"], ["frosted", "Frosted"], ["tinted", "Tinted"], ["reflective", "Reflective"], ["low-e", "Low-E"],
];
export const GLASS_COLOR: Record<Opening["glass"], string> = {
  clear: "#d5e8ea", frosted: "#eef4f4", tinted: "#5d6b68", reflective: "#9fb3c0", "low-e": "#c4dccf",
};

export type OpeningField =
  | "hinge" | "swing" | "open" | "panels" | "operable" | "depth" | "leaf" | "finish" | "hardware" | "glass" | "frameDepth" | "side";

const FIELDS: Record<string, OpeningField[]> = {
  single: ["hinge", "side", "swing", "open", "leaf", "finish", "hardware", "frameDepth"],
  double: ["side", "swing", "open", "leaf", "finish", "hardware", "frameDepth"],
  sliding: ["hinge", "side", "open", "panels", "leaf", "finish", "hardware", "glass", "frameDepth"],
  pocket: ["hinge", "open", "leaf", "finish", "hardware", "frameDepth"],
  folding: ["hinge", "side", "swing", "open", "panels", "leaf", "finish", "hardware", "glass", "frameDepth"],
  french: ["side", "swing", "open", "leaf", "finish", "hardware", "glass", "frameDepth"],
  pivot: ["hinge", "side", "swing", "open", "leaf", "finish", "hardware", "frameDepth"],
  garage: ["side", "open", "panels", "finish", "frameDepth"],
  entrance: ["hinge", "side", "swing", "open", "leaf", "finish", "hardware", "glass", "frameDepth"],
  bathroom: ["hinge", "side", "swing", "open", "leaf", "finish", "hardware", "frameDepth"],
  glass: ["hinge", "side", "swing", "open", "leaf", "hardware", "glass", "frameDepth"],
  fixed: ["panels", "glass", "frameDepth"],
  "sliding-window": ["side", "open", "panels", "operable", "glass", "frameDepth"],
  casement: ["hinge", "side", "swing", "open", "panels", "operable", "glass", "frameDepth"],
  awning: ["side", "swing", "open", "panels", "operable", "glass", "frameDepth"],
  "double-hung": ["side", "open", "panels", "operable", "glass", "frameDepth"],
  bay: ["side", "panels", "depth", "glass"],
  corner: ["panels", "glass"],
  "full-height": ["panels", "glass", "frameDepth"],
  "glass-wall": ["panels", "glass"],
};

/** Properties that change something for this type. The inspector shows only these. */
export const openingFields = (style: string): Set<OpeningField> => new Set(FIELDS[style] ?? FIELDS.single);
