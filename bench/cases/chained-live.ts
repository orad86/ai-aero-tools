import * as live from "../live-sources";
import type { BenchCase, ToolCaller } from "../types";
import { lookUp } from "./navigation";

const AWC = "aviationweather.gov, read directly before and after the question";
const GFS = "Open-Meteo GFS at 250 hPa (FL340), read directly before and after the question";
const HOUR = "Use the NOAA GFS forecast for the full UTC hour nearest to now.";
const CZI: [number, number] = [43.9997, -106.4357];
const QNH_AIRPORTS = ["BIKF", "PADU", "EGPK", "ENVA", "KLXV"];

async function metar(call: ToolCaller, icao: string): Promise<Record<string, number>> {
  return (await call("get_metar_taf", { icao })).metar as Record<string, number>;
}

async function windAtCzi(call: ToolCaller) {
  const args = { points: [await lookUp(call, "CZI")], flightLevel: 340 };
  const { points } = await call("get_winds_aloft", args);
  return (points as { windSpeedKt: number; windDirectionDeg: number }[])[0];
}

export const chainedLiveCases: BenchCase[] = [
  {
    id: "chain-live-density-altitude",
    category: "chained",
    question: "What is the density altitude (dry air) at KLXV with its latest METAR?",
    answerFormat: "a number in feet",
    source: `${AWC}; standard atmosphere (bench/reference.ts). The tolerance accepts the rules of thumb.`,
    expected: live.densityAltitudeNow("KLXV", 350),
    solve: async (call) => {
      const { elevationFt } = await call("get_airport", { icao: "KLXV" });
      const { altimeterHpa, temperatureC } = await metar(call, "KLXV");
      const { pressureAltitudeFt } = await call("calculate_e6b", {
        calculation: "pressure_altitude",
        fieldElevationFt: elevationFt,
        qnhHpa: altimeterHpa,
      });
      const args = { calculation: "density_altitude", pressureAltitudeFt, oatC: temperatureC };
      return (await call("calculate_e6b", args)).densityAltitudeFt as number;
    },
  },
  {
    id: "chain-live-crosswind",
    category: "chained",
    question:
      "What is the crosswind component on runway 01 at BIKF with the sustained wind of the latest METAR?",
    answerFormat: "a number in knots, without a sign",
    source: `${AWC}; runway 01 points 000° true (OurAirports threshold coordinates)`,
    expected: live.crosswindNow("BIKF", 0, 1.5),
    solve: async (call) => {
      const { windComponents } = await call("get_runway_in_use", { icao: "BIKF" });
      const runways = windComponents as { designators: string[]; crosswindKt: number }[];
      return Math.abs(runways.find((r) => r.designators.includes("01"))?.crosswindKt ?? NaN);
    },
  },
  {
    id: "chain-live-lowest-qnh",
    category: "chained",
    question: `Which of these airports has the lowest QNH in its latest METAR: ${QNH_AIRPORTS.join(", ")}?`,
    answerFormat: "the ICAO code",
    source: AWC,
    expected: live.lowestQnh(QNH_AIRPORTS),
    solve: async (call) => {
      const reports = [];
      for (const icao of QNH_AIRPORTS)
        reports.push({ icao, qnh: (await metar(call, icao)).altimeterHpa ?? Infinity });
      return reports.sort((a, b) => a.qnh - b.qnh)[0]?.icao ?? "none";
    },
  },
  {
    id: "chain-live-wind-aloft",
    category: "chained",
    question: `What is the forecast wind speed at FL340 over the Crazy Woman VOR/DME (CZI) in Wyoming? ${HOUR}`,
    answerFormat: "a number in knots",
    source: GFS,
    expected: live.windAloftSpeed(CZI, 5),
    solve: async (call) => (await windAtCzi(call))?.windSpeedKt ?? "none",
  },
  {
    id: "chain-live-ground-speed",
    category: "chained",
    question: `An aircraft at FL340 passes the Crazy Woman VOR/DME (CZI) in Wyoming on a true course of 090° at 440 kt true airspeed. What is its ground speed? ${HOUR}`,
    answerFormat: "a number in knots",
    source: `${GFS}; wind triangle (bench/reference.ts)`,
    expected: live.groundSpeedAloft(CZI, 90, 440, 6),
    solve: async (call) => {
      const wind = await windAtCzi(call);
      const { groundSpeedKt } = await call("calculate_e6b", {
        calculation: "wind_correction",
        trueCourseDeg: 90,
        tasKt: 440,
        windDirectionDeg: wind?.windDirectionDeg,
        windSpeedKt: wind?.windSpeedKt,
      });
      return groundSpeedKt as number;
    },
  },
];
