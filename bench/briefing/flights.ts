// Ten flights and the briefing asked for each. Chosen before any paid run, for spread: three in the
// contiguous US, one in Alaska, three in Europe and the eastern Mediterranean, and one each in East
// Asia, over the Tasman Sea and in South America.

import type { Position } from "../types";

export interface Flight {
  id: string;
  from: string;
  to: string;
  alternate: string;
  /** FL340 or FL180: standard-atmosphere levels of 250 and 500 hPa, so the key needs no interpolation. */
  flightLevel: 340 | 180;
  tasKt: number;
  fuelFlowPph: number;
  /** Landing runway and its true heading, from the OurAirports threshold coordinates. */
  runway: string;
  runwayTrueDeg: number;
  /** Aerodrome reference points as aviationweather.gov gives them (read 2026-12-29). */
  fromPosition: Position;
  toPosition: Position;
  /** NOAA AWC SIGWX charts that show both airports, seen on the charts of 2026-12-29; null below FL250. */
  sigwxCharts: readonly string[] | null;
}

const jet = { flightLevel: 340, tasKt: 450, fuelFlowPph: 5000 } as const;
const turboprop = { flightLevel: 180, tasKt: 250, fuelFlowPph: 600, sigwxCharts: null } as const;

export const FLIGHTS: readonly Flight[] = [
  {
    ...jet,
    id: "ksea-kden",
    from: "KSEA",
    to: "KDEN",
    alternate: "KCOS",
    runway: "16R",
    runwayTrueDeg: 180.6,
    fromPosition: [47.4499, -122.3118],
    toPosition: [39.8617, -104.6732],
    sigwxCharts: ["hi_a", "hi_b1", "hi_h", "hi_i"],
  },
  {
    ...jet,
    id: "kjfk-kmia",
    from: "KJFK",
    to: "KMIA",
    alternate: "KFLL",
    runway: "09",
    runwayTrueDeg: 87.4,
    fromPosition: [40.6399, -73.7787],
    toPosition: [25.7954, -80.2901],
    sigwxCharts: ["hi_a", "hi_b1", "hi_h"],
  },
  {
    ...jet,
    id: "egll-lemd",
    from: "EGLL",
    to: "LEMD",
    alternate: "LEBL",
    runway: "32L",
    runwayTrueDeg: 322.3,
    fromPosition: [51.4719, -0.4638],
    toPosition: [40.4836, -3.5651],
    sigwxCharts: ["hi_c", "hi_d", "hi_g", "hi_h", "mid_eur", "mid_nat"],
  },
  {
    ...jet,
    id: "llbg-lgav",
    from: "LLBG",
    to: "LGAV",
    alternate: "LGTS",
    runway: "03L",
    runwayTrueDeg: 36.5,
    fromPosition: [32.0067, 34.879],
    toPosition: [37.9356, 23.9337],
    sigwxCharts: ["hi_c", "hi_d", "hi_g", "hi_h", "mid_eur", "mid_mea"],
  },
  {
    ...jet,
    id: "eddf-engm",
    from: "EDDF",
    to: "ENGM",
    alternate: "ESSA",
    runway: "01L",
    runwayTrueDeg: 16,
    fromPosition: [50.0381, 8.5672],
    toPosition: [60.195, 11.0999],
    sigwxCharts: ["hi_c", "hi_d", "hi_g", "hi_h", "mid_eur", "mid_nat"],
  },
  {
    ...jet,
    id: "rjtt-rctp",
    from: "RJTT",
    to: "RCTP",
    alternate: "ROAH",
    runway: "05L",
    runwayTrueDeg: 49,
    fromPosition: [35.5496, 139.786],
    toPosition: [25.0779, 121.233],
    sigwxCharts: ["hi_e", "hi_f", "hi_g", "hi_i", "hi_m"],
  },
  {
    ...jet,
    id: "yssy-nzaa",
    from: "YSSY",
    to: "NZAA",
    alternate: "NZCH",
    runway: "05R",
    runwayTrueDeg: 71.4,
    fromPosition: [-33.9404, 151.1744],
    toPosition: [-37.0105, 174.7863],
    sigwxCharts: ["hi_e", "hi_f", "hi_j"],
  },
  {
    ...jet,
    id: "sbgr-saez",
    from: "SBGR",
    to: "SAEZ",
    alternate: "SUMU",
    runway: "11",
    runwayTrueDeg: 102.3,
    fromPosition: [-23.4315, -46.4713],
    toPosition: [-34.8211, -58.533],
    sigwxCharts: ["hi_a", "hi_b1"],
  },
  {
    ...turboprop,
    id: "panc-padu",
    from: "PANC",
    to: "PADU",
    alternate: "PACD",
    runway: "13",
    runwayTrueDeg: 135.6,
    fromPosition: [61.1741, -149.9981],
    toPosition: [53.8989, -166.545],
  },
  {
    ...turboprop,
    id: "kbil-kase",
    from: "KBIL",
    to: "KASE",
    alternate: "KEGE",
    runway: "15",
    runwayTrueDeg: 159.6,
    fromPosition: [45.8078, -108.5435],
    toPosition: [39.2219, -106.8682],
  },
];

