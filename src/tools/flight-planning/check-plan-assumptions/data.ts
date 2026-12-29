// What the assumptions are checked against. Each report is loaded once, when the first assumption
// asks for it, and shared by the others.

import { fetchTafs, type DecodedTaf } from "../../../utils/weather/aviation-weather";
import { fetchIssuedSigmetLists, type SigmetLists } from "../../../utils/weather/sigmets";
import { fetchAwcAirport } from "../../airspace/get-airport/awc-airport";
import { loadNotams, type LoadedNotams } from "../../airspace/get-notams/sources";
import type { CheckPlanAssumptionsInput } from "./schema";

export interface PlanData {
  taf: (icao: string) => Promise<DecodedTaf | undefined>;
  notams: (icao: string) => Promise<LoadedNotams>;
  sigmets: () => Promise<SigmetLists>;
  /** The airport's runway designators; null when they could not be loaded. */
  runways: (icao: string) => Promise<string[] | null>;
}

/** Calls `load` once per key. */
function once<T>(load: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const loaded = new Map<string, Promise<T>>();
  return (key) => {
    const known = loaded.get(key);
    if (known) return known;
    const started = load(key);
    loaded.set(key, started);
    return started;
  };
}

async function runwaysOf(icao: string): Promise<string[] | null> {
  try {
    const airport = await fetchAwcAirport(icao);
    const designators = (airport?.runways ?? []).flatMap((runway) => runway.designators);
    return designators.length > 0
      ? designators.map((name) => name.padStart(padded(name), "0"))
      : null;
  } catch {
    return null;
  }
}

/** Length with a two-digit number: 2, or 3 with L, C or R. */
const padded = (designator: string): number => (/[LCR]$/.test(designator) ? 3 : 2);

export function planData({ assumptions, preferredSource }: CheckPlanAssumptionsInput): PlanData {
  const tafIcaos = assumptions.flatMap((item) =>
    item.type === "weather_minima" || item.type === "runway_wind" ? [item.icao] : [],
  );
  const tafs = once(() => fetchTafs([...new Set(tafIcaos)]));
  const sigmets = once(() => fetchIssuedSigmetLists());
  /** Until the last window at this location ends. */
  const untilMs = (icao: string) =>
    Math.max(
      ...assumptions.flatMap((item) =>
        item.type === "facility_available" && item.icao === icao ? [Date.parse(item.toUtc)] : [],
      ),
    );
  return {
    taf: async (icao) => (await tafs("all")).get(icao),
    notams: once((icao) =>
      loadNotams({ icao, preferredSource, untilMs: untilMs(icao), isCacheSkipped: true }),
    ),
    sigmets: () => sigmets("all"),
    runways: once(runwaysOf),
  };
}
