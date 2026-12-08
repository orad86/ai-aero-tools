// get_airspace_density: how many aircraft are in a circle right now, per 1,000 square NM and per
// 10,000 ft band of pressure altitude.

import type { TrafficSource } from "../../../utils/adsb/area";
import { round } from "../../../utils/geodesy";
import { aircraftAround, type NearbyAircraft } from "../shared/traffic";
import type { GetAirspaceDensityInput } from "./schema";

const BAND_FT = 10_000;
const TOP_BAND_FT = 40_000;

export interface AltitudeBand {
  fromFt: number;
  /** Exclusive upper limit; null for the top band. */
  toFt: number | null;
  count: number;
}

export interface AirspaceDensityResult {
  center: { latitude: number; longitude: number };
  radiusNm: number;
  areaSqNm: number;
  source: string;
  observedAtUtc: string;
  /** Aircraft counted (airborne, plus on the ground when no altitude filter is given). */
  aircraftCount: number;
  airborneCount: number;
  onGroundCount: number;
  densityPer1000SqNm: number;
  altitudeBands: AltitudeBand[];
  /** Airborne aircraft without a pressure altitude (in no band; left out when a filter is given). */
  unknownAltitudeCount: number;
  notes: string[];
}

function bandsOf(aircraft: readonly NearbyAircraft[]): AltitudeBand[] {
  const bands: AltitudeBand[] = [];
  for (let fromFt = 0; fromFt <= TOP_BAND_FT; fromFt += BAND_FT) {
    const toFt = fromFt === TOP_BAND_FT ? null : fromFt + BAND_FT;
    const count = aircraft.filter((item) => {
      const altitude = item.baroAltitudeFt;
      if (altitude === null) return false;
      return (fromFt === 0 || altitude >= fromFt) && (toFt === null || altitude < toFt);
    }).length;
    bands.push({ fromFt, toFt, count });
  }
  return bands;
}

function withinFilter(item: NearbyAircraft, input: GetAirspaceDensityInput): boolean {
  if (input.minAltitudeFt === undefined && input.maxAltitudeFt === undefined) return true;
  const altitude = item.baroAltitudeFt;
  if (item.isOnGround || altitude === null) return false;
  return (
    (input.minAltitudeFt === undefined || altitude >= input.minAltitudeFt) &&
    (input.maxAltitudeFt === undefined || altitude <= input.maxAltitudeFt)
  );
}

/** Aircraft inside the circle (and altitude limits) from the first ADS-B source that answers. */
export async function getAirspaceDensity(
  input: GetAirspaceDensityInput,
  sources?: readonly TrafficSource[],
): Promise<AirspaceDensityResult> {
  const center = { latitude: input.latitude, longitude: input.longitude };
  const { source, aircraft } = await aircraftAround({ center, radiusNm: input.radiusNm }, sources);
  const counted = aircraft.filter((item) => withinFilter(item, input));
  const airborne = counted.filter((item) => !item.isOnGround);
  const hasFilter = input.minAltitudeFt !== undefined || input.maxAltitudeFt !== undefined;
  const areaSqNm = Math.PI * input.radiusNm ** 2;
  return {
    center,
    radiusNm: input.radiusNm,
    areaSqNm: Math.round(areaSqNm),
    source,
    observedAtUtc: new Date().toISOString(),
    aircraftCount: counted.length,
    airborneCount: airborne.length,
    onGroundCount: counted.length - airborne.length,
    densityPer1000SqNm: round((counted.length / areaSqNm) * 1000, 1),
    altitudeBands: bandsOf(airborne),
    unknownAltitudeCount: hasFilter
      ? aircraft.filter((item) => !item.isOnGround && item.baroAltitudeFt === null).length
      : airborne.filter((item) => item.baroAltitudeFt === null).length,
    notes: [
      "Altitudes are pressure altitudes (1013.25 hPa) as broadcast. The 0 band holds everything below 10,000 ft.",
      hasFilter
        ? "With an altitude filter, aircraft on the ground or without an altitude are not counted."
        : "Without an altitude filter, aircraftCount and densityPer1000SqNm include aircraft on the ground; airborneCount and altitudeBands do not.",
      "Only aircraft seen by community ADS-B / MLAT receivers appear; coverage varies by area and altitude.",
    ],
  };
}
