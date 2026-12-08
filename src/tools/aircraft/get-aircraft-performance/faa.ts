// Lookups in the bundled FAA Aircraft Characteristics Database (388 types; src/data/data-meta.ts).

import type { GetAircraftPerformanceInput } from "./schema";

export interface FaaAircraft {
  icaoCode: string;
  manufacturer: string;
  model: string;
  engineType: string;
  numEngines: number;
  approachCategory: string;
  approachSpeedKts: number | null;
  wingspanFt: number | null;
  lengthFt: number | null;
  tailHeightFt: number | null;
  mtowLbs: number | null;
  mlwLbs: number | null;
  wakeTurbulence: string;
  weightClass: string;
}

/** As stored: three entries (CL41, COUR, V22) have "N/A" for the approach speed. */
type StoredFaaAircraft = Omit<FaaAircraft, "approachSpeedKts"> & {
  approachSpeedKts: number | string | null;
};

let database: Record<string, FaaAircraft> | undefined;

const normalized = (stored: StoredFaaAircraft): FaaAircraft => ({
  ...stored,
  approachSpeedKts: typeof stored.approachSpeedKts === "number" ? stored.approachSpeedKts : null,
});

/** The database, imported on first use (150 KB). */
async function faaDatabase(): Promise<Record<string, FaaAircraft>> {
  if (database) return database;
  const stored: Record<string, StoredFaaAircraft> = (
    await import("../../../data/faa-aircraft-database.json")
  ).default;
  database = Object.fromEntries(
    Object.entries(stored).map(([code, aircraft]) => [code, normalized(aircraft)]),
  );
  return database;
}

const haystack = (aircraft: FaaAircraft) =>
  `${aircraft.icaoCode} ${aircraft.manufacturer} ${aircraft.model}`.toLowerCase();

/**
 * An exact type designator gives that type alone. Otherwise every word of the query must appear in
 * the designator, manufacturer or model; designators that start with the query come first.
 */
export async function findFaaAircraft(input: GetAircraftPerformanceInput): Promise<FaaAircraft[]> {
  const all = await faaDatabase();
  const exact = all[input.aircraftType.toUpperCase()];
  if (exact) return [exact];
  const words = input.aircraftType.toLowerCase().split(/\s+/).filter(Boolean);
  const maker = input.manufacturer?.toLowerCase();
  const prefix = input.aircraftType.toUpperCase();
  return Object.values(all)
    .filter((aircraft) => words.every((word) => haystack(aircraft).includes(word)))
    .filter((aircraft) => !maker || aircraft.manufacturer.toLowerCase().includes(maker))
    .sort(
      (first, second) =>
        Number(second.icaoCode.startsWith(prefix)) - Number(first.icaoCode.startsWith(prefix)) ||
        first.icaoCode.localeCompare(second.icaoCode),
    )
    .slice(0, input.maxResults);
}
