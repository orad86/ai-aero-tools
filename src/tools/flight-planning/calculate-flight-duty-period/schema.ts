import { z } from "zod";

const hours = (max: number, description: string) =>
  z.number().min(0).max(max).describe(description);

const history = z
  .object({
    flightTimeLast672HoursHr: hours(
      1000,
      "Flight time already flown in the 672 hours before this FDP, hours (117.23(b)(1))",
    ).optional(),
    flightTimeLast365DaysHr: hours(
      5000,
      "Flight time already flown in the 365 days before this FDP, hours (117.23(b)(2))",
    ).optional(),
    fdpLast168HoursHr: hours(
      168,
      "Flight duty period hours already in the 168 hours before this FDP (117.23(c)(1))",
    ).optional(),
    fdpLast672HoursHr: hours(
      672,
      "Flight duty period hours already in the 672 hours before this FDP (117.23(c)(2))",
    ).optional(),
    restBeforeFdpHr: hours(
      1000,
      "Rest immediately before this FDP, from release from duty, hours (117.25(e))",
    ).optional(),
    longestRestLast168HoursHr: hours(
      168,
      "Longest consecutive time free from all duty in the 168 hours before this FDP, hours (117.25(b))",
    ).optional(),
  })
  .describe(
    "The flightcrew member's recent duty, as the caller knows it (the tool keeps none). Each total given is checked with this FDP added; each one missing is named",
  );

export const calculateFlightDutyPeriodInput = z
  .object({
    reportTimeLocal: z
      .string()
      .regex(/^([01]\d|2[0-3]):?[0-5]\d$/)
      .describe(
        "Scheduled start of the FDP (report time), acclimated local time, HH:MM, e.g. 07:30. Not acclimated: the time where last acclimated (117.13(b)(2))",
      ),
    flightSegments: z
      .number()
      .int()
      .min(1)
      .max(20)
      .describe("Flight segments (takeoffs) in the FDP, e.g. 1 (Table B column)"),
    pilots: z
      .union([z.literal(2), z.literal(3), z.literal(4)])
      .default(2)
      .describe("Pilots in the flightcrew: 2 unaugmented (Table B), 3 or 4 augmented (Table C)"),
    restFacilityClass: z
      .union([z.literal(1), z.literal(2), z.literal(3)])
      .optional()
      .describe(
        "In-flight rest facility class for 3 or 4 pilots (117.3): 1 = bunk or flat surface apart from the flight deck and cabin; 2 = flat or near-flat cabin seat curtained from passengers; 3 = seat reclining at least 40° with leg and foot support",
      ),
    isAcclimated: z
      .boolean()
      .default(true)
      .describe("Whether the flightcrew member is acclimated; false takes 30 minutes off the FDP"),
    plannedFlightTimeHr: hours(24, "Scheduled flight time of this FDP, hours").optional(),
    plannedFdpHr: hours(
      30,
      "Scheduled FDP, from report until the aircraft is parked after the last flight, hours",
    ).optional(),
    history: history.optional(),
  })
  .refine((input) => input.pilots === 2 || input.restFacilityClass !== undefined, {
    error: "give restFacilityClass (1, 2 or 3) for an augmented crew of 3 or 4 pilots",
    path: ["restFacilityClass"],
  });

export type CalculateFlightDutyPeriodInput = z.output<typeof calculateFlightDutyPeriodInput>;
export type DutyHistory = z.output<typeof history>;
