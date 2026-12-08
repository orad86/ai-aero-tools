// Shared fixtures for the airspace tool tests: a fetch stub keyed by URL fragment, readsb aircraft
// placed relative to a point, and aviationweather.gov airport records shaped like the live API.

import { vi } from "vitest";

import { destinationPoint, type GeoPoint } from "../../../src/utils/geodesy";

export type Reply = { status: number; body?: unknown } | Error;

/** Stub fetch: the first fragment found in the URL picks the reply; anything else is a 404. */
export function stubFetch(replies: Record<string, Reply>): string[] {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      calls.push(String(url));
      const key = Object.keys(replies).find((fragment) => String(url).includes(fragment));
      const reply = key ? replies[key] : { status: 404 };
      if (reply instanceof Error) return Promise.reject(reply);
      const status = reply?.status ?? 404;
      const body = status === 204 ? null : JSON.stringify(reply?.body ?? {});
      return Promise.resolve(new Response(body, { status }));
    }),
  );
  return calls;
}

/** LLBG as the bundled database has it. */
export const LLBG: GeoPoint = { latitude: 32.011398, longitude: 34.8867 };

let hexSeed = 0x738000;

/** A readsb aircraft `distanceNm` from `from` on `bearingDeg`. */
export function aircraftAt(
  from: GeoPoint,
  place: { bearingDeg: number; distanceNm: number },
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const position = destinationPoint(from, place.bearingDeg, place.distanceNm);
  hexSeed += 1;
  return {
    hex: hexSeed.toString(16),
    flight: `TST${String(hexSeed % 1000)} `,
    r: "4X-TST",
    t: "A320",
    alt_baro: 3000,
    alt_geom: 3200,
    gs: 160,
    track: 0,
    baro_rate: 0,
    squawk: "1000",
    lat: position.latitude,
    lon: position.longitude,
    seen_pos: 0.5,
    ...overrides,
  };
}

export const awcAirport = (overrides: Record<string, unknown> = {}) => ({
  icaoId: "LLBG",
  iataId: "TLV",
  faaId: null,
  name: "TEL AVIV/BEN GURION AIRPORT",
  state: "C",
  country: "IL",
  source: "Intl",
  type: "ARP",
  lat: 32.0067,
  lon: 34.879,
  elev: 35,
  magdec: "5E",
  freqs: "ATIS,132.5;TWR,121.5",
  runways: [
    { id: "08/26", dimension: "13327x148", surface: "H", alignment: 76 },
    { id: "12/30", dimension: "10207x148", surface: "H", alignment: 116 },
    { id: "03/21", dimension: "9092x197", surface: "H", alignment: 24 },
  ],
  ...overrides,
});
