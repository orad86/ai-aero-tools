// weather_minima and runway_wind: the TAF against the caller's limits.

import type { Wind } from "../../../utils/weather/aviation-weather";
import { visibilityM } from "../../../utils/weather/visibility";
import { windComponents } from "../../airspace/get-runway-in-use/runways";
import { findBundledAirport } from "../../airspace/shared/airport-lookup";
import { variationAt } from "../../navigation/shared/route-legs";
import type { PlanData } from "./data";
import type { RunwayWind, WeatherMinima } from "./schema";
import { compareWithTaf, type Limit, type Reading } from "./taf-limits";
import { unknownOutcome, type CheckPeriod, type Outcome } from "./types";

function minimaLimits({ minCeilingFt, minVisibilityM }: WeatherMinima): Limit[] {
  const limits: Limit[] = [];
  if (minCeilingFt !== undefined) {
    limits.push({
      measure: "ceiling",
      unit: "ft",
      limit: minCeilingFt,
      isMinimum: true,
      read: ({ ceilingFt }) =>
        ceilingFt === undefined ? null : { value: ceilingFt ?? Infinity, isCertain: true },
    });
  }
  if (minVisibilityM !== undefined) {
    limits.push({
      measure: "visibility",
      unit: "m",
      limit: minVisibilityM,
      isMinimum: true,
      read: ({ visibility }) => {
        const value = visibility ? visibilityM(visibility) : null;
        return value === null ? null : { value, isCertain: true };
      },
    });
  }
  return limits;
}

const noTaf = (icao: string): Outcome =>
  unknownOutcome(`${icao} has no TAF at aviationweather.gov, so there is no forecast to compare.`);

export async function checkWeatherMinima(
  assumption: WeatherMinima,
  period: CheckPeriod,
  data: PlanData,
): Promise<Outcome> {
  const taf = await data.taf(assumption.icao);
  return taf ? compareWithTaf(taf, minimaLimits(assumption), period) : noTaf(assumption.icao);
}

interface Heading {
  trueDeg: number;
  note: string;
}

async function headingOf(assumption: RunwayWind, atMs: number): Promise<Heading | null> {
  const { runway, runwayHeadingDeg, icao } = assumption;
  if (runwayHeadingDeg !== undefined)
    return {
      trueDeg: runwayHeadingDeg,
      note: `Runway heading ${String(runwayHeadingDeg)}° true, as given.`,
    };
  const airport = await findBundledAirport(icao);
  const variation = airport ? variationAt(airport, new Date(atMs)) : null;
  if (variation === null) return null;
  const trueDeg = Math.round(Number.parseInt(runway, 10) * 10 + variation + 360) % 360;
  return {
    trueDeg,
    note: `Runway ${runway} taken as ${String(trueDeg)}° true (designator × 10 + variation), up to 5° off its real heading; give runwayHeadingDeg for the exact one.`,
  };
}

const windSpeedKt = ({ speedKt, gustKt }: Wind, includeGusts: boolean): number | null =>
  (includeGusts ? gustKt : null) ?? speedKt;

/** The wind's component on the runway. From a variable direction any component up to the full speed is possible. */
function componentOf(
  wind: Wind | undefined,
  heading: Heading,
  options: { measure: "crosswind" | "tailwind"; includeGusts: boolean },
): Reading | null {
  const speedKt = wind ? windSpeedKt(wind, options.includeGusts) : null;
  if (!wind || speedKt === null) return null;
  if (wind.directionDeg === null) return { value: speedKt, isCertain: false };
  const [components] = windComponents(
    [{ designators: [], magneticHeadingDeg: 0, trueHeadingDeg: heading.trueDeg }],
    { directionDeg: wind.directionDeg, speedKt },
  );
  if (!components) return null;
  const { crosswindKt, headwindKt } = components;
  const value = options.measure === "crosswind" ? crosswindKt : Math.max(0, -headwindKt);
  return { value, isCertain: true };
}

function windLimits(assumption: RunwayWind, heading: Heading): Limit[] {
  const { maxCrosswindKt, maxTailwindKt, includeGusts } = assumption;
  const limitOf = (measure: "crosswind" | "tailwind", limit: number | undefined): Limit[] =>
    limit === undefined
      ? []
      : [
          {
            measure,
            unit: "kt",
            limit,
            isMinimum: false,
            read: ({ wind }) => componentOf(wind, heading, { measure, includeGusts }),
          },
        ];
  return [...limitOf("crosswind", maxCrosswindKt), ...limitOf("tailwind", maxTailwindKt)];
}

/** Why a runway can't be checked; null when it is in the airport's list, or there is no list. */
export const unknownRunway = (
  icao: string,
  runway: string,
  runways: string[] | null,
): string | null =>
  runways === null || runways.includes(runway)
    ? null
    : `${icao} has no runway ${runway} in the aviationweather.gov airport data (it lists ${[...runways].sort().join(", ")}).`;

export const UNVERIFIED_RUNWAY =
  "The airport's runway list could not be loaded, so the designator was not verified.";

export async function checkRunwayWind(
  assumption: RunwayWind,
  period: CheckPeriod,
  data: PlanData,
): Promise<Outcome> {
  const { icao, runway, includeGusts } = assumption;
  const [taf, runways, heading] = await Promise.all([
    data.taf(icao),
    data.runways(icao),
    headingOf(assumption, period.fromMs),
  ]);
  const missing = unknownRunway(icao, runway, runways);
  if (missing) return unknownOutcome(missing);
  if (!taf) return noTaf(icao);
  if (!heading)
    return unknownOutcome(
      `The magnetic variation at ${icao} is not known, so neither is the runway's true heading: give runwayHeadingDeg.`,
    );
  const outcome = compareWithTaf(taf, windLimits(assumption, heading), period);
  return {
    ...outcome,
    notes: [
      heading.note,
      includeGusts
        ? "Gusts are compared when forecast (includeGusts)."
        : "Steady wind only: gusts are ignored (includeGusts is false).",
      ...(runways ? [] : [UNVERIFIED_RUNWAY]),
    ],
  };
}
