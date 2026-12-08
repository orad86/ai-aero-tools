// Live position sources for one aircraft. adsb.lol and adsb.fi open data answer by callsign,
// registration or hex in the readsb format; OpenSky answers by hex only.

import {
  ADSB_HOSTS,
  getJson,
  openSkyPositions,
  readsbPositions,
  type AircraftPosition,
} from "../../../utils/adsb/reports";
import type { QueryKind } from "./schema";

export type { AircraftPosition } from "../../../utils/adsb/reports";

export interface PositionSource {
  name: string;
  supports: readonly QueryKind[];
  find: (kind: QueryKind, value: string) => Promise<AircraftPosition[]>;
}

function readsbSource(
  name: string,
  base: string,
  paths: Record<QueryKind, string>,
): PositionSource {
  return {
    name,
    supports: ["callsign", "registration", "icao24"],
    find: async (kind, value) =>
      readsbPositions(await getJson(`${base}/${paths[kind]}/${encodeURIComponent(value)}`)),
  };
}

const openSky: PositionSource = {
  name: "OpenSky Network",
  supports: ["icao24"],
  find: async (_kind, value) =>
    openSkyPositions(
      await getJson(
        `https://opensky-network.org/api/states/all?icao24=${encodeURIComponent(value)}`,
      ),
    ),
};

export const POSITION_SOURCES: readonly PositionSource[] = [
  readsbSource("adsb.lol", "https://api.adsb.lol/v2", {
    callsign: "callsign",
    registration: "reg",
    icao24: "hex",
  }),
  readsbSource("adsb.fi", "https://opendata.adsb.fi/api/v2", {
    callsign: "callsign",
    registration: "registration",
    icao24: "hex",
  }),
  openSky,
];

export const POSITION_HOSTS = ADSB_HOSTS;
