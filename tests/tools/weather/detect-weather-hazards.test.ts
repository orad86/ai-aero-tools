import { afterEach, describe, expect, it, vi } from "vitest";

import { detectWeatherHazardsTool } from "../../../src/tools/weather";
import { findPhenomena } from "../../../src/tools/weather/detect-weather-hazards/phenomena";
import { flightCategory } from "../../../src/tools/weather/detect-weather-hazards/report-hazards";
import { stubFetch } from "../../helpers/stub-fetch";
import { metarRecord, NOW_S, tafPeriod, tafRecord } from "./fixtures";

afterEach(() => vi.unstubAllGlobals());

const square = (lat: number, lon: number, half = 0.5) => [
  { lat: lat - half, lon: lon - half },
  { lat: lat - half, lon: lon + half },
  { lat: lat + half, lon: lon + half },
  { lat: lat + half, lon: lon - half },
];
const sigmet = (overrides: Record<string, unknown>) => ({
  firId: "LLLL",
  hazard: "TS",
  qualifier: "EMBD",
  base: null,
  top: 35000,
  validTimeFrom: NOW_S - 600,
  validTimeTo: NOW_S + 3600,
  rawSigmet: "LLLL SIGMET 1 VALID ...",
  coords: square(32.0, 34.9),
  ...overrides,
});

