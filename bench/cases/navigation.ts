// Questions about published points and routes that are hard to know by heart. Positions are the
// FAA's: routes from the Federal Register, fixes and navaids from aviationweather.gov (read 2026-12-24).

import * as ref from "../reference";
import type { BenchCase, Expected, Position, ToolCaller } from "../types";

const near = (value: number, tolerance: number): Expected => ({ kind: "number", value, tolerance });
const AWC = "Position from aviationweather.gov (FAA data)";
const Q180_RULE = "Federal Register 2023-14948 (Q-180)";
const Q166_RULE = "Federal Register 2025-01908 (Q-166)";
/** get_waypoint does not have most US fixes. */
const MISSING_FIXES = 57;

const dms = (degrees: number, minutes: number, seconds: number): number =>
  degrees + minutes / 60 + seconds / 3600;

// Buckeye, WOBUG, Deming, Newman
const Q180: Position[] = [
  [dms(33, 27, 12.45), -dms(112, 49, 28.54)],
  [dms(32, 35, 24.04), -dms(108, 53, 44.19)],
  [dms(32, 16, 31.99), -dms(107, 36, 19.8)],
  [dms(31, 57, 6.43), -dms(106, 16, 20.85)],
];
// GRNNT, SWIMS, El Paso, FNLAY, TRQSE
const Q166_PART: Position[] = [
  [dms(31, 53, 0), -dms(108, 7, 0)],
  [dms(31, 50, 35.65), -dms(106, 35, 10.22)],
  [dms(31, 48, 57.28), -dms(106, 16, 54.78)],
  [dms(31, 10, 24), -dms(105, 20, 29)],
  [dms(31, 1, 0.41), -dms(105, 5, 22.81)],
];

const BOY: Position = [43.4632, -108.2997];
const DDY: Position = [43.0909, -106.277];
const CKW: Position = [41.7557, -107.582];
const CZI: Position = [43.9997, -106.4357];
const KCPR: Position = [42.9059, -106.4636];
const KGCC: Position = [44.3489, -105.5394];
const KRIW: Position = [43.0642, -108.4598];
const EVCIL: Position = [43.5049, -109.5686];
const HEDRA: Position = [43.6245, -108.2421];

const Q180_NM = ref.pathNm(Q180);
const GLIDE_NM = ref.glideNm(14_000 - 5344, 9.1);

interface AirwayFix {
  identifier: string;
  distanceFromPreviousNm: number | null;
}

/** The airway's fixes in the order the tool gives them; US airways come as one section. */
async function airwayFixes(call: ToolCaller, identifier: string): Promise<AirwayFix[]> {
  const { sections } = await call("get_airway", { identifier });
  return (sections as AirwayFix[][]).flat();
}

async function airwayNm(call: ToolCaller, airway: string, from: string, to: string) {
  const fixes = await airwayFixes(call, airway);
  const ends = [from, to].map((id) => fixes.findIndex((fix) => fix.identifier === id));
  return fixes
    .slice(Math.min(...ends) + 1, Math.max(...ends) + 1)
    .reduce((total, fix) => total + (fix.distanceFromPreviousNm ?? 0), 0);
}

export async function lookUp(call: ToolCaller, identifier: string) {
  const { waypoints } = await call("get_waypoint", { identifier, latitude: 43, longitude: -107 });
  const { latitude, longitude } = (waypoints as { latitude: number; longitude: number }[])[0] ?? {};
  if (latitude === undefined || longitude === undefined) throw new Error(`No ${identifier}`);
  return { latitude, longitude };
}

async function directNm(call: ToolCaller, ...identifiers: string[]): Promise<number> {
  const routePoints = [];
  for (const identifier of identifiers) routePoints.push(await lookUp(call, identifier));
  const args = { routePoints, groundSpeedOutboundKt: 100, groundSpeedInboundKt: 100 };
  return (await call("calculate_pet", args)).totalDistanceNm as number;
}

