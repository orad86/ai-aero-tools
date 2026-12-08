// Sun times from the NOAA solar position algorithm (NOAA Global Monitoring Laboratory, "Solar
// Calculation Details", after J. Meeus, Astronomical Algorithms, 2nd ed., 1998). NOAA states the
// times are accurate to about a minute for latitudes within ±72°, and to about ten minutes beyond.

const DEG = Math.PI / 180;
const MINUTES_PER_DAY = 1440;
const JULIAN_DAY_J2000 = 2451545;
const DAYS_PER_JULIAN_CENTURY = 36525;
const UNIX_EPOCH_JULIAN_DAY = 2440587.5;
const MS_PER_DAY = 86_400_000;

/** Sun's zenith angle at sunrise/sunset: 90° plus 34′ of refraction and 16′ of semidiameter. */
export const SUNRISE_ZENITH_DEG = 90.833;
/** Civil twilight: the sun's centre 6° below the horizon. */
export const CIVIL_TWILIGHT_ZENITH_DEG = 96;

const sinDeg = (deg: number) => Math.sin(deg * DEG);
const cosDeg = (deg: number) => Math.cos(deg * DEG);

interface SunState {
  /** Sun's declination, degrees. */
  declinationDeg: number;
  /** Equation of time, minutes (apparent minus mean solar time). */
  equationOfTimeMin: number;
}

/** Declination and equation of time at a Julian day (Meeus, chapters 25 and 28). */
function sunState(julianDay: number): SunState {
  const t = (julianDay - JULIAN_DAY_J2000) / DAYS_PER_JULIAN_CENTURY;
  const meanLongitude = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;
  const meanAnomaly = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const center =
    sinDeg(meanAnomaly) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    sinDeg(2 * meanAnomaly) * (0.019993 - 0.000101 * t) +
    sinDeg(3 * meanAnomaly) * 0.000289;
  const omega = 125.04 - 1934.136 * t;
  const apparentLongitude = meanLongitude + center - 0.00569 - 0.00478 * sinDeg(omega);
  const meanObliquity =
    23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const obliquity = meanObliquity + 0.00256 * cosDeg(omega);
  const declinationDeg = Math.asin(sinDeg(obliquity) * sinDeg(apparentLongitude)) / DEG;
  const y = Math.tan((obliquity / 2) * DEG) ** 2;
  const equationOfTimeRad =
    y * sinDeg(2 * meanLongitude) -
    2 * eccentricity * sinDeg(meanAnomaly) +
    4 * eccentricity * y * sinDeg(meanAnomaly) * cosDeg(2 * meanLongitude) -
    0.5 * y * y * sinDeg(4 * meanLongitude) -
    1.25 * eccentricity * eccentricity * sinDeg(2 * meanAnomaly);
  return { declinationDeg, equationOfTimeMin: (4 * equationOfTimeRad) / DEG };
}

/** Minutes after 00:00 UTC, or which side of that zenith angle the sun stays on all day (midnight sun or polar night). */
export type SunEvent = number | "always_above" | "always_below";

/** Hour angle, degrees, at which the sun reaches the zenith angle; or why it never does. */
function hourAngleDeg(latitudeDeg: number, declinationDeg: number, zenithDeg: number) {
  const cosHourAngle =
    cosDeg(zenithDeg) / (cosDeg(latitudeDeg) * cosDeg(declinationDeg)) -
    Math.tan(latitudeDeg * DEG) * Math.tan(declinationDeg * DEG);
  if (cosHourAngle > 1) return "always_below";
  if (cosHourAngle < -1) return "always_above";
  return Math.acos(cosHourAngle) / DEG;
}

export interface Place {
  latitudeDeg: number;
  /** East positive. */
  longitudeDeg: number;
}

/** Julian day at 00:00 UTC of a YYYY-MM-DD date. */
export function julianDayOf(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / MS_PER_DAY + UNIX_EPOCH_JULIAN_DAY;
}

/**
 * Minutes after 00:00 UTC of the date (negative or over 1440 near the date line) when the sun
 * crosses the zenith angle: morning when isMorning, else evening. Computed twice, the second time
 * with the sun's position at the first answer (NOAA's refinement).
 */
export function sunEventMin(
  place: Place,
  julianDay: number,
  event: { zenithDeg: number; isMorning: boolean },
): SunEvent {
  let minutes = MINUTES_PER_DAY / 2;
  for (let pass = 0; pass < 2; pass++) {
    const sun = sunState(julianDay + minutes / MINUTES_PER_DAY);
    const angle = hourAngleDeg(place.latitudeDeg, sun.declinationDeg, event.zenithDeg);
    if (typeof angle === "string") return angle;
    const signed = event.isMorning ? angle : -angle;
    minutes = 720 - 4 * (place.longitudeDeg + signed) - sun.equationOfTimeMin;
  }
  return minutes;
}

/** Minutes after 00:00 UTC of the date when the sun crosses the meridian. */
export function solarNoonMin(place: Place, julianDay: number): number {
  const first = 720 - 4 * place.longitudeDeg - sunState(julianDay + 0.5).equationOfTimeMin;
  return (
    720 - 4 * place.longitudeDeg - sunState(julianDay + first / MINUTES_PER_DAY).equationOfTimeMin
  );
}
