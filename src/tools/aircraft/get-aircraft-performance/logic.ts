import { dataProvenance, type DataProvenance } from "../../../data/data-meta";
import { performanceOf, queryApiNinjas, type PerformanceData } from "./api-ninjas";
import { findFaaAircraft, type FaaAircraft } from "./faa";
import type { GetAircraftPerformanceInput } from "./schema";
import { TYPICAL_FUEL_FLOW_NOTE, typicalCruiseFuelFlowPph } from "../typical-performance";

export interface AircraftSpec {
  icaoType: string | null;
  manufacturer: string;
  model: string;
  engineType: string | null;
  engineCount: number | null;
  /** ICAO / FAA approach category (A–E) from the approach speed. */
  approachCategory: string | null;
  approachSpeedKt: number | null;
  wingspanFt: number | null;
  lengthFt: number | null;
  tailHeightFt: number | null;
  maxTakeoffWeightLbs: number | null;
  maxLandingWeightLbs: number | null;
  wakeTurbulenceCategory: string | null;
  weightClass: string | null;
  /**
   * Performance from API Ninjas when API_NINJAS_KEY is set: every variant it lists for the type
   * (a designator such as C172 covers several, e.g. 172 Skyhawk, 172S, 172 RG), each named.
   */
  performanceVariants: PerformanceData[];
  /** Typical cruise fuel flow for the type, pounds per hour (unverified; see notes), or null. */
  typicalCruiseFuelFlowPph: number | null;
  source: string;
}

export interface AircraftPerformanceResult {
  query: string;
  matches: AircraftSpec[];
  summaries: string[];
  notes: string[];
  metadata: DataProvenance;
}

function fromFaa(aircraft: FaaAircraft): AircraftSpec {
  return {
    icaoType: aircraft.icaoCode,
    manufacturer: aircraft.manufacturer,
    model: aircraft.model,
    engineType: aircraft.engineType,
    engineCount: aircraft.numEngines,
    approachCategory: aircraft.approachCategory,
    approachSpeedKt: aircraft.approachSpeedKts,
    wingspanFt: aircraft.wingspanFt,
    lengthFt: aircraft.lengthFt,
    tailHeightFt: aircraft.tailHeightFt,
    maxTakeoffWeightLbs: aircraft.mtowLbs,
    maxLandingWeightLbs: aircraft.mlwLbs,
    wakeTurbulenceCategory: aircraft.wakeTurbulence.trim(),
    weightClass: aircraft.weightClass,
    performanceVariants: [],
    typicalCruiseFuelFlowPph: typicalCruiseFuelFlowPph(aircraft.icaoCode),
    source: "FAA Aircraft Characteristics Database",
  };
}

function fromNinjasOnly(performance: PerformanceData, manufacturer: string, model: string) {
  const spec: AircraftSpec = {
    icaoType: null,
    manufacturer,
    model,
    engineType: null,
    engineCount: null,
    approachCategory: null,
    approachSpeedKt: null,
    wingspanFt: null,
    lengthFt: null,
    tailHeightFt: null,
    maxTakeoffWeightLbs: null,
    maxLandingWeightLbs: null,
    wakeTurbulenceCategory: null,
    weightClass: null,
    performanceVariants: [performance],
    typicalCruiseFuelFlowPph: null,
    source: "API Ninjas",
  };
  return spec;
}

/** API Ninjas query for a type: the FAA model number when there is one (737-800, 172), else the text given. */
function ninjasQuery(input: GetAircraftPerformanceInput, faa: FaaAircraft | undefined) {
  if (!faa) return { manufacturer: input.manufacturer, model: input.aircraftType };
  const modelNumber = /\d{3}[-\w]*/.exec(faa.model)?.[0];
  return { manufacturer: faa.manufacturer.toLowerCase(), model: modelNumber ?? faa.model };
}

async function withPerformance(
  input: GetAircraftPerformanceInput,
  matches: AircraftSpec[],
  faa: FaaAircraft | undefined,
): Promise<{ matches: AircraftSpec[]; note: string }> {
  const apiKey = process.env.API_NINJAS_KEY;
  if (!apiKey)
    return { matches, note: "Set API_NINJAS_KEY to add cruise speed, range and ceiling." };
  try {
    const found = await queryApiNinjas(apiKey, ninjasQuery(input, faa));
    if (found.length === 0)
      return { matches, note: "API Ninjas has no performance data for this type." };
    const [primary, ...rest] = matches;
    if (primary) {
      const performanceVariants = found.map(performanceOf);
      return { matches: [{ ...primary, performanceVariants }, ...rest], note: "" };
    }
    return {
      matches: found
        .slice(0, input.maxResults)
        .map((item) => fromNinjasOnly(performanceOf(item), item.manufacturer, item.model)),
      note: "",
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { matches, note: `API Ninjas unavailable (${reason}); FAA data only.` };
  }
}

/** "cruise 124 kt", or "cruise 115-140 kt" across the variants. */
function cruiseRange(variants: readonly PerformanceData[]): string | null {
  const speeds = variants
    .map((variant) => variant.cruiseSpeedKt)
    .filter((speed): speed is number => speed !== null);
  if (speeds.length === 0) return null;
  const [low, high] = [Math.min(...speeds), Math.max(...speeds)];
  return low === high ? `cruise ${String(low)} kt` : `cruise ${String(low)}-${String(high)} kt`;
}

function summaryOf(spec: AircraftSpec): string {
  const facts = [
    spec.engineType,
    spec.engineCount === null ? null : `${String(spec.engineCount)} eng`,
    spec.approachCategory === null ? null : `Cat ${spec.approachCategory}`,
    spec.wakeTurbulenceCategory,
    cruiseRange(spec.performanceVariants),
  ].filter((fact): fact is string => fact !== null && fact !== "");
  const name = `${spec.icaoType ? `[${spec.icaoType}] ` : ""}${spec.manufacturer} ${spec.model}`;
  return facts.length > 0 ? `${name} (${facts.join(", ")})` : name;
}

/**
 * FAA characteristics for an exact type designator or a name search, plus API Ninjas performance
 * for the first match (every variant API Ninjas lists) when its key is set. No estimated values.
 */
export async function getAircraftPerformance(
  input: GetAircraftPerformanceInput,
): Promise<AircraftPerformanceResult> {
  const faa = await findFaaAircraft(input);
  const enriched = await withPerformance(input, faa.map(fromFaa), faa[0]);
  if (enriched.matches.length === 0)
    throw new Error(
      `No aircraft found for "${input.aircraftType}". Try the ICAO type designator, e.g. C172, B738, A320.`,
    );
  return {
    query: input.aircraftType,
    matches: enriched.matches,
    summaries: enriched.matches.map(summaryOf),
    notes: [
      enriched.note,
      enriched.matches.some((match) => match.typicalCruiseFuelFlowPph !== null)
        ? TYPICAL_FUEL_FLOW_NOTE
        : "",
    ].filter((note) => note !== ""),
    metadata: dataProvenance("faaAircraft"),
  };
}
