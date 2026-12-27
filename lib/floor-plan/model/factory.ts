import { catalogItem, layerFor, styledLook, type CatalogItem } from "../catalog/furniture";
import { finish, WALL_PRESETS, type WallPreset } from "../catalog/materials";
import { openingType } from "../catalog/openings";
import type { Pt } from "../geometry/vec";
import { zoneType } from "../catalog/zones";
import type { Dim, DimAnchor, Floor, Item, Land, Layer, Line, Note, Opening, Project, Room, Settings, Wall, Zone } from "./schema";

export const uid = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 12);
};

const common = (layerId: string) => ({
  id: uid(), layerId, locked: false, hidden: false, groupId: null, name: "",
});

export const LAYERS: Layer[] = [
  ["site", "Land and outdoor areas", "#5f8f4e"],
  ["structural", "Structural elements", "#6b7280"],
  ["furniture", "Furniture", "#a1723f"],
  ["plumbing", "Plumbing fixtures", "#2a7fb8"],
  ["electrical", "Electrical fixtures", "#c98a12"],
  ["interior-walls", "Interior walls", "#52605b"],
  ["exterior-walls", "Exterior walls", "#1d2a26"],
  ["windows", "Windows", "#3a8fa3"],
  ["doors", "Doors", "#8a5a34"],
  ["annotations", "Annotations", "#7a4fb0"],
  ["dimensions", "Dimensions", "#c2483a"],
].map(([id, name, color]) => ({ id, name, color, visible: true, locked: false, custom: false }));

export const DEFAULT_SETTINGS: Settings = {
  buildingType: "house",
  units: "mm",
  floorHeight: 3200,
  ceilingHeight: 2800,
  gridSize: 100,
  north: 0,
  turn: null,
  defaults: {
    exteriorThickness: 200, interiorThickness: 120, doorWidth: 900, doorHeight: 2100,
    windowWidth: 1200, windowHeight: 1200, windowSill: 900,
  },
  snap: { enabled: true, grid: true, walls: true, objects: true, angle: true, guides: true },
  canvas: {
    background: null, grid: true, rulers: true, guides: true, dimensions: true, roomLabels: true,
    objectLabels: false, wallLabels: false, layout: false, compass: "full",
  },
  display: {
    quality2d: "standard", quality3d: "medium", textures: "low", shadows: true, lights: false,
    sunHour: 10, sunPower: 1, furniture: true, annotations: true, ceilings: false, walls: "cutaway",
  },
};

export function makeFloor(name: string, settings: Pick<Settings, "floorHeight" | "ceilingHeight">): Floor {
  return {
    id: uid(), name, height: settings.floorHeight, ceilingHeight: settings.ceilingHeight,
    visible: true, elements: [], rooms: [], guides: [],
  };
}

export function makeProject(name: string, floorName = "Ground floor"): Project {
  const now = Date.now();
  return {
    schema: 1, id: uid(), name, createdAt: now, updatedAt: now,
    info: { client: "", address: "", author: "", sheet: "A-101", revision: "1" },
    settings: structuredClone(DEFAULT_SETTINGS),
    layers: LAYERS.map((l) => ({ ...l })),
    floors: [makeFloor(floorName, DEFAULT_SETTINGS)],
  };
}

export const defaultPreset = (kind: Wall["kind"]): WallPreset =>
  WALL_PRESETS.find((p) => p.kind === kind) ?? WALL_PRESETS[0];

export function makeWall(a: Pt, b: Pt, o: Partial<Wall> = {}): Wall {
  const kind = o.kind ?? "interior";
  const preset = defaultPreset(kind);
  return {
    ...common(kind === "exterior" ? "exterior-walls" : "interior-walls"),
    type: "wall", a, b, bulge: 0, thickness: preset.thickness, height: 2800, base: 0, align: "center",
    kind, construction: preset.construction, finish: finish(preset.material), ...o,
  };
}

