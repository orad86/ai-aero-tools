// find_weather_deviation: lateral deviations (and an altitude alternative) around hazard circles.

import { defineTool } from "../../define-tool";
import { findWeatherDeviation } from "./logic";
import { findWeatherDeviationInput } from "./schema";

export const findWeatherDeviationTool = defineTool({
  name: "find_weather_deviation",
  description:
    "Finds lateral deviations around circular weather hazards on a route at the cruise level, keeping a clearance " +
    "(at least 20 NM from severe thunderstorms, per AC 00-24C), and an altitude alternative when a band of usable levels is given. " +
    "Inputs: routePoints, cruiseFlightLevel, hazards (latitude, longitude, radiusNm, hazardType, severity, optional min/maxFlightLevel), " +
    "optional maxDeviationNm (default 50), clearanceNm (default 5), minFlightLevel / maxFlightLevel, groundSpeedKt. " +
    "Returns suggestedRoute (deviation waypoints marked), lateralDeviationNm, additionalDistanceNm, additionalTimeMin, direction, " +
    "altitudeOption, avoidedHazards and unavoidableHazards. Planning sketch; check against airspace. " +
    "Pairs well with: render_route_map, detect_weather_hazards.",
  input: findWeatherDeviationInput,
  example: {
    routePoints: [
      { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
      { latitude: 34.875, longitude: 33.6249, identifier: "LCLK" },
    ],
    cruiseFlightLevel: 100,
    hazards: [
      {
        latitude: 33.45,
        longitude: 34.25,
        radiusNm: 15,
        hazardType: "convection",
        severity: "moderate",
      },
    ],
    groundSpeedKt: 140,
  },
  run: findWeatherDeviation,
});

export { findWeatherDeviationInput } from "./schema";
export type { FindWeatherDeviationInput, HazardArea } from "./schema";
export type { DeviationPoint, WeatherDeviationResult } from "./logic";
