import * as ref from "../reference";
import type { BenchCase, Expected } from "../types";

const near = (value: number, tolerance: number): Expected => ({ kind: "number", value, tolerance });

const FROM: [number, number] = [52.7, -8.92];
const TO: [number, number] = [47.62, -52.75];
const ROUTE = [
  { latitude: FROM[0], longitude: FROM[1] },
  { latitude: TO[0], longitude: TO[1] },
];
const ROUTE_TEXT = "from 52.70 N 8.92 W to 47.62 N 52.75 W along the great circle";
const OCEAN_NM = ref.distanceNm(FROM, TO);

const PROFILE = {
  climbRateFpm: 1400,
  climbSpeedKt: 190,
  climbFuelFlowPph: 640,
  cruiseSpeedKt: 270,
  cruiseFuelFlowPph: 450,
  descentRateFpm: 1500,
  descentSpeedKt: 240,
  descentFuelFlowPph: 300,
};
const CLIMB_HR = 24_500 / 1400 / 60;
const DESCENT_HR = 23_500 / 1500 / 60;
const CRUISE_HR = (420 - CLIMB_HR * 190 - DESCENT_HR * 240) / 270;
const PROFILE_TEXT =
  "A turboprop flies 420 NM in still air from an airport at 500 ft to one at 1,500 ft, cruising at 25,000 ft. " +
  "Climb: 1,400 ft/min, 190 kt, 640 lb/h. Cruise: 270 kt, 450 lb/h. Descent: 1,500 ft/min, 240 kt, 300 lb/h.";
const profileArgs = {
  routeDistanceNm: 420,
  cruiseAltitudeFt: 25000,
  departureElevationFt: 500,
  destinationElevationFt: 1500,
  performance: PROFILE,
};

const TAKEOFF_LBS = 1691 + 365 + 140 + 45 + 240;
const TAKEOFF_MOMENT = 1691 * 41.2 + 365 * 37 + 140 * 73 + 45 * 95 + 240 * 48;

