// Station loads → weighed rows (weight × arm = moment; no moment where the arm is unknown), with the
// per-station checks.

import type { AircraftProfile, Station, StationLoad } from "./schema";

export interface LoadRow {
  item: string;
  station?: string;
  weightLbs: number;
  /** null: the arm is not known (a weights-only profile), so neither is the moment. */
  armIn: number | null;
  momentLbIn: number | null;
}

export interface Check {
  name: string;
  status: "pass" | "fail";
  details: string;
}

export const row = (item: string, weightLbs: number, armIn: number | undefined): LoadRow => ({
  item,
  weightLbs,
  armIn: armIn ?? null,
  momentLbIn: armIn === undefined ? null : weightLbs * armIn,
});

function stationOf(profile: AircraftProfile, id: string): Station {
  const found = profile.stations.find((candidate) => candidate.id === id);
  if (found) return found;
  const ids = profile.stations.map((candidate) => candidate.id).join(", ");
  throw new Error(`Unknown station "${id}". Stations of ${profile.name}: ${ids}.`);
}

/** The station arm, or the load's own arm where the station allows a range (adjustable seat, baggage area). */
function armFor(station: Station, load: StationLoad): number | undefined {
  if (load.armIn === undefined) return station.armIn;
  const range = station.armRangeIn;
  if (!range)
    throw new Error(
      `${station.name} has a fixed arm of ${String(station.armIn ?? "unknown")} in; leave armIn out for this station.`,
    );
  if (load.armIn < range[0] || load.armIn > range[1])
    throw new Error(
      `armIn ${String(load.armIn)} is outside ${station.name} (${String(range[0])}-${String(range[1])} in).`,
    );
  return load.armIn;
}

/** One row per load, in the order given. Throws on an unknown station or an arm it does not allow. */
export function loadRows(profile: AircraftProfile, loads: readonly StationLoad[]): LoadRow[] {
  return loads
    .filter((load) => load.weightLbs > 0)
    .map((load) => {
      const station = stationOf(profile, load.station);
      const armIn = armFor(station, load);
      if (armIn === undefined && profile.cgEnvelope)
        throw new Error(
          `${station.name} has no arm: give its armIn (profileOverrides.stations); this profile has a CG envelope to check.`,
        );
      const weighed = row(load.label ?? station.name, load.weightLbs, armIn);
      return { ...weighed, station: station.id };
    });
}

const totalAt = (rows: readonly LoadRow[], ids: readonly string[]) =>
  rows
    .filter((item) => item.station !== undefined && ids.includes(item.station))
    .reduce((sum, item) => sum + item.weightLbs, 0);

/** Station maximums and combined limits (e.g. baggage areas together). */
export function stationChecks(profile: AircraftProfile, rows: readonly LoadRow[]): Check[] {
  const single = profile.stations
    .filter((station) => station.maxWeightLbs !== undefined)
    .map((station) => limitCheck(station.name, totalAt(rows, [station.id]), station.maxWeightLbs));
  const nameOf = (id: string) => profile.stations.find((station) => station.id === id)?.name ?? id;
  const combined = profile.combinedLimits.map((limit) =>
    limitCheck(
      limit.stationIds.map(nameOf).join(" + "),
      totalAt(rows, limit.stationIds),
      limit.maxWeightLbs,
    ),
  );
  return [...single, ...combined].filter((check) => check.details !== "");
}

function limitCheck(name: string, loadLbs: number, maxLbs: number | undefined): Check {
  if (maxLbs === undefined || loadLbs === 0) return { name, status: "pass", details: "" };
  const isOver = loadLbs > maxLbs;
  return {
    name,
    status: isOver ? "fail" : "pass",
    details: `${name}: ${String(round(loadLbs))} lbs ${isOver ? ">" : "≤"} ${String(maxLbs)} lbs`,
  };
}

const round = (value: number) => Math.round(value * 10) / 10;
