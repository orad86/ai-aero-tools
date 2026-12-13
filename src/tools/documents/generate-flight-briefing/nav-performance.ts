// Performance and fuel policy for the briefing's nav log. Each figure the caller gives (performance:
// cruise power setting, climb, descent; fuelPlan: reserves) is used; for the rest the original
// ai-aero-tools defaults stand in: the type's typical cruise fuel flow, a 1500 fpm climb at 75 % (props)
// or 85 % (jets) of cruise TAS, a 3° descent at 90 % / 95 %, climb fuel 1.3 × and descent fuel 0.5 ×
// cruise, 5 % contingency and a 30 min (VFR) or 45 min (IFR) final reserve. Each default used is named
// in notes and listed as data to ask the user for. Step climbs (performance.cruiseSegments) pass to the
// nav log as given; a level change in the route string without them is noted and asked about.

import { typicalCruiseFuelFlow } from "../../aircraft/typical-performance";
import { cruiseLevelFt } from "../../navigation/shared/flight-levels";
import type { GenerateNavLogInput } from "../../navigation/generate-nav-log/schema";
import type { FlightInput } from "../shared/flight-schema";
import type { MissingData } from "./missing";
import type { BriefingPerformance, FuelPlan } from "./schema";

/** The original nav log's climb rate when none was given, feet per minute. */
const DEFAULT_CLIMB_RATE_FPM = 1500;
const DEFAULT_DESCENT_ANGLE_DEG = 3;
/** Feet per nautical mile. */
const FEET_PER_NM = 6076.12;
/** Above this cruise TAS, knots, the aircraft is planned as a jet. */
const JET_TAS_KT = 300;
const CLIMB_FUEL_FACTOR = 1.3;
const DESCENT_FUEL_FACTOR = 0.5;
const DEFAULT_CONTINGENCY_PERCENT = 5;

export interface PlanOptions {
  fuel: FuelPlan | undefined;
  performance: BriefingPerformance | undefined;
}

export interface Performance {
  cruise: GenerateNavLogInput["cruise"];
  cruiseSegments: GenerateNavLogInput["cruiseSegments"];
  climb: NonNullable<GenerateNavLogInput["climb"]>;
  descent: NonNullable<GenerateNavLogInput["descent"]>;
  reserves: GenerateNavLogInput["reserves"];
  notes: string[];
  missing: MissingData[];
}

/** Rate of descent on a path of `angleDeg` at `tasKt`, feet per minute. */
export const pathRateFpm = (tasKt: number, angleDeg: number) =>
  Math.round(tasKt * (FEET_PER_NM / 60) * Math.tan((angleDeg * Math.PI) / 180));

/** Cruise fuel flow: the power setting's, else the type's typical value, else none. */
function cruiseFuelFlow(flight: FlightInput, options: PlanOptions, perf: Performance) {
  const given = options.performance?.cruise?.fuelFlowPph;
  if (given !== undefined) return given;
  const typical = typicalCruiseFuelFlow(flight.aircraftType);
  const ask = "(performance.cruise: powerSetting, tasKt, fuelFlowPph)";
  if (typical === null) {
    perf.missing.push({
      section: "fuel",
      ask: `the ${flight.aircraftType}'s cruise fuel flow in pounds per hour at its power setting ${ask}`,
      isRequired: true,
    });
    return undefined;
  }
  perf.notes.push(
    `Cruise fuel flow ${String(typical.pph)} pph is the typical value for the ${flight.aircraftType} (unverified: ${typical.source}).`,
  );
  perf.missing.push({
    section: "fuel",
    ask: `the ${flight.aircraftType}'s cruise power setting with its TAS and fuel flow from the AFM/POH ${ask}; a typical ${String(typical.pph)} pph was used`,
    isRequired: false,
  });
  return typical.pph;
}

const scaled = (flowPph: number | undefined, factor: number) =>
  flowPph === undefined ? undefined : Math.round(flowPph * factor);

function reservesOf(flight: FlightInput, fuel: FuelPlan | undefined, perf: Performance) {
  const isIfr = flight.flightRules === "I" || flight.flightRules === "Y";
  const contingencyPercent = fuel?.contingencyPercent ?? DEFAULT_CONTINGENCY_PERCENT;
  const finalReserveMin = fuel?.finalReserveMin ?? (isIfr ? 45 : 30);
  if (fuel?.contingencyPercent === undefined || fuel.finalReserveMin === undefined)
    perf.notes.push(
      `Reserves: ${String(contingencyPercent)} % contingency and ${String(finalReserveMin)} min final reserve (defaults; set fuelPlan to change them).`,
    );
  return { contingencyPercent, finalReserveMin };
}

/** Climb and descent TAS as a fraction of cruise TAS: props, and jets (cruise above 300 kt). */
const PROP_FACTORS = { climb: 0.75, descent: 0.9 };
const JET_FACTORS = { climb: 0.85, descent: 0.95 };

/** `or(given, fallback, label)`: the given figure, else the fallback, its label recorded in `used`. */
const defaultTo =
  (used: string[]) =>
  <T>(given: T | undefined, fallback: T, label: string): T => {
    if (given !== undefined) return given;
    used.push(label);
    return fallback;
  };

