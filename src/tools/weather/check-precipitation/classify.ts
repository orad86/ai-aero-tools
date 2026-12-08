// Radar pixel classification: colour → echo (type, dBZ) → ATC intensity term.

import { UNIVERSAL_BLUE, type PrecipitationType } from "./palette";

/**
 * Weather radar echo intensity terms used by ATC and pilots: LIGHT < 30 dBZ, MODERATE 30-40 dBZ,
 * HEAVY > 40-50 dBZ, EXTREME > 50 dBZ (FAA InFO 07008, adopted in the AIM, chapter 7).
 */
export type EchoIntensity = "light" | "moderate" | "heavy" | "extreme";
export const ECHO_INTENSITIES: readonly EchoIntensity[] = ["light", "moderate", "heavy", "extreme"];

export function echoIntensity(dbz: number): EchoIntensity {
  if (dbz < 30) return "light";
  if (dbz <= 40) return "moderate";
  if (dbz <= 50) return "heavy";
  return "extreme";
}

export type PixelEcho =
  | { kind: "none" }
  | { kind: "echo"; type: PrecipitationType; minDbz: number; maxDbz: number }
  | { kind: "unclassified" };

const BY_COLOUR = new Map(
  UNIVERSAL_BLUE.map(([colour, type, minDbz, maxDbz]) => [colour, { type, minDbz, maxDbz }]),
);

const hex = (value: number) => value.toString(16).padStart(2, "0");

/** The echo at byte offset `offset` of an RGBA buffer. Colours outside the table are "unclassified". */
export function classifyPixel(rgba: Buffer, offset: number): PixelEcho {
  const alpha = rgba[offset + 3] ?? 0;
  if (alpha === 0) return { kind: "none" };
  const colour =
    hex(rgba[offset] ?? 0) + hex(rgba[offset + 1] ?? 0) + hex(rgba[offset + 2] ?? 0) + hex(alpha);
  const entry = BY_COLOUR.get(colour);
  return entry ? { kind: "echo", ...entry } : { kind: "unclassified" };
}

/** True where the coverage mask says no radar covers the pixel (opaque). */
export function isUncovered(mask: Buffer, offset: number): boolean {
  return (mask[offset + 3] ?? 0) > 0;
}
