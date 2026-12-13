// The briefing's oceanic and diversion inputs: other tools' output, rendered as given.

import { z } from "zod";

const label = (max: number) => z.string().trim().min(1).max(max);
const point = z.looseObject({ latitude: z.number(), longitude: z.number() });

const etpScenario = z.looseObject({
  name: label(40),
  position: point.optional(),
  nearestIdentifier: label(20).optional(),
  distanceFromDepartureNm: z.number(),
  distanceBackNm: z.number().optional(),
  distanceOnwardNm: z.number().optional(),
  timeMin: z.number(),
  fuelLbs: z.number().nullable().optional(),
});

export const briefingPet = z
  .looseObject({
    etps: z
      .array(
        z.looseObject({
          from: label(20),
          to: label(20),
          scenarios: z.array(etpScenario).min(1).max(6),
          criticalScenario: label(40).optional(),
        }),
      )
      .min(1)
      .max(12),
  })
  .describe("calculate_pet output with alternates and scenarios: its etps are shown as a table");

export const briefingOceanicTrack = z
  .looseObject({
    id: label(4),
    direction: z.enum(["east", "west"]).nullable().optional(),
    waypoints: z.array(label(20)).min(2).max(40),
    eastFlightLevels: z.array(z.number()).max(40).optional(),
    westFlightLevels: z.array(z.number()).max(40).optional(),
    validFromUtc: z.string().max(40).nullable().optional(),
    validToUtc: z.string().max(40).nullable().optional(),
    issuedBy: label(10).optional(),
    remarks: z.array(z.string().max(2000)).max(40).optional(),
  })
  .describe(
    "One track from get_oceanic_tracks (messages[].tracks[]), with its message's validFromUtc, validToUtc, issuedBy and remarks when known",
  );

export const briefingCountriesCrossed = z
  .array(z.looseObject({ code: label(3), name: label(100), entryDistanceNm: z.number() }))
  .min(1)
  .max(100)
  .describe("find_enroute_route countriesCrossed: each country overflown and where");

export type BriefingPet = z.output<typeof briefingPet>;
export type BriefingOceanicTrack = z.output<typeof briefingOceanicTrack>;
export type BriefingCountriesCrossed = z.output<typeof briefingCountriesCrossed>;
