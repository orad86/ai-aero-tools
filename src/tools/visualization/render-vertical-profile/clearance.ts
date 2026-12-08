// Least terrain clearance along the profile: the planned altitude minus terrain, both
// interpolated linearly, checked at every terrain sample and profile point strictly between the
// first and last profile points (departure and arrival sit on the ground, at zero clearance).
// Both lines are piecewise linear, so their difference is least at one of those points. Where a
// line steps (two samples at one distance), the profile counts at its lower value and the terrain
// at its higher one, so a step never hides the least clearance.

export interface DistanceValue {
  distanceNm: number;
  value: number;
}

export interface TerrainClearance {
  /** Planned altitude minus terrain at the closest point, feet (negative: below terrain). */
  minimumFt: number;
  atDistanceNm: number;
}

/** Every value the line takes at a distance (several where it steps); empty outside the samples. */
export function valuesAt(samples: readonly DistanceValue[], distanceNm: number): number[] {
  const values: number[] = [];
  for (let index = 1; index < samples.length; index++) {
    const before = samples[index - 1];
    const after = samples[index];
    if (!before || !after) continue;
    if (distanceNm < before.distanceNm || distanceNm > after.distanceNm) continue;
    const span = after.distanceNm - before.distanceNm;
    if (span === 0) values.push(before.value, after.value);
    else
      values.push(
        before.value + ((after.value - before.value) * (distanceNm - before.distanceNm)) / span,
      );
  }
  return values;
}

/** Distances of every sample strictly between the first and last profile points. */
function checkDistances(
  profile: readonly DistanceValue[],
  terrain: readonly DistanceValue[],
): number[] {
  const start = profile[0]?.distanceNm ?? 0;
  const end = profile[profile.length - 1]?.distanceNm ?? 0;
  return [...profile, ...terrain]
    .map((sample) => sample.distanceNm)
    .filter((distanceNm) => distanceNm > start && distanceNm < end);
}

/** The least clearance between the first and last profile points where terrain is given; null when none. */
export function terrainClearance(
  profile: readonly DistanceValue[],
  terrain: readonly DistanceValue[],
): TerrainClearance | null {
  const distances = checkDistances(profile, terrain);
  let lowest: TerrainClearance | null = null;
  for (const distanceNm of distances) {
    const altitudes = valuesAt(profile, distanceNm);
    const elevations = valuesAt(terrain, distanceNm);
    if (altitudes.length === 0 || elevations.length === 0) continue;
    const clearance = Math.min(...altitudes) - Math.max(...elevations);
    if (!lowest || clearance < lowest.minimumFt)
      lowest = { minimumFt: clearance, atDistanceNm: distanceNm };
  }
  return (
    lowest && {
      minimumFt: Math.round(lowest.minimumFt),
      atDistanceNm: Math.round(lowest.atDistanceNm * 10) / 10,
    }
  );
}
