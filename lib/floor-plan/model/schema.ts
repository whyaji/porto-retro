import { z } from "zod";

/**
 * Project schema: the single source of truth for a floor plan.
 *
 * Conventions used everywhere in lib/floor-plan:
 * - Lengths are millimetres, angles are degrees (clockwise on screen).
 * - Plan space is x to the right, y down. In 3D, plan x maps to x, plan y to z.
 * - Data is immutable. Edits create new objects, so identity is a cache key.
 */

const num = z.number().finite();
const positive = num.min(1);
const ratio = num.min(0).max(1);

const pt = z.object({ x: num, y: num });

export const finishSchema = z.object({
  material: z.string(),
  /** Tint. Null uses the material's own color. */
  color: z.string().nullable(),
  /** "auto" follows the material, anything else overrides its pattern. */
  texture: z.string(),
  surface: z.enum(["auto", "matte", "satin", "gloss"]),
  opacity: ratio,
});

const base = {
  id: z.string().min(1),
  layerId: z.string(),
  locked: z.boolean().default(false),
  hidden: z.boolean().default(false),
  groupId: z.string().nullable().default(null),
  name: z.string().default(""),
};

export const wallSchema = z.object({
  ...base,
  type: z.literal("wall"),
  a: pt,
  b: pt,
  /** Sagitta of a curved wall, signed towards perp(b - a). 0 is straight. */
  bulge: num,
  thickness: positive,
  height: positive,
  /** Height of the wall's foot above the floor. */
  base: num,
  /** Where the body sits relative to the drawn line. */
  align: z.enum(["center", "left", "right"]),
  kind: z.enum(["exterior", "interior"]),
  construction: z.string(),
  finish: finishSchema,
});

export const openingSchema = z.object({
  ...base,
  type: z.literal("opening"),
  kind: z.enum(["door", "window"]),
  style: z.string(),
  wallId: z.string(),
  /** Distance from the wall's start to the centre of the opening. */
  t: num,
  width: positive,
  height: positive,
  sill: num.min(0),
  hinge: z.enum(["left", "right"]),
  /** Side of the wall it opens to: 1 is towards perp(b - a). */
  side: z.union([z.literal(1), z.literal(-1)]),
  /** Largest opening angle, drawn in plan. */
  swing: num.min(0).max(180),
  /** How far it stands open in 3D, 0 to 1. */
  open: ratio,
  leaf: positive,
  frame: num.min(0),
  /** Frame depth. 0 matches the wall thickness. */
  frameDepth: num.min(0),
  panels: z.number().int().min(1).max(24),
  /** Which panels can open. */
  operable: z.enum(["all", "alternate", "left", "right", "none"]),
  /** Projection of a bay window. */
  depth: num.min(0),
  finish: finishSchema,
  frameMaterial: z.string(),
  frameColor: z.string(),
  hardware: z.enum(["lever", "knob", "bar", "pull", "none"]),
  hardwareColor: z.string(),
  glass: z.enum(["clear", "frosted", "tinted", "reflective", "low-e"]),
  glassOpacity: ratio,
});

export const itemSchema = z.object({
  ...base,
  type: z.literal("item"),
  catalogId: z.string(),
  shape: z.string(),
  /** Furniture style: modern, scandinavian, classic, industrial. */
  style: z.string(),
  x: num,
  y: num,
  z: num,
  w: positive,
  d: positive,
  h: positive,
  scale: num.min(0.05).max(20),
  rot: num,
  mirror: z.boolean(),
  finish: finishSchema,
  accent: z.string(),
  params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
});

/** A dimension end. `ref` keeps it attached to a point of another element. */
const anchorSchema = z.object({
  x: num,
  y: num,
  ref: z.object({ id: z.string(), key: z.string() }).nullable(),
});

export const dimSchema = z.object({
  ...base,
  type: z.literal("dim"),
  a: anchorSchema,
  b: anchorSchema,
  mode: z.enum(["aligned", "horizontal", "vertical"]),
  offset: num,
});

export const noteSchema = z.object({
  ...base,
  type: z.literal("note"),
  x: num,
  y: num,
  text: z.string(),
  /** Text height in plan millimetres. */
  size: positive,
  rot: num,
  color: z.string().nullable(),
});

export const lineSchema = z.object({
  ...base,
  type: z.literal("line"),
  pts: z.array(pt).min(2),
  closed: z.boolean(),
  color: z.string().nullable(),
  weight: num.min(0.25).max(12),
  dash: z.enum(["solid", "dashed", "dotted", "centre"]),
});

/** An outdoor area without walls, such as a garden or a carport. */
export const zoneSchema = z.object({
  ...base,
  type: z.literal("zone"),
  pts: z.array(pt).min(3),
  category: z.string(),
  /** Plan color. Null uses the category's color. */
  color: z.string().nullable(),
  /** Roofed, so it counts as built area on the land. */
  roofed: z.boolean(),
  showLabel: z.boolean(),
  finish: finishSchema,
});