export function makeOpening(style: string, wallId: string, t: number, settings: Settings, o: Partial<Opening> = {}): Opening {
  const type = openingType(style);
  const { defaults } = settings;
  const isDoor = type.kind === "door";
  const { material, color, ...set } = type.set ?? {};
  // The building defaults size the standard door and windows, not special types
  const size =
    style === "single" ? { width: defaults.doorWidth, height: defaults.doorHeight }
    : style === "fixed" || style === "casement" ? { width: defaults.windowWidth, height: defaults.windowHeight }
    : { width: type.width, height: type.height };
  return {
    ...common(isDoor ? "doors" : "windows"),
    type: "opening", kind: type.kind, style, wallId, t, ...size,
    sill: isDoor ? 0 : type.sill ?? defaults.windowSill,
    hinge: "left", side: 1, swing: 90, open: 0, leaf: isDoor ? 40 : 30, frame: 50, frameDepth: 0,
    panels: 1, operable: "all", depth: 0,
    finish: finish(material ?? (isDoor ? "oak" : "upvc"), color ?? null),
    frameMaterial: isDoor ? "oak" : "upvc", frameColor: isDoor ? "#b8915f" : "#f4f4f1",
    hardware: "lever", hardwareColor: "#8f9496", glass: "clear", glassOpacity: 0.25,
    ...set, ...o,
  };
}

export function makeItem(source: CatalogItem, at: Pt, ceiling: number, style = "modern", o: Partial<Item> = {}): Item {
  const look = source.saved ? { finish: source.saved.finish, accent: source.accent ?? "#cfd4d1" } : styledLook(source, style);
  return {
    ...common(layerFor(source)),
    type: "item", catalogId: source.id, shape: source.shape,
    name: source.saved ? source.name : "", style: source.saved?.style ?? style, x: at.x, y: at.y,
    z: source.z === "ceiling" ? Math.max(0, ceiling - (source.shape === "skylight" ? 20 : source.h)) : source.z ?? 0,
    w: source.w, d: source.d, h: source.h, scale: source.saved?.scale ?? 1, rot: 0, mirror: false,
    ...look, params: { ...source.params }, ...o,
  };
}

/** Shorthand for templates: a catalog id that must exist. */
export function placeItem(id: string, x: number, y: number, rot = 0, o: Partial<Item> & { style?: string } = {}): Item {
  const source = catalogItem(id);
  if (!source) throw new Error(`Unknown catalog item: ${id}`);
  return makeItem(source, { x, y }, 2800, o.style, { rot, ...o });
}

export const makeDim = (a: DimAnchor, b: DimAnchor, offset: number, mode: Dim["mode"] = "aligned"): Dim => ({
  ...common("dimensions"), type: "dim", a, b, offset, mode,
});

export const makeNote = (p: Pt, text: string): Note => ({
  ...common("annotations"), type: "note", x: p.x, y: p.y, text, size: 220, rot: 0, color: null,
});

export const makeLine = (pts: Pt[], closed = false): Line => ({
  ...common("annotations"), type: "line", pts, closed, color: null, weight: 1.2, dash: "solid",
});

export function makeZone(pts: Pt[], category: string): Zone {
  const type = zoneType(category);
  return {
    ...common("site"), type: "zone", pts, category, color: null, roofed: type.roofed ?? false,
    showLabel: true, finish: finish(type.floor),
  };
}

export const makeLand = (pts: Pt[], o: Partial<Land> = {}): Land => ({
  ...common("site"), type: "land", pts, setbacks: pts.map(() => 0), roads: [],
  limits: { coverage: null, ratio: null, green: null }, showSizes: true, ...o,
});

export function makeRoom(anchor: Pt, category = "custom", floorMaterial = "tile-white"): Room {
  return {
    id: uid(), anchor, name: "", category, ceilingHeight: null, floor: finish(floorMaterial),
    wall: null, ceiling: finish("gypsum"), color: null, showLabel: true,
  };
}