export const planningCases: BenchCase[] = [
  {
    id: "plan-distance",
    category: "planning",
    question: `What is the distance ${ROUTE_TEXT}?`,
    answerFormat: "a number in nautical miles",
    source: "Haversine formula (bench/reference.ts)",
    expected: near(OCEAN_NM, 8),
    toolCheck: {
      tool: "calculate_pet",
      args: { routePoints: ROUTE, groundSpeedOutboundKt: 412, groundSpeedInboundKt: 498 },
      pick: (data) => data.totalDistanceNm as number,
    },
  },
  {
    id: "plan-equal-time",
    category: "planning",
    question: `You fly ${ROUTE_TEXT}. Ground speed is 412 kt onward and would be 498 kt back. How far from departure is the point of equal time?`,
    answerFormat: "a number in nautical miles",
    source: "D x H / (O + H), D from the haversine formula (bench/reference.ts)",
    expected: near(ref.equalTimeNm(OCEAN_NM, 412, 498), 8),
    toolCheck: {
      tool: "calculate_pet",
      args: { routePoints: ROUTE, groundSpeedOutboundKt: 412, groundSpeedInboundKt: 498 },
      pick: (data) => data.distanceFromDepartureNm as number,
    },
  },
  {
    id: "plan-no-return",
    category: "planning",
    question: `You fly ${ROUTE_TEXT} with 21,000 lb of fuel, 3,000 lb of it reserve that must remain on landing. Outbound: 412 kt ground speed, 3,100 lb/h. Return: 498 kt, 2,900 lb/h. How far from departure is the point of no return?`,
    answerFormat: "a number in nautical miles",
    source: "Usable fuel / (fuel per NM out + fuel per NM back) (bench/reference.ts)",
    expected: near(
      ref.noReturnNm({ usableLbs: 18_000, outKt: 412, homeKt: 498, outPph: 3100, homePph: 2900 }),
      8,
    ),
    toolCheck: {
      tool: "calculate_pnr",
      args: {
        routePoints: ROUTE,
        groundSpeedOutboundKt: 412,
        groundSpeedInboundKt: 498,
        fuelOnboardLbs: 21000,
        fuelFlowOutboundPph: 3100,
        fuelFlowInboundPph: 2900,
        reserveFuelLbs: 3000,
      },
      pick: (data) => data.distanceFromDepartureNm as number,
    },
  },
  {
    id: "plan-trip-fuel",
    category: "planning",
    question: `${PROFILE_TEXT} How much fuel does the trip burn?`,
    answerFormat: "a number in pounds",
    source: "Time in each phase x fuel flow",
    expected: near(CLIMB_HR * 640 + CRUISE_HR * 450 + DESCENT_HR * 300, 8),
    toolCheck: {
      tool: "calculate_fuel_profile",
      args: profileArgs,
      pick: (data) => data.totalFuelLbs as number,
    },
  },
  {
    id: "plan-top-of-descent",
    category: "planning",
    question: `${PROFILE_TEXT} How far from the departure airport is the top of descent?`,
    answerFormat: "a number in nautical miles",
    source: "420 NM - descent time x descent speed",
    expected: near(420 - DESCENT_HR * 240, 2),
    toolCheck: {
      tool: "calculate_fuel_profile",
      args: profileArgs,
      pick: (data) => data.topOfDescentNm as number,
    },
  },
  {
    id: "plan-cg",
    category: "planning",
    question:
      "A light aircraft weighs 1,691 lb empty with its CG at 41.2 in. It carries 365 lb in front (arm 37 in), 140 lb in the rear seats (73 in), 45 lb of baggage (95 in) and 40 US gal of avgas at 6 lb/gal (48 in). Where is the takeoff CG? Ignore taxi fuel.",
    answerFormat: "a number in inches with two decimals",
    source: "Total moment / total weight",
    expected: near(TAKEOFF_MOMENT / TAKEOFF_LBS, 0.05),
    toolCheck: {
      tool: "calculate_weight_balance",
      args: {
        aircraftModel: "C172S",
        emptyWeightLbs: 1691,
        emptyArmIn: 41.2,
        stationLoads: [
          { station: "frontSeats", weightLbs: 365, armIn: 37 },
          { station: "rearSeats", weightLbs: 140 },
          { station: "baggageA", weightLbs: 45, armIn: 95 },
        ],
        fuelGal: 40,
      },
      pick: (data) => data.takeoffCgIn as number,
    },
  },
  {
    id: "plan-glide",
    category: "planning",
    question:
      "The engine fails at 8,500 ft MSL. The glide ratio is 9.1:1, there is no wind, and the only field is 11.6 NM away at an elevation of 1,200 ft. Can you reach it with height to spare?",
    answerFormat: "YES or NO",
    source: `(8,500 - 1,200) x 9.1 / 6,076 = ${ref.glideNm(7300, 9.1).toFixed(1)} NM, less than 11.6 NM. The range to sea level, 12.7 NM, is the trap.`,
    expected: { kind: "choice", value: ref.glideNm(7300, 9.1) > 11.6 ? "YES" : "NO" },
    toolCheck: {
      tool: "calculate_glide_range",
      args: {
        latitude: 32,
        longitude: 35,
        altitudeFt: 8500,
        glideRatio: 9.1,
        airports: [
          { icao: "FIELD", latitude: 32 + 11.6 / 60.04, longitude: 35, elevationFt: 1200 },
        ],
      },
      pick: (data) => ((data.reachableAirports as unknown[]).length > 0 ? "YES" : "NO"),
    },
  },
  {
    id: "plan-runway-choice",
    category: "planning",
    question:
      "An airport has runways 04/22 (true heading 031°/211°) and 13/31 (true heading 121°/301°). The wind is from 170° true at 21 kt gusting 32 kt. The aircraft's limits are 20 kt of crosswind and no tailwind, applied to the gust. Which runway is within both limits?",
    answerFormat: "the runway number (04, 22, 13 or 31), or NONE",
    source:
      "Gust components: 22 has 21.0 kt of crosswind (over the limit); 13 has 24.2 kt (over the limit); 04 and 31 have a tailwind.",
    expected: { kind: "choice", value: "NONE" },
  },
  {
    id: "plan-night-fuel",
    category: "planning",
    question:
      "A US Part 91 airplane plans a night VFR flight. Fuel on board is 210 lb, the trip takes 150 lb and cruise fuel flow is 84 lb/h. By how much does it fall short of, or exceed, the fuel the regulations require?",
    answerFormat: "a number in pounds, negative for a shortfall",
    source: "14 CFR 91.151(a)(2): 45 minutes at night. 210 - (150 + 63) = -3",
    expected: near(-3, 0.5),
    toolCheck: {
      tool: "check_flight_compliance",
      args: {
        flightRules: "VFR",
        isNight: true,
        fuelOnboardLbs: 210,
        tripFuelLbs: 150,
        cruiseFuelFlowPph: 84,
      },
      pick: (data) => -(data.fuelDeficitLbs as number),
    },
  },
];
