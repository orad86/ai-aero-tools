// generate_nav_log: a navigation log (OFP style) for a route the caller gives as points.

import { defineTool } from "../../define-tool";
import { navLogHtml } from "./html";
import { generateNavLog } from "./logic";
import { generateNavLogInput } from "./schema";

export const generateNavLogTool = defineTool({
  name: "generate_nav_log",
  description:
    "Navigation log (OFP style) for a route given as points, with the aircraft's own performance. Per leg: " +
    "true and magnetic course (WMM2025), wind, wind component, true and magnetic heading, TAS, ground speed, " +
    "OAT and ISA deviation, distance, time, ETO and fuel; top of climb and top of descent placed along the " +
    "route with the wind. Inputs: routePoints (identifier, latitude, longitude, optional via airway or DCT, " +
    "in order), cruiseAltitudeFt, cruise (tasKt, optional fuelFlowPph and powerSetting label), optional " +
    "cruiseSegments for step climbs (fromWaypoint, altitudeFt, tasKt, fuelFlowPph; level changes taken as instant), optional " +
    "climb (tasKt, rateFpm, fuelFlowPph) and descent (tasKt, rateFpm or angleDeg, fuelFlowPph) with departureElevationFt / destinationElevationFt, winds by altitude, " +
    "departureTimeUtc, fuelOnboardLbs, reserves (contingencyPercent, finalReserveMin) and alternate " +
    "(routePoints after the destination, cruiseAltitudeFt). Nothing is assumed: a phase, wind or reserve " +
    "left out is not planned and the notes say so. Returns cruise, legs, profile (topOfClimb, topOfDescent), totals, " +
    "fuel (trip, reserves, required, extra), alternate and formattedHtml. Pure calculation, no network. " +
    "Pairs well with: find_enroute_route, get_winds_aloft, get_aircraft_performance, get_airport.",
  input: generateNavLogInput,
  example: {
    routePoints: [
      { identifier: "LLHZ", latitude: 32.1806, longitude: 34.8347 },
      { identifier: "LLHA", latitude: 32.8094, longitude: 35.0431 },
    ],
    cruiseAltitudeFt: 3500,
    cruise: { tasKt: 110, fuelFlowPph: 50 },
    climb: { tasKt: 75, rateFpm: 700, fuelFlowPph: 60 },
    descent: { tasKt: 115, rateFpm: 500, fuelFlowPph: 40 },
    departureElevationFt: 40,
    destinationElevationFt: 28,
    winds: [{ altitudeFt: 3000, directionDeg: 270, speedKt: 15, temperatureC: 12 }],
    departureTimeUtc: "2026-12-07T09:30:00Z",
    fuelOnboardLbs: 200,
    reserves: { finalReserveMin: 45 },
  },
  run: (input) => {
    const result = generateNavLog(input);
    return { ...result, formattedHtml: navLogHtml(result) };
  },
});

export { generateNavLogInput, type GenerateNavLogInput } from "./schema";
export type { FuelSummary, NavLogResult } from "./logic";
export type { NavLogLeg } from "./plan";
