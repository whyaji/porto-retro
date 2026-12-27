/** Kinds of outdoor area that can be drawn on the land. */
export interface ZoneType {
  id: string;
  name: string;
  color: string;
  /** Surface in 3D. */
  floor: string;
  /** Planted ground: counts towards the green area. */
  green?: boolean;
  /** Usually has a roof, so it counts as built area. */
  roofed?: boolean;
  water?: boolean;
}

export const ZONE_TYPES: ZoneType[] = [
  { id: "garden", name: "Garden", color: "#8dbb6a", floor: "grass", green: true },
  { id: "carport", name: "Carport", color: "#9678c4", floor: "concrete", roofed: true },
  { id: "driveway", name: "Driveway", color: "#8a8175", floor: "paving" },
  { id: "patio", name: "Patio", color: "#dba36c", floor: "decking" },
  { id: "pool", name: "Swimming pool", color: "#58aedb", floor: "tile-small", water: true },
  { id: "pond", name: "Pond", color: "#2f8f8a", floor: "stone", water: true },
  { id: "service", name: "Service yard", color: "#d3b13f", floor: "concrete" },
  { id: "play", name: "Play area", color: "#dd6f86", floor: "grass", green: true },
  { id: "other", name: "Other area", color: "#b4bcb8", floor: "gravel" },
];

const byId = new Map(ZONE_TYPES.map((z) => [z.id, z]));
export const zoneType = (id: string): ZoneType => byId.get(id) ?? ZONE_TYPES[ZONE_TYPES.length - 1];
