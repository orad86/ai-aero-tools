/**
 * Atmosphere & E6B Calculation Utilities
 *
 * Pure functions for standard atmosphere, airspeed conversions, wind triangle,
 * and other E6B flight computer calculations. No external dependencies.
 */

// ── ISA Standard Atmosphere ─────────────────────────────────────────

/** ISA standard temperature at a given altitude (°C). */
export function isaTemperatureC(altitudeFt: number): number {
  if (altitudeFt <= 36089) {
    return 15 - 1.98 * (altitudeFt / 1000);
  }
  return -56.5; // Above tropopause
}

/** ISA standard pressure at a given altitude (hPa). */
export function isaPressureHpa(altitudeFt: number): number {
  if (altitudeFt <= 36089) {
    return 1013.25 * Math.pow(1 - 6.8756e-6 * altitudeFt, 5.2559);
  }
  // Above tropopause: exponential decay from the tropopause pressure
  const tropopausePressure = 1013.25 * Math.pow(1 - 6.8756e-6 * 36089, 5.2559);
  return tropopausePressure * Math.exp(-4.806e-5 * (altitudeFt - 36089));
}

// ── Altitude Calculations ───────────────────────────────────────────

/** Pressure altitude from field elevation and QNH (hPa): rule of thumb, 30 ft per hPa below 1013.25. */
export function pressureAltitude(fieldElevationFt: number, qnhHpa: number): number {
  return Math.round(fieldElevationFt + (1013.25 - qnhHpa) * 30);
}

/** Density altitude from pressure altitude and OAT (°C): rule of thumb, 120 ft per °C above ISA (FAA-H-8083-25C ch. 11). */
export function densityAltitude(pressureAltitudeFt: number, oatC: number): number {
  const isaTempAtPA = isaTemperatureC(pressureAltitudeFt);
  const isaDeviation = oatC - isaTempAtPA;
  return Math.round(pressureAltitudeFt + 120 * isaDeviation);
}

/**
 * True altitude corrected for non-standard temperature: IA × T / T_ISA (kelvin).
 * Approximation: treats the whole indicated altitude as height above the altimeter station,
 * so it overstates the correction where the station is high.
 */
export function trueAltitude(
  indicatedAltitudeFt: number,
  oatC: number,
  stationAltimeterHpa: number,
): number {
  const pressAlt = pressureAltitude(indicatedAltitudeFt, stationAltimeterHpa);
  const isaAtPressAlt = isaTemperatureC(pressAlt);
  const oatK = oatC + 273.15;
  const isaK = isaAtPressAlt + 273.15;
  return Math.round(indicatedAltitudeFt * (oatK / isaK));
}

// ── Airspeed Conversions ────────────────────────────────────────────

/** Speed of sound at 15 °C, knots. The same constant as `machNumber`, so CAS equals TAS at sea level ISA. */
const SEA_LEVEL_SOUND_KT = 38.967 * Math.sqrt(288.15);

/** Impact pressure over static pressure at a subsonic Mach number (isentropic flow, γ = 1.4). */
const impactRatio = (mach: number): number => Math.pow(1 + 0.2 * mach * mach, 3.5) - 1;

/** The inverse of `impactRatio`. */
const machFromImpactRatio = (ratio: number): number =>
  Math.sqrt(5 * (Math.pow(ratio + 1, 1 / 3.5) - 1));

/** Above Mach 1 a shock forms ahead of the pitot tube and the subsonic equations no longer hold. */
function assertSubsonic(mach: number): void {
  if (mach > 1)
    throw new Error(
      `These inputs give Mach ${mach.toFixed(2)}; the CAS/TAS conversion covers subsonic flight only (up to Mach 1). Check the airspeed, pressureAltitudeFt and oatC.`,
    );
}

/**
 * Mach number from CAS, compressibility included: CAS gives the impact pressure at sea level ISA, and
 * impact pressure over the static pressure at the pressure altitude gives Mach. Not rounded.
 */
export function machFromCas(casKt: number, pressureAltitudeFt: number): number {
  const delta = isaPressureHpa(pressureAltitudeFt) / 1013.25;
  const mach = machFromImpactRatio(impactRatio(casKt / SEA_LEVEL_SOUND_KT) / delta);
  assertSubsonic(mach);
  return mach;
}

