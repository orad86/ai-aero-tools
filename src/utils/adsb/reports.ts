// Live ADS-B / MLAT reports in one shape, from the two formats the open sources answer in:
// readsb JSON (adsb.lol, ODbL open data; adsb.fi open data, non-commercial) and OpenSky state vectors
// (https://openskynetwork.github.io/opensky-api/rest.html). Shared by get_aircraft_position and the
// airspace traffic tools.

import { z } from "zod";

import { USER_AGENT } from "../user-agent";

const TIMEOUT_MS = 10_000;
const FT_PER_M = 3.28084;
const KT_PER_MPS = 1.943844;
const FPM_PER_MPS = 196.8504;

export interface AircraftPosition {
  callsign: string | null;
  registration: string | null;
  icao24: string;
  aircraftType: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Pressure altitude (1013.25 hPa), feet. Null on the ground or when not reported. */
  baroAltitudeFt: number | null;
  /** GNSS (geometric) altitude, feet. */
  geoAltitudeFt: number | null;
  isOnGround: boolean;
  groundSpeedKt: number | null;
  /** Track over the ground, degrees true. */
  trackDeg: number | null;
  verticalRateFpm: number | null;
  squawk: string | null;
  /** Seconds since the last position report. */
  positionAgeSec: number | null;
}

/** GET a JSON document with the package User-Agent and a 10 s timeout; throws on a non-2xx answer. */
export async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
  return response.json();
}

const optionalNumber = z.number().nullish();
const readsbAircraft = z.object({
  hex: z.string(),
  flight: z.string().nullish(),
  r: z.string().nullish(),
  t: z.string().nullish(),
  alt_baro: z.union([z.number(), z.literal("ground")]).nullish(),
  alt_geom: optionalNumber,
  gs: optionalNumber,
  track: optionalNumber,
  baro_rate: optionalNumber,
  geom_rate: optionalNumber,
  squawk: z.string().nullish(),
  lat: optionalNumber,
  lon: optionalNumber,
  seen_pos: optionalNumber,
});

/** A readsb answer: adsb.lol puts the list in `ac`, adsb.fi's v2 endpoints in `aircraft`. */
export const readsbResponse = z.object({
  ac: z.array(readsbAircraft).nullish(),
  aircraft: z.array(readsbAircraft).nullish(),
});

const text = (value: string | null | undefined) => {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
};

function fromReadsb(aircraft: z.infer<typeof readsbAircraft>): AircraftPosition {
  return {
    callsign: text(aircraft.flight),
    registration: text(aircraft.r),
    icao24: aircraft.hex.replace(/^~/, "").toLowerCase(),
    aircraftType: text(aircraft.t),
    latitude: aircraft.lat ?? null,
    longitude: aircraft.lon ?? null,
    baroAltitudeFt: typeof aircraft.alt_baro === "number" ? aircraft.alt_baro : null,
    geoAltitudeFt: aircraft.alt_geom ?? null,
    isOnGround: aircraft.alt_baro === "ground",
    groundSpeedKt: aircraft.gs ?? null,
    trackDeg: aircraft.track ?? null,
    verticalRateFpm: aircraft.baro_rate ?? aircraft.geom_rate ?? null,
    squawk: text(aircraft.squawk),
    positionAgeSec: aircraft.seen_pos ?? null,
  };
}

/** Every aircraft in a readsb answer. */
export function readsbPositions(body: unknown): AircraftPosition[] {
  const parsed = readsbResponse.parse(body);
  return (parsed.ac ?? parsed.aircraft ?? []).map(fromReadsb);
}

/** OpenSky state vector: [icao24, callsign, country, timePosition, lastContact, lon, lat, baroAltM, onGround, velocityMps, track, verticalRateMps, sensors, geoAltM, squawk, ...]. */
const openSkyState = z.tuple(
  [
    z.string(),
    z.string().nullable(),
    z.string().nullable(),
    z.number().nullable(),
    z.number().nullable(),
    z.number().nullable(),
    z.number().nullable(),
    z.number().nullable(),
    z.boolean(),
    z.number().nullable(),
    z.number().nullable(),
    z.number().nullable(),
    z.unknown(),
    z.number().nullable(),
    z.string().nullable(),
  ],
  z.unknown(),
);
const openSkyResponse = z.object({ time: z.number(), states: z.array(openSkyState).nullable() });

const scaled = (value: number | null, factor: number, digits = 0) =>
  value === null ? null : Math.round(value * factor * 10 ** digits) / 10 ** digits;

function fromOpenSky(state: z.infer<typeof openSkyState>, time: number): AircraftPosition {
  const [icao24, callsign, , timePosition, , lon, lat, baroM, onGround, mps, track, vrate] = state;
  return {
    callsign: text(callsign),
    registration: null,
    icao24,
    aircraftType: null,
    latitude: lat,
    longitude: lon,
    baroAltitudeFt: scaled(baroM, FT_PER_M),
    geoAltitudeFt: scaled(state[13], FT_PER_M),
    isOnGround: onGround,
    groundSpeedKt: scaled(mps, KT_PER_MPS, 1),
    trackDeg: track,
    verticalRateFpm: scaled(vrate, FPM_PER_MPS),
    squawk: text(state[14]),
    positionAgeSec: timePosition === null ? null : time - timePosition,
  };
}

/** Every state vector in an OpenSky /states/all answer. */
export function openSkyPositions(body: unknown): AircraftPosition[] {
  const parsed = openSkyResponse.parse(body);
  return (parsed.states ?? []).map((state) => fromOpenSky(state, parsed.time));
}

export const ADSB_HOSTS = ["api.adsb.lol", "opendata.adsb.fi", "opensky-network.org"];
