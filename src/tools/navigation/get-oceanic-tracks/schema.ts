import { z } from "zod";

export const TRACK_DIRECTIONS = ["any", "east", "west"] as const;

export const getOceanicTracksInput = z.object({
  direction: z
    .enum(TRACK_DIRECTIONS)
    .default("any")
    .describe(
      "Only eastbound or westbound tracks; any = both, from every message in force or coming",
    ),
});

export type GetOceanicTracksInput = z.output<typeof getOceanicTracksInput>;
