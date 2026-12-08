// Centralized input validation utilities for aviation tools

/**
 * Validate ICAO airport code (4 uppercase letters or alphanumeric).
 * Returns the uppercased code if valid, throws with actionable message if not.
 */
export function validateICAO(code: string, fieldName = "ICAO code"): string {
  if (!code || typeof code !== "string") {
    throw new Error(`${fieldName} is required and must be a string`);
  }
  const upper = code.toUpperCase().trim();
  if (!/^[A-Z]{4}$/.test(upper)) {
    throw new Error(
      `Invalid ${fieldName}: "${code}". Expected a 4-letter ICAO code (e.g., KJFK, EGLL). ` +
        `If you have an IATA code like "JFK", convert it to ICAO first.`,
    );
  }
  return upper;
}

/**
 * Normalize and validate an ICAO code without throwing — returns null if invalid.
 */
export function normalizeICAO(code: string): string | null {
  if (!code || typeof code !== "string") return null;
  const upper = code.toUpperCase().trim();
  return /^[A-Z]{4}$/.test(upper) ? upper : null;
}

/**
 * Validate latitude value.
 */
export function validateLatitude(lat: number, fieldName = "latitude"): number {
  if (typeof lat !== "number" || !Number.isFinite(lat)) {
    throw new Error(`${fieldName} must be a finite number, got: ${lat}`);
  }
  if (lat < -90 || lat > 90) {
    throw new Error(`${fieldName} must be between -90 and 90, got: ${lat}`);
  }
  return lat;
}

/**
 * Validate longitude value.
 */
export function validateLongitude(lon: number, fieldName = "longitude"): number {
  if (typeof lon !== "number" || !Number.isFinite(lon)) {
    throw new Error(`${fieldName} must be a finite number, got: ${lon}`);
  }
  if (lon < -180 || lon > 180) {
    throw new Error(`${fieldName} must be between -180 and 180, got: ${lon}`);
  }
  return lon;
}

/**
 * Validate coordinates object.
 */
export function validateCoordinates(
  coords: { latitude: number; longitude: number },
  fieldName = "coordinates",
): { latitude: number; longitude: number } {
  if (!coords || typeof coords !== "object") {
    throw new Error(`${fieldName} must be an object with latitude and longitude`);
  }
  return {
    latitude: validateLatitude(coords.latitude, `${fieldName}.latitude`),
    longitude: validateLongitude(coords.longitude, `${fieldName}.longitude`),
  };
}

/**
 * Validate a waypoint/navaid identifier (1-5 alphanumeric characters).
 */
export function validateWaypointId(id: string, fieldName = "waypoint identifier"): string {
  if (!id || typeof id !== "string") {
    throw new Error(`${fieldName} is required and must be a string`);
  }
  const upper = id.toUpperCase().trim();
  if (!/^[A-Z0-9]{1,5}$/.test(upper)) {
    throw new Error(`Invalid ${fieldName}: "${id}". Expected 1-5 alphanumeric characters.`);
  }
  return upper;
}

/**
 * Validate flight level (e.g., "FL350" or numeric altitude).
 */
export function validateFlightLevel(level: string | number): number {
  if (typeof level === "number") {
    if (!Number.isFinite(level) || level < 0 || level > 60000) {
      throw new Error(`Invalid altitude: ${level}. Must be 0-60000 feet.`);
    }
    return level;
  }
  if (typeof level === "string") {
    const flMatch = level.toUpperCase().match(/^FL(\d{2,3})$/);
    if (flMatch) {
      return parseInt(flMatch[1], 10) * 100;
    }
    const numVal = parseInt(level, 10);
    if (!isNaN(numVal) && numVal >= 0 && numVal <= 60000) {
      return numVal;
    }
  }
  throw new Error(
    `Invalid flight level: "${level}". Expected "FL350" or a numeric altitude in feet.`,
  );
}

/** A group containing "|" followed by a quantifier (+, *, {n}), e.g. "(a|aa)+". */
const QUANTIFIED_GROUP_WITH_ALTERNATION = /\((?:[^()\\]|\\.)*\|(?:[^()\\]|\\.)*\)(?:[+*]|\{\d)/;

/**
 * Check if a regex pattern is safe (no catastrophic backtracking).
 *
 * Conservative: rejects some harmless patterns rather than risk a slow one.
 * - Nested quantifiers: (a+)+, (a*)*, (\w+){2,}
 * - Quantified groups containing alternation: (a|aa)+, (x|y)*
 *   (overlapping alternatives backtrack exponentially)
 */
export function isSafeRegex(pattern: string, maxLength = 200): boolean {
  if (pattern.length > maxLength) return false;
  // Nested quantifiers: a quantifier, optionally a ")", then another quantifier.
  if (/(\+|\*|\{)\)?(\+|\*|\{)/.test(pattern)) return false;
  if (QUANTIFIED_GROUP_WITH_ALTERNATION.test(pattern)) return false;
  // Quantified non-capturing / lookaround groups: (?:...){n}
  if (/\(\?[^)]*\)\{/.test(pattern)) return false;
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}
