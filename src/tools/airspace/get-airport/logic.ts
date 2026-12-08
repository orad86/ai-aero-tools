// get_airport: one airport's position, elevation, runways and frequencies from aviationweather.gov,
// with the bundled OurAirports entry as the fallback when the API has no record or does not answer.

import { variationAt } from "../../navigation/shared/route-legs";
import { MAGNETIC_MODEL } from "../../../utils/magnetic/wmm";
import { findBundledAirport, type AirportType } from "../shared/airport-lookup";
import { fetchAwcAirport, type AwcAirport, type Frequency, type Runway } from "./awc-airport";
import type { GetAirportInput } from "./schema";

export interface AirportResult {
  icao: string;
  iata: string | null;
  name: string;
  country: string | null;
  /** OurAirports type, when the bundled database has the airport. */
  type: AirportType | null;
  hasScheduledService: boolean | null;
  latitude: number;
  longitude: number;
  elevationFt: number | null;
  /** WMM2025 at the airport reference point, east positive; null outside the model's dates. */
  magneticVariationDeg: number | null;
  runways: Runway[];
  frequencies: Frequency[];
  source: "aviationweather.gov" | "OurAirports (bundled)";
  notes: string[];
  metadata: { magneticModel: string };
}

type Bundled = Awaited<ReturnType<typeof findBundledAirport>>;

async function awcOrFailure(
  icao: string,
): Promise<{ record: AwcAirport | null; failure?: string }> {
  try {
    return { record: await fetchAwcAirport(icao) };
  } catch (error) {
    return { record: null, failure: error instanceof Error ? error.message : String(error) };
  }
}

function fromAwc(
  record: AwcAirport,
  bundled: Bundled,
): Omit<AirportResult, "magneticVariationDeg" | "metadata"> {
  return {
    ...record,
    name: record.name ?? bundled?.name ?? record.icao,
    type: bundled?.type ?? null,
    hasScheduledService: bundled?.hasScheduledService ?? null,
    source: "aviationweather.gov",
    notes:
      record.runways.length === 0 ? ["aviationweather.gov lists no runways for this airport."] : [],
  };
}

function fromBundled(
  bundled: NonNullable<Bundled>,
  failure: string | undefined,
): Omit<AirportResult, "magneticVariationDeg" | "metadata"> {
  const reason = failure
    ? `aviationweather.gov did not answer (${failure})`
    : "aviationweather.gov has no record of this airport";
  return {
    icao: bundled.icao,
    iata: null,
    name: bundled.name,
    country: null,
    type: bundled.type,
    hasScheduledService: bundled.hasScheduledService,
    latitude: bundled.latitude,
    longitude: bundled.longitude,
    elevationFt: null,
    runways: [],
    frequencies: [],
    source: "OurAirports (bundled)",
    notes: [
      `${reason}: position and type come from the bundled OurAirports data, which has no elevation, runways or frequencies.`,
    ],
  };
}

/** The airport, from aviationweather.gov or else the bundled database. Throws when neither has it. */
export async function getAirport(input: GetAirportInput, now = new Date()): Promise<AirportResult> {
  const [{ record, failure }, bundled] = await Promise.all([
    awcOrFailure(input.icao),
    findBundledAirport(input.icao),
  ]);
  let base: Omit<AirportResult, "magneticVariationDeg" | "metadata">;
  if (record) base = fromAwc(record, bundled);
  else if (bundled) base = fromBundled(bundled, failure);
  else {
    throw new Error(
      failure
        ? `aviationweather.gov did not answer (${failure}) and ${input.icao} is not in the bundled airport database.`
        : `No airport ${input.icao}: neither aviationweather.gov nor the bundled airport database has it. Check the code, or search by position with find_nearby_airports.`,
    );
  }
  const variation = variationAt(base, now);
  const notes =
    variation === null
      ? [...base.notes, "Magnetic variation is null: WMM2025 covers 2025.0-2030.0."]
      : base.notes;
  return {
    ...base,
    magneticVariationDeg: variation,
    notes,
    metadata: { magneticModel: MAGNETIC_MODEL },
  };
}