async function ok(args: Record<string, unknown>) {
  const result = await detectWeatherHazardsTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("report decoding", () => {
  it("finds hazardous weather codes with their qualifier", () => {
    expect(findPhenomena("-TSRA BR").map((item) => [item.type, item.qualifier])).toEqual([
      ["thunderstorm", "-"],
    ]);
    expect(findPhenomena("VCTS")[0]?.qualifier).toBe("VC");
    expect(findPhenomena("+FZRA FZFG").map((item) => item.type)).toEqual([
      "freezing_precipitation",
      "freezing_fog",
    ]);
    expect(findPhenomena("SHRA BR HZ RA")).toEqual([]);
    expect(findPhenomena("TSGR SQ")).toHaveLength(3);
  });

  it("classifies flight categories at the NWS / AC 00-45H boundaries", () => {
    expect(flightCategory(499, null)).toBe("LIFR");
    expect(flightCategory(500, null)).toBe("IFR");
    expect(flightCategory(1000, null)).toBe("MVFR");
    expect(flightCategory(3000, null)).toBe("MVFR");
    expect(flightCategory(3100, null)).toBe("VFR");
    expect(flightCategory(null, 0.75)).toBe("LIFR");
    expect(flightCategory(null, 2.5)).toBe("IFR");
    expect(flightCategory(null, 5)).toBe("MVFR");
    expect(flightCategory(null, null)).toBe("VFR");
  });
});

describe("detect_weather_hazards", () => {
  it("collects METAR, TAF, SIGMET and pilot-report hazards", async () => {
    const calls = stubFetch({
      "/metar?": {
        status: 200,
        body: [
          metarRecord({
            rawOb: "METAR LLBG 071620Z 24025G40KT 2000 +TSRA BKN008CB 15/13 Q1009 WS R26",
            wspd: 25,
            wgst: 40,
            visib: 1.24,
            wxString: "+TSRA",
            clouds: [{ cover: "BKN", base: 800 }],
            fltCat: "IFR",
          }),
        ],
      },
      "/taf?": {
        status: 200,
        body: [
          tafRecord([
            tafPeriod(),
            tafPeriod({ fcstChange: "TEMPO", wxString: "FZRA", wshearHgt: 2000, visib: 0.5 }),
          ]),
        ],
      },
      isigmet: {
        status: 200,
        body: [
          sigmet({}),
          sigmet({ firId: "WAAF", hazard: "VA", coords: square(-8, 112.9) }),
          sigmet({ hazard: "TURB", validTimeFrom: NOW_S - 7200, validTimeTo: NOW_S - 3600 }),
        ],
      },
      airsigmet: { status: 200, body: [] },
      "/pirep?": {
        status: 200,
        body: [
          {
            obsTime: NOW_S - 900,
            fltLvl: 320,
            acType: "B738",
            tbInt1: "MOD",
            icgInt1: "",
            rawOb: "UA /OV ... /TB MOD",
          },
          {
            obsTime: NOW_S - 800,
            fltLvl: 250,
            acType: "CRJ7",
            tbInt1: "LGT-MOD",
            icgInt1: "SEV",
            rawOb: "UA /OV ... /IC SEV",
          },
          { obsTime: NOW_S - 700, fltLvl: 100, tbInt1: "NEG", icgInt1: "NEG" },
          {
            obsTime: NOW_S - 600,
            fltLvl: "220",
            acType: "C56X",
            tbInt1: "LGT",
            tbInt2: "MOD",
            tbBas2: 190,
            tbTop2: 220,
            icgInt1: "HVY",
            lat: 33.0114,
            lon: 34.8867,
            rawOb: "UA /OV ... /TB LGT INTMT MOD CHOP 220-190",
          },
        ],
      },
    });
    const data = await ok({ icao: "llbg" });
    expect(calls.find((url) => url.includes("/pirep?"))).toContain("distance=100&age=3");
    const summary = data.hazards.map(
      (item) => `${item.source}:${item.type}:${item.intensity ?? ""}`,
    );
    expect(summary).toEqual([
      "metar:thunderstorm:+",
      "metar:ifr_conditions:IFR",
      "metar:wind_shear:",
      "metar:gusts:",
      "taf:freezing_precipitation:",
      "taf:ifr_conditions:LIFR",
      "taf:wind_shear:",
      "sigmet:sigmet:EMBD",
      "pirep:pirep_turbulence:MOD",
      "pirep:pirep_icing:SEV",
      "pirep:pirep_turbulence:MOD",
      "pirep:pirep_icing:HVY",
    ]);
    // Second turbulence layer, with its own base and top; distance from the station (60 nm north).
    expect(data.hazards.find((item) => item.raw?.includes("INTMT MOD"))).toMatchObject({
      baseFt: 19000,
      topFt: 22000,
      distanceNm: 60,
      description: "Pilot report (C56X): MOD turbulence at 19000-22000 ft",
    });
    expect(data.hazards.find((item) => item.intensity === "HVY")).toMatchObject({
      baseFt: 22000,
      description: "Pilot report (C56X): HVY icing at FL220",
    });
    const sigmetHazard = data.hazards.find((item) => item.source === "sigmet");
    expect(sigmetHazard).toMatchObject({
      distanceNm: 0,
      topFt: 35000,
      raw: "LLLL SIGMET 1 VALID ...",
    });
    expect(sigmetHazard?.description).toContain("over the airport");
    expect(data.countsBySource).toEqual({ metar: 4, taf: 3, sigmet: 1, pirep: 4 });
    expect(data.pirepsConsidered).toBe(4);
    expect(data.unavailable).toEqual([]);
  });

  it("reports a clean airport, and the sources that failed", async () => {
    stubFetch({
      "/metar?": { status: 200, body: [metarRecord()] },
      "/taf?": { status: 200, body: [tafRecord()] },
      isigmet: { status: 503 },
      airsigmet: { status: 503 },
      "/pirep?": { status: 204 },
    });
    const data = await ok({ icao: "LLBG" });
    expect(data.hazards).toEqual([]);
    expect(data.summary).toContain("No hazards found");
    expect(data.unavailable).toEqual(["SIGMETs"]);
  });

  it("flags an observation worse than every TAF group in force", async () => {
    stubFetch({
      "/metar?": {
        status: 200,
        body: [metarRecord({ clouds: [{ cover: "OVC", base: 2300 }], fltCat: "MVFR" })],
      },
      "/taf?": {
        status: 200,
        body: [
          tafRecord([
            tafPeriod(),
            tafPeriod({
              fcstChange: "TEMPO",
              timeTo: NOW_S - 1200,
              clouds: [{ cover: "BKN", base: 400 }],
            }),
          ]),
        ],
      },
      isigmet: { status: 200, body: [] },
      airsigmet: { status: 200, body: [] },
      "/pirep?": { status: 204 },
    });
    const data = await ok({ icao: "LLBG" });
    // The TEMPO (LIFR) ended before the observation, so it is not listed; the base forecast is VFR.
    expect(data.hazards.map((item) => `${item.source}:${item.type}`)).toEqual([
      "metar:worse_than_forecast",
    ]);
    expect(data.hazards[0]?.description).toBe(
      "Observed MVFR, while the TAF forecasts at worst VFR for this time",
    );
  });

  it("fails only when neither the METAR nor the TAF could be loaded", async () => {
    stubFetch({ "/metar?": { status: 500 }, "/taf?": new Error("timeout") });
    const result = await detectWeatherHazardsTool.execute({ icao: "LLBG" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("Could not load the METAR or TAF for LLBG");
  });

  it("rejects malformed input", async () => {
    const result = await detectWeatherHazardsTool.execute({
      icao: "LLBG",
      radiusNm: 5,
      pirepHistoryHr: 48,
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("radiusNm");
    expect(result.error).toContain("pirepHistoryHr");
  });
});