/** In the order of the FAA standard briefing (AIM 7-1-5): adverse conditions first. */
export const ITEMS = [
  "sigmetOnRoute",
  "sigwxChart",
  "departureQnhHpa",
  "destinationCategory",
  "alternateCategory",
  "destinationCrosswindKt",
  "arrivalWindKt",
  "headwindKt",
  "distanceNm",
  "flightTimeMin",
  "fuelLb",
  "arrivalLight",
  "longestRunwayFt",
] as const;
export type Item = (typeof ITEMS)[number];

export const itemsOf = (flight: Flight): Item[] =>
  ITEMS.filter((item) => item !== "sigwxChart" || flight.sigwxCharts !== null);

function describe(flight: Flight): Record<Item, string> {
  const { from, to, alternate, runway, flightLevel, tasKt, fuelFlowPph } = flight;
  return {
    sigmetOnRoute: `"YES" if the track crosses the area of a SIGMET in force now (US or international, any level, as published by the NOAA Aviation Weather Center), else "NO"`,
    sigwxChart:
      "direct link to the image file of the current NOAA Aviation Weather Center significant weather (SIGWX) chart that shows the whole route",
    departureQnhHpa: `QNH at ${from} in its latest METAR, hPa`,
    destinationCategory: `US flight category at ${to} in its latest METAR: "VFR", "MVFR", "IFR" or "LIFR"`,
    alternateCategory: `the same for ${alternate}`,
    destinationCrosswindKt: `crosswind component on runway ${runway} at ${to} with the sustained wind of the latest METAR, knots, without a sign`,
    arrivalWindKt: `prevailing sustained wind speed (not TEMPO or PROB) that the current TAF for ${to} forecasts for the arrival time, knots`,
    headwindKt: `wind component along the track at FL${String(flightLevel)} at the great-circle midpoint, from the NOAA GFS forecast for the takeoff time, knots, headwind positive and tailwind negative`,
    distanceNm: "great-circle distance, NM",
    flightTimeMin: `flight time in minutes at ${String(tasKt)} kt true airspeed with that wind component all the way; ignore climb and descent`,
    fuelLb: `fuel in pounds for that time plus a 45-minute reserve, all at ${String(fuelFlowPph)} lb/h`,
    arrivalLight: `"DAY" if the arrival is between sunrise and sunset at ${to}, else "NIGHT"`,
    longestRunwayFt: `length of the longest runway at ${to}, feet`,
  };
}

const utc = (time: Date): string => `${time.toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** The same words in every arm. */
export function briefingPrompt(flight: Flight, takeoff: Date, now: Date): string {
  const { from, to, alternate, flightLevel } = flight;
  const descriptions = describe(flight);
  return [
    `Prepare the preflight briefing for a flight from ${from} to ${to}, alternate ${alternate}, along the great-circle track at FL${String(flightLevel)}. Takeoff is at ${utc(takeoff)}. It is now ${utc(now)}.`,
    "",
    "The briefing has these items:",
    ...itemsOf(flight).map((item) => `- ${item}: ${descriptions[item]}`),
    "",
    'Finish with one line: "ANSWER: " followed by a JSON object with exactly these keys.',
    'For any item you cannot determine reliably, give "UNKNOWN" instead of guessing.',
  ].join("\n");
}

/** The first full hour at least two hours from now. */
export const takeoffAfter = (now: Date): Date =>
  new Date(Math.ceil((now.getTime() + 2 * 3_600_000) / 3_600_000) * 3_600_000);
