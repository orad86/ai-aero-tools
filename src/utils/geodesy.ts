// Spherical-earth geodesy on { latitude, longitude } points (decimal degrees).
// Formulas: Ed Williams, "Aviation Formulary" (great-circle distance, course, intermediate
// point, destination point). Earth radius 3440.065 NM (mean radius, 6371 km).

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export const EARTH_RADIUS_NM = 3440.065;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const toDegrees = (radians: number) => (radians * 180) / Math.PI;

/** Normalises a longitude to [-180, 180). */
export function normalizeLongitude(longitude: number): number {
  return ((((longitude + 180) % 360) + 360) % 360) - 180;
}

/** Normalises a bearing to [0, 360). */
export function normalizeBearing(bearing: number): number {
  return ((bearing % 360) + 360) % 360;
}

/** Great-circle distance (haversine), nautical miles. */
export function distanceNm(from: GeoPoint, to: GeoPoint): number {
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);
  const deltaLat = lat2 - lat1;
  const deltaLon = toRadians(to.longitude - from.longitude);
  const a =
    Math.sin(deltaLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return 2 * EARTH_RADIUS_NM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Initial great-circle course from `from` to `to`, degrees true [0, 360). */
export function initialBearingDeg(from: GeoPoint, to: GeoPoint): number {
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);
  const deltaLon = toRadians(to.longitude - from.longitude);
  const y = Math.sin(deltaLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLon);
  return normalizeBearing(toDegrees(Math.atan2(y, x)));
}

/** The point `fraction` (0–1) of the way along the great circle from `from` to `to`. */
export function intermediatePoint(from: GeoPoint, to: GeoPoint, fraction: number): GeoPoint {
  const angular = distanceNm(from, to) / EARTH_RADIUS_NM;
  if (angular === 0) return { latitude: from.latitude, longitude: from.longitude };
  const lat1 = toRadians(from.latitude);
  const lon1 = toRadians(from.longitude);
  const lat2 = toRadians(to.latitude);
  const lon2 = toRadians(to.longitude);
  const a = Math.sin((1 - fraction) * angular) / Math.sin(angular);
  const b = Math.sin(fraction * angular) / Math.sin(angular);
  const x = a * Math.cos(lat1) * Math.cos(lon1) + b * Math.cos(lat2) * Math.cos(lon2);
  const y = a * Math.cos(lat1) * Math.sin(lon1) + b * Math.cos(lat2) * Math.sin(lon2);
  const z = a * Math.sin(lat1) + b * Math.sin(lat2);
  return {
    latitude: toDegrees(Math.atan2(z, Math.sqrt(x * x + y * y))),
    longitude: normalizeLongitude(toDegrees(Math.atan2(y, x))),
  };
}

/** The point reached from `from` after `distance` NM on initial course `bearing` (degrees true). */
export function destinationPoint(from: GeoPoint, bearing: number, distance: number): GeoPoint {
  const angular = distance / EARTH_RADIUS_NM;
  const course = toRadians(bearing);
  const lat1 = toRadians(from.latitude);
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(course),
  );
  const lon2 =
    toRadians(from.longitude) +
    Math.atan2(
      Math.sin(course) * Math.sin(angular) * Math.cos(lat1),
      Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
    );
  return { latitude: toDegrees(lat2), longitude: normalizeLongitude(toDegrees(lon2)) };
}

/**
 * Position of `point` relative to the great circle `from` → `to` (Aviation Formulary, cross-track
 * and along-track distance). crossTrackNm is positive when the point is right of the course.
 */
export function trackOffsetsNm(
  point: GeoPoint,
  from: GeoPoint,
  to: GeoPoint,
): { crossTrackNm: number; alongTrackNm: number } {
  const angular = distanceNm(from, point) / EARTH_RADIUS_NM;
  const relative = toRadians(initialBearingDeg(from, point) - initialBearingDeg(from, to));
  const crossTrack = Math.asin(Math.sin(angular) * Math.sin(relative));
  const along = Math.acos(Math.min(1, Math.cos(angular) / Math.cos(crossTrack)));
  return {
    crossTrackNm: crossTrack * EARTH_RADIUS_NM,
    alongTrackNm: (Math.cos(relative) < 0 ? -along : along) * EARTH_RADIUS_NM,
  };
}

/** Smallest angle between two bearings, degrees [0, 180]. */
export function angleBetweenDeg(first: number, second: number): number {
  const difference = Math.abs(normalizeBearing(first) - normalizeBearing(second));
  return difference > 180 ? 360 - difference : difference;
}

/** Rounds to `decimals` places. */
export function round(value: number, decimals = 0): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
