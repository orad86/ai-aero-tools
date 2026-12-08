import { afterEach, describe, expect, it, vi } from "vitest";

import { getAircraftPositionTool } from "../../../src/tools/aircraft/get-aircraft-position";

type Reply = { status: number; body?: unknown } | Error;

/** Stub fetch: the first host fragment that occurs in the URL picks the reply. */
function stubFetch(replies: Record<string, Reply>) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      calls.push(url);
      const key = Object.keys(replies).find((host) => url.includes(host));
      const reply = key ? replies[key] : { status: 404 };
      if (reply instanceof Error) return Promise.reject(reply);
      return Promise.resolve(
        new Response(JSON.stringify(reply?.body ?? {}), { status: reply?.status ?? 404 }),
      );
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const readsb = {
  hex: "738a1b",
  flight: "ELY5427 ",
  r: "4X-EKA",
  t: "B738",
  alt_baro: 36000,
  alt_geom: 36550,
  gs: 452.3,
  track: 287.1,
  baro_rate: -64,
  squawk: "1000",
  lat: 33.1,
  lon: 30.2,
  seen_pos: 0.4,
};

async function ok(args: Record<string, unknown>) {
  const result = await getAircraftPositionTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("get_aircraft_position", () => {
  it("reads a readsb report from adsb.lol", async () => {
    const calls = stubFetch({ "api.adsb.lol": { status: 200, body: { ac: [readsb] } } });
    const data = await ok({ callsign: "ely5427" });
    expect(calls[0]).toBe("https://api.adsb.lol/v2/callsign/ELY5427");
    expect(data).toMatchObject({
      query: { kind: "callsign", value: "ELY5427" },
      source: "adsb.lol",
      callsign: "ELY5427",
      registration: "4X-EKA",
      icao24: "738a1b",
      aircraftType: "B738",
      baroAltitudeFt: 36000,
      geoAltitudeFt: 36550,
      isOnGround: false,
      groundSpeedKt: 452.3,
      verticalRateFpm: -64,
      matchCount: 1,
    });
  });

  it("falls back to adsb.fi when adsb.lol fails, using its registration path", async () => {
    const calls = stubFetch({
      "api.adsb.lol": { status: 503 },
      "opendata.adsb.fi": {
        status: 200,
        body: { aircraft: [{ ...readsb, alt_baro: "ground", gs: 12 }] },
      },
    });
    const data = await ok({ registration: "4x-eka" });
    expect(calls[1]).toBe("https://opendata.adsb.fi/api/v2/registration/4X-EKA");
    expect(data.source).toBe("adsb.fi");
    expect(data.isOnGround).toBe(true);
    expect(data.baroAltitudeFt).toBeNull();
  });

  it("picks the freshest located report when a callsign matches more than one", async () => {
    stubFetch({
      "api.adsb.lol": {
        status: 200,
        body: {
          ac: [
            { ...readsb, hex: "aaaaaa", seen_pos: 40 },
            { ...readsb, hex: "bbbbbb", lat: null, lon: null, seen_pos: null },
            { ...readsb, hex: "cccccc", seen_pos: 2 },
          ],
        },
      },
    });
    const data = await ok({ callsign: "ELY5427" });
    expect(data.icao24).toBe("cccccc");
    expect(data.matchCount).toBe(3);
  });

  it("moves on to the next source when the first has the aircraft without a position", async () => {
    stubFetch({
      "api.adsb.lol": {
        status: 200,
        body: { ac: [{ ...readsb, lat: null, lon: null, seen_pos: null }] },
      },
      "opendata.adsb.fi": { status: 200, body: { aircraft: [readsb] } },
    });
    const located = await ok({ callsign: "ELY5427" });
    expect(located.source).toBe("adsb.fi");
    expect(located.latitude).toBe(33.1);

    stubFetch({
      "api.adsb.lol": {
        status: 200,
        body: { ac: [{ ...readsb, lat: null, lon: null, seen_pos: null }] },
      },
      "opendata.adsb.fi": { status: 503 },
    });
    const unlocated = await ok({ callsign: "ELY5427" });
    expect(unlocated.source).toBe("adsb.lol");
    expect(unlocated.latitude).toBeNull();
  });

  it("asks OpenSky for an icao24 and converts its SI units (column 7 baro, 13 geometric)", async () => {
    stubFetch({
      "api.adsb.lol": { status: 200, body: { ac: [] } },
      "opendata.adsb.fi": { status: 200, body: { aircraft: [] } },
      "opensky-network.org": {
        status: 200,
        body: {
          time: 1_700_000_100,
          states: [
            [
              "738a1b",
              "ELY5427 ",
              "Israel",
              1_700_000_095,
              1_700_000_099,
              30.2,
              33.1,
              10_000,
              false,
              231.5,
              287.1,
              -1.5,
              null,
              10_200,
              "1000",
            ],
          ],
        },
      },
    });
    const data = await ok({ icao24: "738A1B" });
    expect(data.source).toBe("OpenSky Network");
    expect(data.baroAltitudeFt).toBe(32808);
    expect(data.geoAltitudeFt).toBe(33465);
    expect(data.groundSpeedKt).toBe(450);
    expect(data.verticalRateFpm).toBe(-295);
    expect(data.positionAgeSec).toBe(5);
    expect(data.registration).toBeNull();
  });

  it("does not ask OpenSky for a callsign", async () => {
    const calls = stubFetch({
      "api.adsb.lol": { status: 200, body: { ac: [] } },
      "opendata.adsb.fi": { status: 200, body: { aircraft: [] } },
    });
    await getAircraftPositionTool.execute({ callsign: "ELY5427" });
    expect(calls.some((url) => url.includes("opensky"))).toBe(false);
  });

  it("says 'not being received' when the sources answered without the aircraft", async () => {
    stubFetch({
      "api.adsb.lol": { status: 503 },
      "opendata.adsb.fi": { status: 200, body: { aircraft: [] } },
    });
    const result = await getAircraftPositionTool.execute({ callsign: "ELY5427" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("is being received right now");
  });

  it("names each source's error when none answered", async () => {
    stubFetch({
      "api.adsb.lol": new Error("timeout"),
      "opendata.adsb.fi": { status: 429 },
      "opensky-network.org": { status: 200, body: { unexpected: true } },
    });
    const result = await getAircraftPositionTool.execute({ icao24: "738a1b" });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("Every position source failed");
    expect(result.error).toContain("adsb.lol: timeout");
    expect(result.error).toContain("adsb.fi: HTTP 429");
    expect(result.error).toContain("OpenSky Network");
  });

  it("wants exactly one well-formed identifier", async () => {
    const none = await getAircraftPositionTool.execute({});
    expect(none.success).toBe(false);
    if (!none.success)
      expect(none.error).toContain("exactly one of callsign, registration or icao24");
    const two = await getAircraftPositionTool.execute({ callsign: "ELY1", icao24: "738a1b" });
    expect(two.success).toBe(false);
    const bad = await getAircraftPositionTool.execute({ icao24: "73Z" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.error).toContain("icao24");
  });
});
