import { afterEach, describe, expect, it, vi } from "vitest";

import { getMetarTafTool } from "../../../src/tools/weather";
import { getWeatherData } from "../../../src/utils/weather/raw-reports";
import { stubFetch } from "../../helpers/stub-fetch";
import { metarRecord, NOW_S, tafPeriod, tafRecord } from "./fixtures";

afterEach(() => vi.unstubAllGlobals());

async function ok(args: Record<string, unknown>) {
  const result = await getMetarTafTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("get_metar_taf", () => {
  it("returns an hourly station's METAR just over an hour old, and history only within the hours asked", async () => {
    const latest = metarRecord({ obsTime: NOW_S - 3900, rawOb: "METAR KJFK 1851Z" });
    const twoHoursBefore = metarRecord({ obsTime: NOW_S - 3900 - 7200, rawOb: "METAR KJFK 1651Z" });
    const calls = stubFetch({
      "/metar?": { status: 200, body: [twoHoursBefore, latest] },
      "/taf?": { status: 200, body: [] },
    });
    const data = await ok({ icao: "KJFK" });
    expect(calls[0]).toContain("hours=2");
    expect(data.metar?.raw).toBe("METAR KJFK 1851Z");
    expect(data.metarHistory).toEqual([]);
  });

  it("decodes the latest METAR and the TAF periods, newest METAR first", async () => {
    const older = metarRecord({ obsTime: NOW_S - 4200, rawOb: "METAR LLBG OLDER" });
    const calls = stubFetch({
      "/metar?": { status: 200, body: [older, metarRecord()] },
      "/taf?": {
        status: 200,
        body: [
          tafRecord([
            tafPeriod(),
            tafPeriod({
              fcstChange: "TEMPO",
              probability: 40,
              wdir: "VRB",
              wspd: 20,
              wgst: 30,
              visib: 4.35,
              wxString: "TSRA",
              clouds: [{ cover: "BKN", base: 1400, type: "CB" }],
              vertVis: 800,
            }),
          ]),
        ],
      },
    });
    const data = await ok({ icao: "llbg", metarHistoryHr: 2 });
    expect(calls[0]).toContain("ids=LLBG");
    expect(calls[0]).toContain("hours=3"); // one hour more than asked: the latest may be just over an hour old
    expect(calls.find((url) => url.includes("/taf?"))).not.toMatch(/hours=/);
    expect(data.station).toEqual({
      icao: "LLBG",
      name: "Tel Aviv/Ben Gurion Arpt, C, IL",
      latitude: 32.011,
      longitude: 34.887,
      elevationFt: 115,
    });
    expect(data.metar).toMatchObject({
      directionDeg: 220,
      isVariable: false,
      speedKt: 9,
      visibilitySm: 6,
      isOrMore: true,
      temperatureC: 15,
      dewpointC: 7,
      altimeterHpa: 1017,
      ceilingFt: null,
      flightCategory: "VFR",
    });
    expect(data.metarHistory.map((metar) => metar.raw)).toEqual(["METAR LLBG OLDER"]);
    const tempo = data.taf?.periods[1];
    expect(tempo).toMatchObject({
      changeIndicator: "TEMPO",
      probabilityPct: 40,
      directionDeg: null,
      isVariable: true,
      gustKt: 30,
      visibilitySm: 4.35,
      weather: "TSRA",
      verticalVisibilityFt: 800,
      ceilingFt: 800,
    });
    expect(tempo?.clouds[0]).toEqual({ cover: "BKN", baseFt: 1400, cloudType: "CB" });
    expect(data.notes).toEqual([]);
  });

  it("ends the base forecast when a BECMG that starts with the TAF is complete", async () => {
    const { timeFrom, timeTo } = tafPeriod();
    const timeBec = timeFrom + 3 * 3600;
    stubFetch({
      "/metar?": { status: 200, body: [] },
      // As the source sends it: the base forecast runs to the end of the TAF.
      "/taf?": {
        status: 200,
        body: [tafRecord([tafPeriod(), tafPeriod({ fcstChange: "BECMG", timeBec })])],
      },
    });
    const ends = (await ok({ icao: "LLBG" })).taf?.periods.map(({ toUtc }) => Date.parse(toUtc));
    expect(ends).toEqual([timeBec * 1000, timeTo * 1000]);
  });

  it("takes the ceiling from the lowest broken / overcast layer (14 CFR 1.1)", async () => {
    stubFetch({
      "/metar?": {
        status: 200,
        body: [
          metarRecord({
            clouds: [
              { cover: "FEW", base: 800 },
              { cover: "BKN", base: 1200 },
              { cover: "OVC", base: 2500 },
            ],
          }),
        ],
      },
      "/taf?": { status: 204 },
    });
    const data = await ok({ icao: "LLBG" });
    expect(data.metar?.ceilingFt).toBe(1200);
    expect(data.taf).toBeNull();
    expect(data.notes[0]).toContain("No current TAF");
  });

  it("fails when the station has neither report", async () => {
    stubFetch({ "/metar?": { status: 204 }, "/taf?": { status: 204 } });
    const result = await getMetarTafTool.execute({ icao: "ZZZZ" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("No METAR or TAF for ZZZZ");
  });

  it("names the upstream failure, and keeps a report that did load", async () => {
    stubFetch({ "/metar?": { status: 503 }, "/taf?": { status: 503 } });
    const failed = await getMetarTafTool.execute({ icao: "LLBG" });
    expect(failed.success).toBe(false);
    if (!failed.success) expect(failed.error).toContain("HTTP 503");

    stubFetch({
      "/metar?": new Error("socket hang up"),
      "/taf?": { status: 200, body: [tafRecord()] },
    });
    const partial = await ok({ icao: "LLBG" });
    expect(partial.metar).toBeNull();
    expect(partial.notes[0]).toBe("METAR unavailable: socket hang up");
  });

  it("rejects malformed input", async () => {
    const result = await getMetarTafTool.execute({ icao: "LLB", metarHistoryHr: 25 });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("icao");
    expect(result.error).toContain("metarHistoryHr");
  });
});

describe("getWeatherData (raw reports for the briefing and runway tools)", () => {
  it("returns the raw text and times, or the 'No ... data available' strings", async () => {
    stubFetch({ "/metar?": { status: 200, body: [metarRecord()] }, "/taf?": { status: 503 } });
    const data = await getWeatherData("llbg");
    expect(data.metar).toContain("METAR LLBG");
    expect(data.metarReportTime).toBe("2026-12-07T16:20:00.000Z");
    expect(data.metarObsTime).toBe(NOW_S - 600);
    expect(data.taf).toBe("No TAF data available");
    expect(data.tafValidTimeFrom).toBeNull();
  });
});
