import type { Unit } from "./schema";

const MM: Record<Unit, number> = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };
const DECIMALS: Record<Unit, number> = { mm: 0, cm: 1, m: 3, in: 2, ft: 3 };

export const UNITS: { id: Unit; name: string }[] = [
  { id: "mm", name: "Millimeters (mm)" },
  { id: "cm", name: "Centimeters (cm)" },
  { id: "m", name: "Meters (m)" },
  { id: "in", name: "Inches (in)" },
  { id: "ft", name: "Feet (ft)" },
];

export const toUnit = (mm: number, unit: Unit) => mm / MM[unit];
export const fromUnit = (value: number, unit: Unit) => value * MM[unit];

const trim = (value: number, decimals: number) =>
  String(Number(value.toFixed(decimals)) || 0);

/** Editable value without a suffix, e.g. "3.5". */
export const editLength = (mm: number, unit: Unit) =>
  trim(toUnit(mm, unit), DECIMALS[unit]);

/** Drawing value, e.g. "3500", "3.50 m", 11'-6". */
export function formatLength(mm: number, unit: Unit, suffix = true): string {
  switch (unit) {
    case "mm":
      return `${Math.round(mm)}${suffix ? " mm" : ""}`;
    case "cm":
      return `${trim(mm / 10, 1)}${suffix ? " cm" : ""}`;
    case "m":
      return `${(mm / 1000).toFixed(2)}${suffix ? " m" : ""}`;
    case "in":
      return `${trim(mm / 25.4, 1)}"`;
    case "ft": {
      const sign = mm < 0 ? "-" : "";
      const halves = Math.round((Math.abs(mm) / 25.4) * 2);
      const feet = Math.floor(halves / 24);
      return `${sign}${feet}'-${(halves - feet * 24) / 2}"`;
    }
  }
}

export function formatArea(mm2: number, unit: Unit): string {
  return unit === "in" || unit === "ft"
    ? `${(mm2 / 92903.04).toFixed(1)} ft²`
    : `${(mm2 / 1e6).toFixed(2)} m²`;
}

/**
 * Reads a typed length. A bare number uses the project unit. Suffixes such as
 * "3.5m", "350cm", and 11'6" override it. Returns null when it is not a length.
 */
export function parseLength(text: string, unit: Unit): number | null {
  const raw = text.trim().toLowerCase().replace(/,/g, ".");
  if (!raw) return null;

  const feet = raw.match(/^(-?)(\d+(?:\.\d+)?)\s*(?:'|ft)\s*-?\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in)?)?$/);
  if (feet) {
    const mm = Number(feet[2]) * 304.8 + Number(feet[3] ?? 0) * 25.4;
    return feet[1] ? -mm : mm;
  }

  const plain = raw.match(/^(-?\d*\.?\d+)\s*(mm|cm|m|in|")?$/);
  if (!plain) return null;
  const suffix = plain[2] === '"' ? "in" : (plain[2] as Unit | undefined);
  return Number(plain[1]) * MM[suffix ?? unit];
}