/** True airspeed from CAS: `machFromCas` times the speed of sound at `oatC`, the static air temperature. */
export function tasFromCas(casKt: number, pressureAltitudeFt: number, oatC: number): number {
  return Math.round(machFromCas(casKt, pressureAltitudeFt) * 38.967 * Math.sqrt(oatC + 273.15));
}

/** Calibrated airspeed from true airspeed: the inverse of `tasFromCas`. */
export function casFromTas(tasKt: number, pressureAltitudeFt: number, oatC: number): number {
  const delta = isaPressureHpa(pressureAltitudeFt) / 1013.25;
  const mach = tasKt / (38.967 * Math.sqrt(oatC + 273.15));
  assertSubsonic(mach);
  return Math.round(SEA_LEVEL_SOUND_KT * machFromImpactRatio(impactRatio(mach) * delta));
}

/** Mach number from TAS (knots) and OAT (°C). */
export function machNumber(tasKt: number, oatC: number): number {
  const speedOfSound = 38.967 * Math.sqrt(oatC + 273.15);
  return Math.round((tasKt / speedOfSound) * 1000) / 1000;
}

/** Speed of sound in knots at a given OAT (°C). */
export function speedOfSoundKt(oatC: number): number {
  return Math.round(38.967 * Math.sqrt(oatC + 273.15));
}

// ── Wind Triangle ───────────────────────────────────────────────────

/**
 * Wind triangle: wind correction angle, ground speed and true heading for a true course
 * (FAA-H-8083-25, chapter 16). Throws when no heading holds the course (crosswind
 * component ≥ TAS) or the ground speed would not be positive (headwind ≥ TAS).
 */
export function windCorrection(
  trueCourse: number,
  tas: number,
  windFromDeg: number,
  windSpeedKt: number,
): { wca: number; gs: number; th: number } {
  // Angle between the course and the direction the wind blows TO.
  const windTo = (windFromDeg + 180) % 360;
  const windAngle = ((windTo - trueCourse) * Math.PI) / 180;
  const crosswind = windSpeedKt * Math.sin(windAngle);
  if (Math.abs(crosswind) >= tas) {
    throw new Error(
      `No heading holds this course: the ${String(Math.round(Math.abs(crosswind)))} kt crosswind component is not less than TAS ${String(tas)} kt.`,
    );
  }
  const wcaRad = Math.asin(-crosswind / tas);
  const gs = tas * Math.cos(wcaRad) + windSpeedKt * Math.cos(windAngle);
  if (gs <= 0) {
    throw new Error(
      `Ground speed would be ${String(Math.round(gs))} kt: the headwind is not less than TAS ${String(tas)} kt.`,
    );
  }
  const wca = (wcaRad * 180) / Math.PI;
  return {
    wca: Math.round(wca),
    gs: Math.round(gs),
    th: Math.round((trueCourse + wca + 360) % 360),
  };
}

/**
 * Crosswind and headwind components for a runway.
 * Positive headwind = on the nose. Positive crosswind = from the right.
 */
export function crosswindComponents(
  runwayHeadingDeg: number,
  windFromDeg: number,
  windSpeedKt: number,
): { headwind: number; crosswind: number } {
  const angleDiff = ((windFromDeg - runwayHeadingDeg) * Math.PI) / 180;
  return {
    headwind: Math.round(windSpeedKt * Math.cos(angleDiff) * 10) / 10,
    crosswind: Math.round(windSpeedKt * Math.sin(angleDiff) * 10) / 10,
  };
}

// ── Off-Course Correction (1-in-60 Rule) ────────────────────────────

/**
 * Off-course correction using the 1-in-60 rule.
 * Returns track error, correction to destination, and total correction in degrees.
 */
export function offCourseCorrection(
  distanceOffCourseNm: number,
  distanceFlownNm: number,
  distanceRemainingNm: number,
): { trackErrorDeg: number; correctionToDestDeg: number; totalCorrectionDeg: number } {
  if (distanceFlownNm <= 0) {
    throw new Error("distanceFlownNm must be positive");
  }
  if (distanceRemainingNm <= 0) {
    throw new Error("distanceRemainingNm must be positive");
  }
  const trackErrorDeg = (distanceOffCourseNm * 60) / distanceFlownNm;
  const correctionToDestDeg = (distanceOffCourseNm * 60) / distanceRemainingNm;
  const totalCorrectionDeg = trackErrorDeg + correctionToDestDeg;
  return {
    trackErrorDeg: Math.round(trackErrorDeg * 10) / 10,
    correctionToDestDeg: Math.round(correctionToDestDeg * 10) / 10,
    totalCorrectionDeg: Math.round(totalCorrectionDeg * 10) / 10,
  };
}

