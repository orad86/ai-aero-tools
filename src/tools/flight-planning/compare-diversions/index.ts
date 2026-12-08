// compare_diversions: score and rank diversion airports the caller provides.

import { defineTool } from "../../define-tool";
import { compareDiversions } from "./logic";
import { compareDiversionsInput } from "./schema";

export const compareDiversionsTool = defineTool({
  name: "compare_diversions",
  description:
    "Scores and ranks diversion airports from the current position: distance, weather against rough approach minimums, " +
    "runway length, fuel on arrival and facilities, weighted by urgency (normal/urgent/emergency). " +
    "Inputs: latitude, longitude, groundSpeedKt, fuelRemainingLbs, fuelFlowPph, reserveFuelLbs, minRunwayLengthFt, " +
    "optional requireIls / requireAtc, candidates (icao, latitude, longitude, longestRunwayFt, hasIls, hasAtc, weather). " +
    "Returns options (suitable first, with score, scoreBreakdown, eteMin, fuelOnArrivalLbs, warnings), recommended, " +
    "maxRangeNm and isEmergencyAdvised. Pairs well with: find_nearby_airports, get_metar_taf.",
  input: compareDiversionsInput,
  example: {
    latitude: 33.4,
    longitude: 34.2,
    groundSpeedKt: 140,
    fuelRemainingLbs: 250,
    fuelFlowPph: 60,
    reserveFuelLbs: 45,
    minRunwayLengthFt: 3000,
    candidates: [
      {
        icao: "LCLK",
        latitude: 34.875,
        longitude: 33.6249,
        longestRunwayFt: 9843,
        hasIls: true,
        hasAtc: true,
      },
      {
        icao: "LCPH",
        latitude: 34.718,
        longitude: 32.4857,
        longestRunwayFt: 8858,
        hasIls: true,
        hasAtc: true,
      },
    ],
  },
  run: compareDiversions,
});

export { compareDiversionsInput } from "./schema";
export type { CompareDiversionsInput, DiversionCandidate, Urgency } from "./schema";
export type { DiversionOption, DiversionResult } from "./logic";
export type { ScoreBreakdown } from "./scoring";
