// Where each bundled dataset comes from, and how old it is.
// Tools return dataProvenance() in their output so callers can judge the data.

import { airacCycleAt, airacCycleIndex } from "../utils/airac-cycle";

export type DatasetId =
  | "airwayGraph"
  | "airwaySupplement"
  | "waypoints"
  | "usFixes"
  | "airports"
  | "runwayLengths"
  | "cvfr"
  | "landPolygons"
  | "countries"
  | "faaAircraft";

export interface DatasetMeta {
  /** Value returned as `dataSource` in tool output. */
  dataSource: string;
  source: string;
  license: string;
  /** When the dataset was built (ISO 8601). */
  builtAt: string;
  /** Aeronautical data that changes every AIRAC cycle, so it goes stale. */
  followsAirac: boolean;
  /** No longer rebuildable: its source is gone. */
  frozen: boolean;
}

export const DATASETS: Record<DatasetId, DatasetMeta> = {
  airwayGraph: {
    dataSource: "bundled_airway_graph",
    source: "airac.net (discontinued); ICAO regions L*, O*, H*",
    license: "Unverified: derived from airac.net",
    builtAt: "2026-05-03T20:23:21.278Z",
    followsAirac: true,
    frozen: true,
  },
  airwaySupplement: {
    dataSource: "airway_supplement",
    source:
      "FAA NASR 28-day subscription (US airways with their altitude limits, North American Routes), UK / Irish AIP ENR 4.4 (North Atlantic entry, exit and landfall points, free-route points) and ENR 2.2 (free-route areas), AIRAC 2026-11-26; scripts/build-airway-supplement.ts",
    license: "FAA NASR: public domain; UK and Irish AIP: state AIPs, reproduced for planning",
    builtAt: "2026-11-26T00:00:00.000Z",
    followsAirac: true,
    frozen: false,
  },
  waypoints: {
    dataSource: "bundled_waypoint_database",
    source: "aviation-waypoints dataset plus a supplementary waypoint list",
    license: "Unverified",
    builtAt: "2026-02-15T22:35:43.298Z",
    followsAirac: true,
    frozen: true,
  },
  usFixes: {
    dataSource: "faa_nasr_fixes",
    source:
      "FAA NASR 28-day subscription, FIX (every fix the FAA publishes), AIRAC 2026-12-24; scripts/build-us-fixes.ts",
    license: "Public domain",
    builtAt: "2026-12-24T00:00:00.000Z",
    followsAirac: true,
    frozen: false,
  },
  airports: {
    dataSource: "bundled_airport_database",
    source:
      "OurAirports airports.csv, the airports with an ICAO code (https://ourairports.com/data/); scripts/build-airports.ts",
    license: "Public domain",
    builtAt: "2027-01-01T00:36:03.807Z",
    followsAirac: false,
    frozen: false,
  },
  runwayLengths: {
    dataSource: "ourairports_runways",
    source:
      "OurAirports runways.csv, longest open runway per airport (https://ourairports.com/data/); scripts/build-runway-lengths.ts",
    license: "Public domain",
    builtAt: "2026-12-13T00:00:00.000Z",
    followsAirac: false,
    frozen: false,
  },
  cvfr: {
    dataSource: "iaa_cvfr_catalog",
    source: "Israel Airports Authority AIP, VFR waypoint chart and routes, edition 02-Oct-2025",
    license: "State AIP; reproduced for planning",
    builtAt: "2025-10-02T00:00:00.000Z",
    followsAirac: true,
    frozen: false,
  },
  landPolygons: {
    dataSource: "natural_earth_land_50m",
    source: "Natural Earth 1:50m land polygons (https://www.naturalearthdata.com/)",
    license: "Public domain",
    builtAt: "2026-12-07T09:55:50.009Z",
    followsAirac: false,
    frozen: false,
  },
  countries: {
    dataSource: "natural_earth_admin0_50m",
    source:
      "Natural Earth 1:50m admin-0 countries, de facto boundaries (https://www.naturalearthdata.com/)",
    license: "Public domain",
    builtAt: "2026-12-13T13:59:23.708Z",
    followsAirac: false,
    frozen: false,
  },
  faaAircraft: {
    dataSource: "faa_aircraft_database",
    source: "FAA aircraft characteristics database",
    license: "US Government work, public domain",
    builtAt: "2026-02-24T00:00:00.000Z",
    followsAirac: false,
    frozen: false,
  },
};

/** Aeronautical data older than this many AIRAC cycles is flagged as stale. */
export const MAX_AIRAC_CYCLES_BEHIND = 2;

export interface StaleData {
  cyclesBehind: number;
  warning: string;
}

export interface DataProvenance {
  dataSource: string;
  dataBuiltAt: string;
  /** AIRAC cycle the data was built in, or null for non-aeronautical data. */
  airacCycle: string | null;
  /** Set when aeronautical data is more than MAX_AIRAC_CYCLES_BEHIND cycles old. */
  staleData: StaleData | null;
}

/** Provenance block for tool output: source, build date, AIRAC cycle and a staleness warning. */
export function dataProvenance(id: DatasetId, now: Date = new Date()): DataProvenance {
  const meta = DATASETS[id];
  const builtAt = new Date(meta.builtAt);
  if (!meta.followsAirac) {
    return {
      dataSource: meta.dataSource,
      dataBuiltAt: meta.builtAt,
      airacCycle: null,
      staleData: null,
    };
  }
  const built = airacCycleAt(builtAt);
  const cyclesBehind = airacCycleIndex(now) - airacCycleIndex(builtAt);
  const staleData =
    cyclesBehind > MAX_AIRAC_CYCLES_BEHIND
      ? {
          cyclesBehind,
          warning: `Data is ${cyclesBehind} AIRAC cycles old (cycle ${built.ident}, current ${airacCycleAt(now).ident}). Verify against current charts. Not for operational navigation.`,
        }
      : null;
  return {
    dataSource: meta.dataSource,
    dataBuiltAt: meta.builtAt,
    airacCycle: built.ident,
    staleData,
  };
}