/** Climb and descent: each given figure, else the default; returns the defaults it used. */
function phases(given: BriefingPerformance | undefined, tasKt: number, flowPph?: number) {
  const used: string[] = [];
  const or = defaultTo(used);
  const factors = tasKt > JET_TAS_KT ? JET_FACTORS : PROP_FACTORS;
  const climb = given?.climb ?? {};
  const descent = given?.descent ?? {};
  const climbTas = or(climb.tasKt, Math.round(tasKt * factors.climb), "climb TAS");
  const descentTas = or(descent.tasKt, Math.round(tasKt * factors.descent), "descent TAS");
  const descentRate =
    descent.rateFpm ??
    pathRateFpm(descentTas, or(descent.angleDeg, DEFAULT_DESCENT_ANGLE_DEG, "3° descent path"));
  return {
    climb: {
      tasKt: climbTas,
      rateFpm: or(climb.rateFpm, DEFAULT_CLIMB_RATE_FPM, "climb 1500 fpm"),
      fuelFlowPph: or(
        climb.fuelFlowPph,
        scaled(flowPph, CLIMB_FUEL_FACTOR),
        "climb fuel 1.3 × cruise",
      ),
    },
    descent: {
      tasKt: descentTas,
      rateFpm: descentRate,
      fuelFlowPph: or(
        descent.fuelFlowPph,
        scaled(flowPph, DESCENT_FUEL_FACTOR),
        "descent fuel 0.5 × cruise",
      ),
    },
    defaults: used.map((label) =>
      label === "climb TAS"
        ? `climb TAS ${String(climbTas)} kt`
        : label === "descent TAS"
          ? `descent TAS ${String(descentTas)} kt`
          : label,
    ),
  };
}

function phaseDefaults(flight: FlightInput, defaults: readonly string[], perf: Performance) {
  if (defaults.length === 0) return;
  perf.notes.push(`Defaults used (the original tool's): ${defaults.join(", ")}.`);
  perf.missing.push({
    section: "nav_log",
    ask: `the ${flight.aircraftType}'s climb and descent performance from its AFM/POH (performance.climb and performance.descent: tasKt, rateFpm or angleDeg, fuelFlowPph); defaults used: ${defaults.join(", ")}`,
    isRequired: false,
  });
}

/** "POINT/N0480F370" groups in the route string, as the point and the level in feet. */
function routeLevelChanges(routeString: string | undefined) {
  const groups = (routeString ?? "")
    .toUpperCase()
    .matchAll(/(\S+)\/(?:[NK]\d{4}|M\d{3})([FASM]\d{3,4})/g);
  return [...groups].flatMap(([, point, level]) => {
    const altitudeFt = cruiseLevelFt(level);
    return point && level && altitudeFt !== null ? [{ point, level, altitudeFt }] : [];
  });
}

/** The caller's step climbs, without fuel flows when the cruise has none; or a note on the route's level changes. */
function cruiseSegmentsFor(flight: FlightInput, options: PlanOptions, perf: Performance) {
  const given = options.performance?.cruiseSegments;
  if (given) {
    return perf.cruise.fuelFlowPph === undefined
      ? given.map(({ fuelFlowPph: _flow, ...segment }) => segment)
      : given;
  }
  const filedFt = cruiseLevelFt(flight.cruiseLevel);
  const changes = routeLevelChanges(flight.routeString).filter(
    (change) => change.altitudeFt !== filedFt,
  );
  if (changes.length > 0) {
    const list = changes.map((change) => `${change.point} ${change.level}`).join(", ");
    perf.notes.push(
      `The route string changes level (${list}): planned at ${flight.cruiseLevel ?? "the cruise level"} throughout; set performance.cruiseSegments to plan the step climbs.`,
    );
    perf.missing.push({
      section: "nav_log",
      ask: `the fuel flow after each step climb (${list}) (performance.cruiseSegments: fromWaypoint, altitudeFt, fuelFlowPph)`,
      isRequired: false,
    });
  }
  return undefined;
}

/** Performance for the nav log: what the caller gave, the original tool's defaults for the rest. */
export function performanceFor(
  flight: FlightInput,
  options: PlanOptions,
  tasKt: number,
): Performance {
  const perf: Performance = {
    cruise: { tasKt },
    cruiseSegments: undefined,
    climb: { tasKt, rateFpm: DEFAULT_CLIMB_RATE_FPM },
    descent: { tasKt, rateFpm: 1 },
    reserves: undefined,
    notes: [],
    missing: [],
  };
  const flowPph = cruiseFuelFlow(flight, options, perf);
  const powerSetting = options.performance?.cruise?.powerSetting;
  perf.cruise = { tasKt, fuelFlowPph: flowPph, powerSetting };
  perf.cruiseSegments = cruiseSegmentsFor(flight, options, perf);
  const { climb, descent, defaults } = phases(options.performance, tasKt, flowPph);
  perf.climb = climb;
  perf.descent = descent;
  phaseDefaults(flight, defaults, perf);
  if (flowPph !== undefined) perf.reserves = reservesOf(flight, options.fuel, perf);
  return perf;
}
