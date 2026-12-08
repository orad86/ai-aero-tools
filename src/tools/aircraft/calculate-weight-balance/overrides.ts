// profileOverrides: the caller's changes laid over a profile (built-in or their own). A station is
// changed by id or added; every other field given replaces the profile's. The result names each change.

import type { AircraftProfile, ProfileOverrides, Station } from "./schema";

type StationChange = NonNullable<ProfileOverrides["stations"]>[number];

/** The fields of `value` that are set. */
function definedFields<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== undefined),
  ) as Partial<T>;
}

function newStation(change: StationChange): Station {
  if (change.name === undefined || change.armIn === undefined)
    throw new Error(
      `Station "${change.id}" is not in the profile: a new station needs name and armIn.`,
    );
  return { ...change, name: change.name, armIn: change.armIn };
}

function mergedStations(stations: readonly Station[], changes: readonly StationChange[]) {
  const merged = stations.map((station) => {
    const change = changes.find((item) => item.id === station.id);
    return change ? { ...station, ...definedFields(change) } : station;
  });
  const added = changes
    .filter((change) => !stations.some((station) => station.id === change.id))
    .map(newStation);
  return [...merged, ...added];
}

/** The profile with the overrides applied; the profile itself when there are none. */
export function applyOverrides(
  profile: AircraftProfile,
  overrides: ProfileOverrides | undefined,
): AircraftProfile {
  if (!overrides) return profile;
  const { stations, ...fields } = overrides;
  return {
    ...profile,
    ...definedFields(fields),
    stations: mergedStations(profile.stations, stations ?? []),
  };
}

/** Each field changed, e.g. "stations.pilot.armIn" or "maxTakeoffWeightLbs". */
export function overriddenFields(overrides: ProfileOverrides | undefined): string[] {
  if (!overrides) return [];
  const { stations, ...fields } = overrides;
  const stationFields = (stations ?? []).flatMap((change) =>
    Object.keys(definedFields(change))
      .filter((key) => key !== "id")
      .map((key) => `stations.${change.id}.${key}`),
  );
  return [...stationFields, ...Object.keys(definedFields(fields))];
}