// ── Climb / Descent Planning ────────────────────────────────────────

export interface ClimbDescentResult {
  verticalRateFpm: number;
  timeMinutes: number;
  distanceNm: number;
  gradientDeg: number;
  gradientFtPerNm: number;
}

/**
 * Climb/descent planning: given altitude change and two of {vertical rate, distance, ground speed},
 * compute the missing values including gradient and time.
 */
export function climbDescentPlanning(params: {
  altitudeChangeFt: number;
  verticalRateFpm?: number;
  distanceNm?: number;
  groundSpeedKt?: number;
}): ClimbDescentResult {
  const { altitudeChangeFt, verticalRateFpm, distanceNm, groundSpeedKt } = params;
  const absAltChange = Math.abs(altitudeChangeFt);

  if (verticalRateFpm !== undefined && groundSpeedKt !== undefined) {
    // Compute time and distance
    const absRate = Math.abs(verticalRateFpm);
    if (absRate <= 0) throw new Error("verticalRateFpm must be non-zero");
    const timeMin = absAltChange / absRate;
    const dist = (groundSpeedKt / 60) * timeMin;
    const gradientFtPerNm = absAltChange / dist;
    const gradientDeg = Math.atan(absAltChange / (dist * 6076.12)) * (180 / Math.PI);
    return {
      verticalRateFpm: absRate,
      timeMinutes: Math.round(timeMin * 10) / 10,
      distanceNm: Math.round(dist * 10) / 10,
      gradientDeg: Math.round(gradientDeg * 10) / 10,
      gradientFtPerNm: Math.round(gradientFtPerNm),
    };
  }

  if (distanceNm !== undefined && groundSpeedKt !== undefined) {
    // Compute vertical rate and time
    if (distanceNm <= 0) throw new Error("distanceNm must be positive");
    if (groundSpeedKt <= 0) throw new Error("groundSpeedKt must be positive");
    const timeMin = (distanceNm / groundSpeedKt) * 60;
    const rate = absAltChange / timeMin;
    const gradientFtPerNm = absAltChange / distanceNm;
    const gradientDeg = Math.atan(absAltChange / (distanceNm * 6076.12)) * (180 / Math.PI);
    return {
      verticalRateFpm: Math.round(rate),
      timeMinutes: Math.round(timeMin * 10) / 10,
      distanceNm: Math.round(distanceNm * 10) / 10,
      gradientDeg: Math.round(gradientDeg * 10) / 10,
      gradientFtPerNm: Math.round(gradientFtPerNm),
    };
  }

  if (verticalRateFpm !== undefined && distanceNm !== undefined) {
    // Compute ground speed and time
    const absRate = Math.abs(verticalRateFpm);
    if (absRate <= 0) throw new Error("verticalRateFpm must be non-zero");
    if (distanceNm <= 0) throw new Error("distanceNm must be positive");
    const timeMin = absAltChange / absRate;
    const gs = (distanceNm / timeMin) * 60;
    const gradientFtPerNm = absAltChange / distanceNm;
    const gradientDeg = Math.atan(absAltChange / (distanceNm * 6076.12)) * (180 / Math.PI);
    return {
      verticalRateFpm: absRate,
      timeMinutes: Math.round(timeMin * 10) / 10,
      distanceNm: Math.round(distanceNm * 10) / 10,
      gradientDeg: Math.round(gradientDeg * 10) / 10,
      gradientFtPerNm: Math.round(gradientFtPerNm),
    };
  }

  throw new Error(
    "climb_descent_planning needs altitudeChangeFt and two of: verticalRateFpm, distanceNm, groundSpeedKt. Example: altitudeChangeFt: 3000, verticalRateFpm: 500, groundSpeedKt: 90",
  );
}

// ── Temperature Conversion ──────────────────────────────────────────

export function celsiusToFahrenheit(c: number): number {
  return Math.round((c * 1.8 + 32) * 10) / 10;
}

export function fahrenheitToCelsius(f: number): number {
  return Math.round(((f - 32) / 1.8) * 10) / 10;
}

// ── QNH Conversion Helper ───────────────────────────────────────────

const INHG_PER_HPA = 0.0295299830714;

/** Convert inHg to hPa. */
export function inhgToHpa(inhg: number): number {
  return inhg / INHG_PER_HPA;
}
