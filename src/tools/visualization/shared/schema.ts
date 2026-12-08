// zod blocks shared by the renderers.

import { z } from "zod";

export const title = (fallback: string) =>
  z.string().trim().min(1).max(100).optional().describe(`Title (default: ${fallback})`);

export const widthPx = (fallback: number) =>
  z.number().int().min(300).max(1600).default(fallback).describe("Image width, pixels, 300-1600");

export const heightPx = (fallback: number) =>
  z.number().int().min(200).max(1200).default(fallback).describe("Image height, pixels, 200-1200");

export const includeBasemap = z
  .boolean()
  .default(true)
  .describe(
    "Draw OpenStreetMap tiles behind the map (linked, or embedded when AERO_MAP_EMBED_TILES=true)",
  );