/** The land. A project has at most one, on its lowest floor. */
export const landSchema = z.object({
  ...base,
  type: z.literal("land"),
  pts: z.array(pt).min(3),
  /** One per side: how far the building stays back. Side i runs from point i to the next. */
  setbacks: z.array(num.min(0)),
  /** Sides that face a road. */
  roads: z.array(z.number().int().min(0)),
  /** Local building rules in percent (ratio: a factor). Null means not checked. */
  limits: z.object({
    coverage: num.min(0).max(100).nullable(),
    ratio: num.min(0).max(100).nullable(),
    green: num.min(0).max(100).nullable(),
  }),
  showSizes: z.boolean(),
});

export const elementSchema = z.discriminatedUnion("type", [
  wallSchema,
  openingSchema,
  itemSchema,
  dimSchema,
  noteSchema,
  lineSchema,
  zoneSchema,
  landSchema,
]);

export const roomSchema = z.object({
  id: z.string(),
  /** A point inside the room. Links these settings to a detected boundary. */
  anchor: pt,
  name: z.string(),
  category: z.string(),
  /** Null uses the floor's ceiling height. */
  ceilingHeight: num.nullable(),
  floor: finishSchema,
  /** Null shows each wall's own finish. */
  wall: finishSchema.nullable(),
  ceiling: finishSchema,
  /** Plan background. Null uses the category color. */
  color: z.string().nullable(),
  showLabel: z.boolean(),
});

export const guideSchema = z.object({
  id: z.string(),
  axis: z.enum(["x", "y"]),
  pos: num,
});

export const floorSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Floor-to-floor height. */
  height: positive,
  ceilingHeight: positive,
  visible: z.boolean(),
  elements: z.array(elementSchema),
  rooms: z.array(roomSchema),
  guides: z.array(guideSchema),
});

export const layerSchema = z.object({
  id: z.string(),
  name: z.string(),
  visible: z.boolean(),
  locked: z.boolean(),
  color: z.string(),
  custom: z.boolean(),
});

export const settingsSchema = z.object({
  buildingType: z.string(),
  units: z.enum(["mm", "cm", "m", "in", "ft"]),
  floorHeight: positive,
  ceilingHeight: positive,
  gridSize: num.min(10).max(10000),
  /** Where north is: degrees clockwise from the top of the page. */
  north: num.default(0),
  /** How far the whole drawing was turned, and north with it, around which point. Null when it was not. */
  turn: z.object({ deg: num, north: num, x: num, y: num }).nullable().default(null),
  defaults: z.object({
    exteriorThickness: positive,
    interiorThickness: positive,
    doorWidth: positive,
    doorHeight: positive,
    windowWidth: positive,
    windowHeight: positive,
    windowSill: num.min(0),
  }),
  snap: z.object({
    enabled: z.boolean(),
    grid: z.boolean(),
    walls: z.boolean(),
    objects: z.boolean(),
    angle: z.boolean(),
    guides: z.boolean(),
  }),
  canvas: z.object({
    background: z.string().nullable(),
    grid: z.boolean(),
    rulers: z.boolean(),
    guides: z.boolean(),
    dimensions: z.boolean(),
    roomLabels: z.boolean(),
    objectLabels: z.boolean(),
    wallLabels: z.boolean(),
    /** Layout mode: walls are plain lines and areas are measured to them. */
    layout: z.boolean().default(false),
    /** Shown next to the plan and on exported sheets. */
    compass: z.enum(["off", "arrow", "full"]).default("full"),
  }),
  display: z.object({
    quality2d: z.enum(["draft", "standard", "high"]),
    quality3d: z.enum(["low", "medium", "high"]),
    textures: z.enum(["off", "low", "high"]),
    shadows: z.boolean(),
    lights: z.boolean(),
    sunHour: num.min(0).max(24),
    sunPower: num.min(0).max(3),
    furniture: z.boolean(),
    annotations: z.boolean(),
    ceilings: z.boolean(),
    walls: z.enum(["full", "cutaway", "low", "hidden"]),
  }),
});

export const projectSchema = z.object({
  schema: z.literal(1),
  id: z.string().min(1),
  name: z.string(),
  createdAt: num,
  updatedAt: num,
  info: z.object({
    client: z.string(),
    address: z.string(),
    author: z.string(),
    sheet: z.string(),
    revision: z.string(),
  }),
  settings: settingsSchema,
  layers: z.array(layerSchema).min(1),
  /** Ordered from the lowest level up. */
  floors: z.array(floorSchema).min(1),
});

export type Finish = z.infer<typeof finishSchema>;
export type Wall = z.infer<typeof wallSchema>;
export type Opening = z.infer<typeof openingSchema>;
export type Item = z.infer<typeof itemSchema>;
export type DimAnchor = z.infer<typeof anchorSchema>;
export type Dim = z.infer<typeof dimSchema>;
export type Note = z.infer<typeof noteSchema>;
export type Line = z.infer<typeof lineSchema>;
export type Zone = z.infer<typeof zoneSchema>;
export type Land = z.infer<typeof landSchema>;
export type El = z.infer<typeof elementSchema>;
export type Room = z.infer<typeof roomSchema>;
export type Guide = z.infer<typeof guideSchema>;
export type Floor = z.infer<typeof floorSchema>;
export type Layer = z.infer<typeof layerSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type Project = z.infer<typeof projectSchema>;
export type Unit = Settings["units"];
export type ParamValue = Item["params"][string];
