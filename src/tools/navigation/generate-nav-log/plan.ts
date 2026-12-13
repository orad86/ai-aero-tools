// One planned route (the main route or the alternate): each segment flown at its phase's TAS in the
// wind at the phase's altitude, giving heading, ground speed, time and fuel, row by row.

import { isaTemperatureC } from "../../../utils/atmosphere";
import { round } from "../../../utils/geodesy";
import { toMagneticDeg } from "../../../utils/magnetic/wmm";
import { icaoRouteString, routeLeg, wholeCourseDeg } from "../shared/route-legs";
import { flySegments, groundSpeedKt, windAltitudeFt, type Flown, type PlanSpec } from "./fly";
import { pointAlong, routeLegs, segmentsOf, topOfClimbAndDescent, type Phase } from "./profile";
import { checkStepsInCruise, cruiseStepsAlong } from "./steps";

export type { PhaseSpec, PlanSpec } from "./fly";

export interface NavLogLeg {
  from: string;
  to: string;
  via: string;
  phase: Phase;
  /** Altitude at `to`, feet, to the nearest 100. */
  altitudeFt: number;
  distanceNm: number;
  cumulativeDistanceNm: number;
  remainingDistanceNm: number;
  trueCourseDeg: number;
  magneticVariationDeg: number | null;
  magneticCourseDeg: number | null;
  windDirectionDeg: number | null;
  windSpeedKt: number | null;
  /** Positive tailwind, negative headwind. */
  windComponentKt: number | null;
  trueHeadingDeg: number;
  magneticHeadingDeg: number | null;
  tasKt: number;
  groundSpeedKt: number;
  oatC: number | null;
  isaDeviationC: number | null;
  eteMin: number;
  cumulativeEteMin: number;
  etoUtc: string | null;
  fuelBurnLbs: number | null;
  fuelRemainingLbs: number | null;
}

export interface ProfilePoint {
  distanceFromDepartureNm: number;
  latitude: number;
  longitude: number;
  timeFromDepartureMin: number;
}

export interface RouteTotals {
  distanceNm: number;
  eteMin: number;
  fuelBurnLbs: number | null;
  averageGroundSpeedKt: number;
}

export interface PlannedRoute {
  routeString: string;
  legs: NavLogLeg[];
  topOfClimb: ProfilePoint | null;
  topOfDescent: ProfilePoint | null;
  totals: RouteTotals;
  end: { time: Date | null; fuelLbs: number | null };
  /** True when some altitude was above or below every wind level given. */
  isWindClamped: boolean;
}

/** Altitude at the end of each segment: climbing and descending at the given rates. */
function endAltitudesFt(flown: readonly Flown[], spec: PlanSpec): number[] {
  const { climb, descent } = spec;
  let climbMin = 0;
  let descentLeftMin = flown
    .filter((item) => item.segment.phase === "descent")
    .reduce((sum, item) => sum + item.eteMin, 0);
  return flown.map((item) => {
    if (item.segment.phase === "climb" && climb) {
      climbMin += item.eteMin;
      return Math.min(item.levelFt, climb.fromFt + climb.rateFpm * climbMin);
    }
    if (item.segment.phase === "descent" && descent) {
      descentLeftMin -= item.eteMin;
      return Math.min(item.levelFt, descent.toFt + descent.rateFpm * Math.max(0, descentLeftMin));
    }
    return item.levelFt;
  });
}

interface Running {
  distanceNm: number;
  eteMin: number;
  fuelLbs: number | null;
}

function etoUtc(start: Date | null, minutes: number): string | null {
  if (!start) return null;
  const at = Math.round((start.getTime() + minutes * 60_000) / 60_000) * 60_000;
  return new Date(at).toISOString().replace(".000Z", "Z");
}

function windColumns(item: Flown, spec: PlanSpec) {
  const { wind } = item;
  const temperature = wind?.temperatureC ?? null;
  const isaC = isaTemperatureC(windAltitudeFt(spec, item.segment.phase, item.levelFt));
  return {
    windDirectionDeg: wind ? (wind.speedKt < 0.5 ? 0 : wholeCourseDeg(wind.directionDeg)) : null,
    windSpeedKt: wind ? Math.round(wind.speedKt) : null,
    windComponentKt: item.windComponentKt === null ? null : Math.round(item.windComponentKt),
    oatC: temperature === null ? null : Math.round(temperature),
    isaDeviationC: temperature === null ? null : Math.round(temperature - isaC),
  };
}

