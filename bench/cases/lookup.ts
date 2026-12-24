import * as live from "../live-sources";
import type { BenchCase } from "../types";

const AWC = "aviationweather.gov, read directly before and after the question";

const metar = (icao: string, field: string): BenchCase["toolCheck"] => ({
  tool: "get_metar_taf",
  args: { icao },
  pick: (data) => (data.metar as Record<string, string | number>)[field] as string | number,
});
const longest = (icao: string): BenchCase["toolCheck"] => ({
  tool: "get_airport",
  args: { icao },
  pick: (data) => Math.max(...(data.runways as { lengthFt: number }[]).map((r) => r.lengthFt)),
});
const elevation = (icao: string): BenchCase["toolCheck"] => ({
  tool: "get_airport",
  args: { icao },
  pick: (data) => data.elevationFt as number,
});

export const airportCases: BenchCase[] = [
  {
    id: "airport-elevation-kgnb",
    category: "airport",
    question: "What is the field elevation of KGNB?",
    answerFormat: "a number in feet MSL",
    source: AWC,
    expected: live.airportElevation("KGNB"),
    toolCheck: elevation("KGNB"),
  },
  {
    id: "airport-elevation-llib",
    category: "airport",
    question: "What is the field elevation of LLIB?",
    answerFormat: "a number in feet MSL",
    source: AWC,
    expected: live.airportElevation("LLIB"),
    toolCheck: elevation("LLIB"),
  },
  {
    id: "airport-runway-klxv",
    category: "airport",
    question: "How long is the longest runway at KLXV?",
    answerFormat: "a number in feet",
    source: AWC,
    expected: live.longestRunway("KLXV"),
    toolCheck: longest("KLXV"),
  },
  {
    id: "airport-runway-kase",
    category: "airport",
    question: "How long is the longest runway at KASE?",
    answerFormat: "a number in feet",
    source: AWC,
    expected: live.longestRunway("KASE"),
    toolCheck: longest("KASE"),
  },
];

export const liveCases: BenchCase[] = [
  {
    id: "live-qnh-llbg",
    category: "live",
    question: "What is the QNH in the latest METAR for LLBG?",
    answerFormat: "a number in hPa",
    source: AWC,
    expected: live.metarNumber("LLBG", "altim", 0.6),
    toolCheck: metar("LLBG", "altimeterHpa"),
  },
  {
    id: "live-temperature-kden",
    category: "live",
    question: "What is the temperature in the latest METAR for KDEN?",
    answerFormat: "a number in °C",
    source: AWC,
    expected: live.metarNumber("KDEN", "temp", 0.6),
    toolCheck: metar("KDEN", "temperatureC"),
  },
  {
    id: "live-dewpoint-rjtt",
    category: "live",
    question: "What is the dew point in the latest METAR for RJTT?",
    answerFormat: "a number in °C",
    source: AWC,
    expected: live.metarNumber("RJTT", "dewp", 0.6),
    toolCheck: metar("RJTT", "dewpointC"),
  },
  {
    id: "live-wind-speed-bikf",
    category: "live",
    question: "What is the sustained wind speed, not the gust, in the latest METAR for BIKF?",
    answerFormat: "a number in knots",
    source: AWC,
    expected: live.metarNumber("BIKF", "wspd", 0.6),
    toolCheck: metar("BIKF", "speedKt"),
  },
  {
    id: "live-category-kjfk",
    category: "live",
    question: "What is the US flight category of the latest METAR for KJFK?",
    answerFormat: "VFR, MVFR, IFR or LIFR",
    source: AWC,
    expected: live.metarCategory("KJFK"),
    toolCheck: metar("KJFK", "flightCategory"),
  },
];
