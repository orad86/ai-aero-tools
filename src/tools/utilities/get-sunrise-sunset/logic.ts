// get_sunrise_sunset: sunrise, sunset, civil twilight and solar noon for a place and day, computed
// with the NOAA solar position algorithm (no network).

import {
  CIVIL_TWILIGHT_ZENITH_DEG,
  julianDayOf,
  solarNoonMin,
  SUNRISE_ZENITH_DEG,
  sunEventMin,
  type Place,
  type SunEvent,
} from "./solar";
import type { GetSunriseSunsetInput } from "./schema";

const HIGH_LATITUDE_DEG = 72;

export interface SunriseSunsetResult {
  latitude: number;
  longitude: number;
  date: string;
  /** ISO 8601 UTC, to the second; null when the sun does not rise or set that day (see notes). */
  sunriseUtc: string | null;
  sunsetUtc: string | null;
  /** Start of morning and end of evening civil twilight (sun 6° below the horizon). */
  civilTwilightStartUtc: string | null;
  civilTwilightEndUtc: string | null;
  solarNoonUtc: string;
  /** Sunrise to sunset, minutes: 1440 under the midnight sun, 0 in polar night. */
  dayLengthMin: number;
  method: string;
  notes: string[];
}

function isoAt(date: string, minutes: number): string {
  const ms = Date.parse(`${date}T00:00:00Z`) + Math.round(minutes * 60) * 1000;
  return new Date(ms).toISOString().replace(".000Z", "Z");
}

const timeOf = (date: string, event: SunEvent) =>
  typeof event === "number" ? isoAt(date, event) : null;

function dayLengthMin(rise: SunEvent, set: SunEvent): number {
  if (typeof rise === "number" && typeof set === "number") return Math.round(set - rise);
  // On the first or last day of midnight sun one crossing can exist without the other.
  return rise === "always_above" || set === "always_above" ? 1440 : 0;
}

function eventNotes(rise: SunEvent, twilightStart: SunEvent, latitude: number): string[] {
  const notes: string[] = [];
  if (rise === "always_above")
    notes.push("The sun stays above the horizon all day (midnight sun).");
  if (rise === "always_below") notes.push("The sun stays below the horizon all day (polar night).");
  if (twilightStart === "always_above" && rise !== "always_above")
    notes.push("The sun never goes 6° below the horizon: civil twilight lasts all night.");
  if (twilightStart === "always_below")
    notes.push("The sun never comes within 6° of the horizon: no civil twilight.");
  if (Math.abs(latitude) > HIGH_LATITUDE_DEG)
    notes.push("Beyond 72° of latitude the times can be off by up to about ten minutes.");
  return notes;
}

/** Sun times for the place and day. */
export function getSunriseSunset(
  input: GetSunriseSunsetInput,
  now = new Date(),
): SunriseSunsetResult {
  const date = input.date ?? now.toISOString().slice(0, 10);
  const place: Place = { latitudeDeg: input.latitude, longitudeDeg: input.longitude };
  const julianDay = julianDayOf(date);
  const at = (zenithDeg: number, isMorning: boolean) =>
    sunEventMin(place, julianDay, { zenithDeg, isMorning });
  const rise = at(SUNRISE_ZENITH_DEG, true);
  const set = at(SUNRISE_ZENITH_DEG, false);
  const twilightStart = at(CIVIL_TWILIGHT_ZENITH_DEG, true);
  const twilightEnd = at(CIVIL_TWILIGHT_ZENITH_DEG, false);
  return {
    latitude: input.latitude,
    longitude: input.longitude,
    date,
    sunriseUtc: timeOf(date, rise),
    sunsetUtc: timeOf(date, set),
    civilTwilightStartUtc: timeOf(date, twilightStart),
    civilTwilightEndUtc: timeOf(date, twilightEnd),
    solarNoonUtc: isoAt(date, solarNoonMin(place, julianDay)),
    dayLengthMin: dayLengthMin(rise, set),
    method:
      "NOAA solar position algorithm (Meeus), sea level, standard refraction (sunrise/sunset at 90.833° zenith, civil twilight at 96°).",
    notes: [
      ...eventNotes(rise, twilightStart, input.latitude),
      "Night per 14 CFR 1.1 (and EASA): from the end of evening civil twilight to the start of morning civil twilight.",
    ],
  };
}