export const navigationCases: BenchCase[] = [
  {
    id: "nav-airway-length",
    category: "navigation",
    question:
      "How long is the US RNAV route Q-180 from Buckeye (BXK) to Newman (EWM), measured along the route?",
    answerFormat: "a number in nautical miles",
    source: Q180_RULE,
    expected: near(Q180_NM, 3),
    solve: (call) => airwayNm(call, "Q180", "BXK", "EWM"),
  },
  {
    id: "nav-airway-part",
    category: "navigation",
    question: "How far is it from GRNNT to TRQSE along the US RNAV route Q-166?",
    answerFormat: "a number in nautical miles",
    source: Q166_RULE,
    expected: near(ref.pathNm(Q166_PART), 3),
    solve: (call) => airwayNm(call, "Q166", "GRNNT", "TRQSE"),
  },
  {
    id: "nav-airway-order",
    category: "navigation",
    question:
      "You fly the US RNAV route Q-166 from west to east. Of the points FNLAY, GRNNT, TRQSE, SWIMS and OLIIN, which do you pass third?",
    answerFormat: "the identifier",
    source: Q166_RULE,
    expected: { kind: "choice", value: "SWIMS" },
    solve: async (call) => {
      const named = ["FNLAY", "GRNNT", "TRQSE", "SWIMS", "OLIIN"];
      const passed = (await airwayFixes(call, "Q166")).map((fix) => fix.identifier);
      if (passed[0] !== "MOHAK") passed.reverse();
      return passed.filter((id) => named.includes(id))[2] ?? "none";
    },
  },
  {
    id: "nav-navaid-distance",
    category: "navigation",
    question:
      "What is the great-circle distance from the Boysen Reservoir VOR/DME (BOY) to the Muddy Mountain VOR/DME (DDY), both in Wyoming?",
    answerFormat: "a number in nautical miles",
    source: AWC,
    expected: near(ref.distanceNm(BOY, DDY), 1.5),
    solve: (call) => directNm(call, "BOY", "DDY"),
  },
  {
    id: "nav-navaid-course",
    category: "navigation",
    question:
      "What is the initial true course from the Cherokee VOR/DME (CKW) to the Crazy Woman VOR/DME (CZI), both in Wyoming?",
    answerFormat: "a number in degrees",
    source: AWC,
    expected: {
      kind: "number",
      value: ref.initialCourseDeg(CKW, CZI),
      tolerance: 1.5,
      isBearing: true,
    },
  },
  {
    id: "nav-navaid-frequency",
    category: "navigation",
    question: "What is the frequency of the Boysen Reservoir VOR/DME (BOY) in Wyoming?",
    answerFormat: "a number in MHz",
    source: "aviationweather.gov (FAA data). No tool has navaid frequencies.",
    expected: near(117.8, 0.01),
  },
  {
    id: "nav-fix-distance",
    category: "navigation",
    question:
      "What is the great-circle distance from the fix HEDRA in Wyoming to the Crazy Woman VOR/DME (CZI)?",
    answerFormat: "a number in nautical miles",
    source: AWC,
    expected: near(ref.distanceNm(HEDRA, CZI), 1.5),
    solve: (call) => directNm(call, "HEDRA", "CZI"),
    knownIssue: MISSING_FIXES,
  },
];

export const chainedCases: BenchCase[] = [
  {
    id: "chain-airway-equal-time",
    category: "chained",
    question:
      "You fly the US RNAV route Q-180 from Buckeye (BXK) to Newman (EWM). Ground speed is 515 kt onward and would be 428 kt back along the route. How far from Buckeye is the point of equal time?",
    answerFormat: "a number in nautical miles along the route",
    source: `${Q180_RULE}, then D x H / (O + H)`,
    expected: near(ref.equalTimeNm(Q180_NM, 515, 428), 3),
    solve: async (call) => {
      const { sections } = await call("get_airway", { identifier: "Q180" });
      const args = {
        routePoints: (sections as unknown[][]).flat(),
        groundSpeedOutboundKt: 515,
        groundSpeedInboundKt: 428,
      };
      return (await call("calculate_pet", args)).distanceFromDepartureNm as number;
    },
  },
  {
    id: "chain-glide",
    category: "chained",
    question:
      "The engine fails overhead the Muddy Mountain VOR/DME (DDY) in Wyoming at 14,000 ft MSL. The glide ratio is 9.1:1 and there is no wind. Can you glide to the centre of KCPR and arrive with height to spare?",
    answerFormat: "YES or NO",
    source: `${AWC}; KCPR is ${ref.distanceNm(DDY, KCPR).toFixed(1)} NM away at 5,344 ft, the range to that height is ${GLIDE_NM.toFixed(1)} NM`,
    expected: { kind: "choice", value: GLIDE_NM > ref.distanceNm(DDY, KCPR) ? "YES" : "NO" },
    solve: async (call) => {
      const { latitude, longitude, elevationFt } = await call("get_airport", { icao: "KCPR" });
      const range = await call("calculate_glide_range", {
        ...(await lookUp(call, "DDY")),
        altitudeFt: 14_000,
        glideRatio: 9.1,
        airports: [{ icao: "KCPR", latitude, longitude, elevationFt }],
      });
      return (range.reachableAirports as unknown[]).length > 0 ? "YES" : "NO";
    },
  },
  {
    id: "chain-trip-fuel",
    category: "chained",
    question:
      "You fly direct from KGCC to the Crazy Woman VOR/DME (CZI), then direct to KRIW, at a ground speed of 148 kt and a fuel flow of 62 lb/h. How much fuel does the trip use?",
    answerFormat: "a number in pounds",
    source: `${AWC}; distance / 148 x 62`,
    expected: near((ref.pathNm([KGCC, CZI, KRIW]) / 148) * 62, 1.5),
    solve: async (call) => ((await directNm(call, "KGCC", "CZI", "KRIW")) / 148) * 62,
  },
  {
    id: "chain-fix-sunset",
    category: "chained",
    question:
      "At what time UTC is sunset on 4 March 2027 at the position of the fix EVCIL in Wyoming (sea-level horizon)?",
    answerFormat: "minutes after 00:00 UTC of the day it falls on, as a whole number",
    source: `${AWC}; sunrise equation (bench/reference.ts)`,
    expected: near(ref.sunEventUtcMin("sunset", "2027-03-04", EVCIL), 3),
    solve: async (call) => {
      const position = await lookUp(call, "EVCIL");
      const { sunsetUtc } = await call("get_sunrise_sunset", { ...position, date: "2027-03-04" });
      const sunset = new Date(sunsetUtc as string);
      return sunset.getUTCHours() * 60 + sunset.getUTCMinutes();
    },
    knownIssue: MISSING_FIXES,
  },
];
