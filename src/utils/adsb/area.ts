// Live traffic around a point: adsb.lol, then adsb.fi, then OpenSky. A source that answers ends the
// search, even with no aircraft (an empty sky is an answer); the next is tried only when one fails.

import { getJson, openSkyPositions, readsbPositions, type AircraftPosition } from "./reports";

/** Largest radius adsb.lol and adsb.fi accept, nautical miles. */
export const MAX_TRAFFIC_RADIUS_NM = 250;

export interface TrafficArea {
  latitude: number;
  longitude: number;
  radiusNm: number;
}

export interface TrafficSource {
  name: string;
  around: (area: TrafficArea) => Promise<AircraftPosition[]>;
}

export interface TrafficSnapshot {
  source: string;
  /** Every aircraft the source returned; a bounding-box source can return some outside the radius. */
  aircraft: AircraftPosition[];
}

const fixed = (value: number) => value.toFixed(4);
const radius = (area: TrafficArea) =>
  String(Math.ceil(Math.min(area.radiusNm, MAX_TRAFFIC_RADIUS_NM)));

/** A bounding box that holds the circle, clamped at the poles and at ±180° (a circle across the antimeridian loses its far side; OpenSky is only the last source). */
function boundingBox(area: TrafficArea) {
  const latDelta = area.radiusNm / 60;
  const cosLat = Math.max(Math.cos((area.latitude * Math.PI) / 180), 0.01);
  const lonDelta = Math.min(area.radiusNm / (60 * cosLat), 180);
  const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
  return {
    lamin: clamp(area.latitude - latDelta, 90),
    lamax: clamp(area.latitude + latDelta, 90),
    lomin: clamp(area.longitude - lonDelta, 180),
    lomax: clamp(area.longitude + lonDelta, 180),
  };
}

export const TRAFFIC_SOURCES: readonly TrafficSource[] = [
  {
    name: "adsb.lol",
    around: async (area) =>
      readsbPositions(
        await getJson(
          `https://api.adsb.lol/v2/point/${fixed(area.latitude)}/${fixed(area.longitude)}/${radius(area)}`,
        ),
      ),
  },
  {
    name: "adsb.fi",
    around: async (area) =>
      readsbPositions(
        await getJson(
          `https://opendata.adsb.fi/api/v3/lat/${fixed(area.latitude)}/lon/${fixed(area.longitude)}/dist/${radius(area)}`,
        ),
      ),
  },
  {
    name: "OpenSky Network",
    around: async (area) => {
      const box = boundingBox(area);
      const query = `lamin=${fixed(box.lamin)}&lomin=${fixed(box.lomin)}&lamax=${fixed(box.lamax)}&lomax=${fixed(box.lomax)}`;
      return openSkyPositions(await getJson(`https://opensky-network.org/api/states/all?${query}`));
    },
  },
];

/** The first source that answers, with every aircraft it returned. Throws with each source's error when none does. */
export async function fetchTrafficAround(
  area: TrafficArea,
  sources: readonly TrafficSource[] = TRAFFIC_SOURCES,
): Promise<TrafficSnapshot> {
  const failures: string[] = [];
  for (const source of sources) {
    try {
      return { source: source.name, aircraft: await source.around(area) };
    } catch (error) {
      failures.push(`${source.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  throw new Error(`No live traffic source answered (${failures.join("; ")}). Try again later.`);
}