function row(item: Flown, at: { altitudeFt: number; running: Running }, spec: PlanSpec): NavLogLeg {
  const { segment } = item;
  const course = routeLeg(segment, { name: segment.via }, spec.date);
  const variation = course.magneticVariationDeg;
  const { start } = spec;
  return {
    from: segment.from.identifier,
    to: segment.to.identifier,
    via: segment.via,
    phase: segment.phase,
    altitudeFt: Math.round(at.altitudeFt / 100) * 100,
    distanceNm: round(segment.distanceNm, 1),
    cumulativeDistanceNm: round(at.running.distanceNm, 1),
    remainingDistanceNm: 0,
    trueCourseDeg: course.trueCourseDeg,
    magneticVariationDeg: variation,
    magneticCourseDeg: course.magneticCourseDeg,
    ...windColumns(item, spec),
    trueHeadingDeg: wholeCourseDeg(item.trueHeadingDeg),
    magneticHeadingDeg: variation === null ? null : toMagneticDeg(item.trueHeadingDeg, variation),
    tasKt: Math.round(item.tasKt),
    groundSpeedKt: Math.round(item.groundSpeedKt),
    eteMin: round(item.eteMin, 1),
    cumulativeEteMin: round(at.running.eteMin, 1),
    etoUtc: etoUtc(start.time, at.running.eteMin),
    fuelBurnLbs: item.fuelLbs === null ? null : round(item.fuelLbs, 1),
    fuelRemainingLbs:
      start.fuelLbs === null || at.running.fuelLbs === null
        ? null
        : round(start.fuelLbs - at.running.fuelLbs, 1),
  };
}

function rowsOf(flown: readonly Flown[], spec: PlanSpec): { legs: NavLogLeg[]; running: Running } {
  const altitudes = endAltitudesFt(flown, spec);
  const running: Running = { distanceNm: 0, eteMin: 0, fuelLbs: 0 };
  const legs = flown.map((item, index) => {
    running.distanceNm += item.segment.distanceNm;
    running.eteMin += item.eteMin;
    running.fuelLbs =
      running.fuelLbs === null || item.fuelLbs === null ? null : running.fuelLbs + item.fuelLbs;
    const altitudeFt = altitudes[index] ?? item.levelFt;
    return row(item, { altitudeFt, running }, spec);
  });
  for (const leg of legs) {
    leg.remainingDistanceNm = round(running.distanceNm - leg.cumulativeDistanceNm, 1);
  }
  return { legs, running };
}

function profilePoint(
  cut: { legs: ReturnType<typeof routeLegs>; atNm: number | null },
  flown: readonly Flown[],
  isBefore: (phase: Phase) => boolean,
): ProfilePoint | null {
  if (cut.atNm === null) return null;
  const position = pointAlong(cut.legs, cut.atNm);
  const minutes = flown
    .filter((item) => isBefore(item.segment.phase))
    .reduce((sum, item) => sum + item.eteMin, 0);
  return {
    distanceFromDepartureNm: round(cut.atNm, 1),
    latitude: round(position.latitude, 4),
    longitude: round(position.longitude, 4),
    timeFromDepartureMin: round(minutes, 1),
  };
}

/** Plans one route. Throws when the route cannot fit the climb and descent or the wind is too strong. */
export function planRoute(spec: PlanSpec): PlannedRoute {
  const legs = routeLegs(spec.points);
  const first = { altitudeFt: spec.cruiseAltitudeFt, ...spec.cruise };
  const steps = cruiseStepsAlong(legs, first, spec.cruiseSegments ?? []);
  const finalAltitudeFt = steps[steps.length - 1]?.altitudeFt ?? spec.cruiseAltitudeFt;
  const profile = { ...spec, finalAltitudeFt };
  const cuts = topOfClimbAndDescent(legs, profile, (phase, track) =>
    groundSpeedKt(profile, phase, track),
  );
  checkStepsInCruise(steps, cuts);
  const flown = flySegments(segmentsOf(legs, cuts), spec, steps);
  const { legs: rows, running } = rowsOf(flown, spec);
  const { start } = spec;
  return {
    routeString: icaoRouteString(legs.map((leg) => routeLeg(leg, { name: leg.via }, spec.date))),
    legs: rows,
    topOfClimb: profilePoint({ legs, atNm: cuts.tocNm }, flown, (phase) => phase === "climb"),
    topOfDescent: profilePoint({ legs, atNm: cuts.todNm }, flown, (phase) => phase !== "descent"),
    totals: {
      distanceNm: round(running.distanceNm, 1),
      eteMin: round(running.eteMin, 1),
      fuelBurnLbs: running.fuelLbs === null ? null : round(running.fuelLbs, 1),
      averageGroundSpeedKt:
        running.eteMin > 0 ? Math.round((running.distanceNm / running.eteMin) * 60) : 0,
    },
    end: {
      time: start.time ? new Date(start.time.getTime() + running.eteMin * 60_000) : null,
      fuelLbs:
        start.fuelLbs === null || running.fuelLbs === null ? null : start.fuelLbs - running.fuelLbs,
    },
    isWindClamped: flown.some((item) => item.wind?.isClamped === true),
  };
}
