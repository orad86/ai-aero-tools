// generate_nav_log: profile, wind, fuel, alternate, validation and edge cases.

import { describe, expect, it, vi } from "vitest";

import { generateFlightBriefingTool } from "../../../src/tools/documents";

import { generateNavLogTool } from "../../../src/tools/navigation";
import { generateNavLog } from "../../../src/tools/navigation/generate-nav-log/logic";
import {
  generateNavLogInput,
  type GenerateNavLogInput,
} from "../../../src/tools/navigation/generate-nav-log/schema";
import {
  levelsNear,
  windAt,
  windTriangle,
} from "../../../src/tools/navigation/generate-nav-log/wind";

const NORTH = [
  { identifier: "A", latitude: 32, longitude: 35 },
  { identifier: "B", latitude: 32.5, longitude: 35, via: "DCT" },
  { identifier: "C", latitude: 33, longitude: 35, via: "L10" },
];

/** Parsed input (defaults applied), for calling the logic directly. */
const parse = (input: Record<string, unknown>): GenerateNavLogInput =>
  generateNavLogInput.parse(input);

const JULY_2026 = new Date("2026-07-01T00:00:00Z");

describe("generate_nav_log", () => {
  it("plans its example: TOC, TOD, ETOs, EFOB and the fuel summary", async () => {
    const result = await generateNavLogTool.execute(
      generateNavLogTool.meta?.example as Record<string, unknown>,
    );
    expect(result.success).toBe(true);
    if (!result.success) return;
    const { data } = result;
    expect(data.legs.map((leg) => leg.phase)).toEqual(["climb", "cruise", "descent"]);
    expect(data.legs.map((leg) => leg.to)).toEqual(["TOC", "TOD", "LLHA"]);
    expect(data.profile.topOfClimb?.distanceFromDepartureNm).toBeGreaterThan(0);
    const sum = data.legs.reduce((total, leg) => total + leg.distanceNm, 0);
    expect(sum).toBeCloseTo(data.totals.distanceNm, 0);
    expect(data.legs[0]?.etoUtc).toMatch(/^2026-12-07T09:3\dZ?/);
    expect(data.fuel?.finalReserveLbs).toBe(37.5); // 45 min at 50 pph
    expect(data.fuel?.requiredLbs).toBeCloseTo((data.fuel?.tripLbs ?? 0) + 37.5, 1);
    expect(data.legs.at(-1)?.fuelRemainingLbs).toBeCloseTo(200 - (data.fuel?.tripLbs ?? 0), 0);
    expect(data.formattedHtml).toContain("Navigation Log");
    expect(data.metadata.magneticModel).toMatch(/WMM-2025/);
  });

  it("marks an ETO past midnight UTC with its day", async () => {
    const example = generateNavLogTool.meta?.example as Record<string, unknown>;
    const result = await generateNavLogTool.execute({
      ...example,
      departureTimeUtc: "2026-12-07T23:50:00Z",
    });
    if (!result.success) throw new Error(result.error);
    expect(result.data.legs.at(-1)?.etoUtc).toMatch(/^2026-12-08T00:/);
    expect(result.data.formattedHtml).toMatch(/00:\d\d\+1</);
    expect(result.data.formattedHtml).not.toMatch(/23:5\d\+/);
  });

  it("descends on a path angle at the descent TAS, and shows the cruise power setting", async () => {
    const example = generateNavLogTool.meta?.example as Record<string, unknown>;
    const input = parse({
      ...example,
      cruise: { tasKt: 110, fuelFlowPph: 50, powerSetting: "65 % / 2400 rpm" },
      descent: { tasKt: 115, angleDeg: 3, fuelFlowPph: 40 },
    });
    expect(input.descent?.rateFpm).toBe(610); // 115 kt × 101.27 ft/min per kt × tan 3°
    const result = await generateNavLogTool.execute({
      ...example,
      cruise: { tasKt: 110, fuelFlowPph: 50, powerSetting: "65 % / 2400 rpm" },
      descent: { tasKt: 115, angleDeg: 3, fuelFlowPph: 40 },
    });
    if (!result.success) throw new Error(result.error);
    expect(result.data.cruise).toEqual({
      tasKt: 110,
      fuelFlowPph: 50,
      powerSetting: "65 % / 2400 rpm",
    });
    expect(result.data.formattedHtml).toContain("65 % / 2400 rpm, 110 kt TAS, 50 pph");
    const both = generateNavLogInput.safeParse({
      ...example,
      descent: { tasKt: 115, rateFpm: 500, angleDeg: 3 },
    });
    expect(both.success).toBe(false);
  });

  it("places TOC where the climb time runs out at the climb ground speed", () => {
    const log = generateNavLog(
      parse({
        routePoints: NORTH,
        cruiseAltitudeFt: 3500,
        cruise: { tasKt: 120 },
        climb: { tasKt: 90, rateFpm: 700 },
        departureElevationFt: 0,
      }),
      JULY_2026,
    );
    // 3,500 ft at 700 fpm = 5 min; at 90 kt, 7.5 nm.
    expect(log.profile.topOfClimb?.distanceFromDepartureNm).toBe(7.5);
    expect(log.profile.topOfClimb?.timeFromDepartureMin).toBe(5);
    expect(log.legs[0]).toMatchObject({ to: "TOC", phase: "climb", altitudeFt: 3500 });
    expect(log.profile.topOfDescent).toBeNull();
    expect(log.notes.join(" ")).toMatch(/No descent performance/);
  });

  it("flies the whole route at cruise without climb or descent, and keeps the airway names", () => {
    const log = generateNavLog(
      parse({ routePoints: NORTH, cruiseAltitudeFt: 8000, cruise: { tasKt: 120 } }),
      JULY_2026,
    );
    expect(log.legs.map((leg) => leg.via)).toEqual(["DCT", "L10"]);
    expect(log.routeString).toBe("A DCT B L10 C");
    expect(log.legs.every((leg) => leg.groundSpeedKt === 120 && leg.phase === "cruise")).toBe(true);
    expect(log.legs[0]?.oatC).toBeNull();
    expect(log.fuel).toBeNull();
    expect(log.notes.join(" ")).toMatch(/No winds given/);
    expect(log.notes.join(" ")).toMatch(/No fuel flow given/);
  });

  it("does not round leg times before adding them", () => {
    const points = Array.from({ length: 11 }, (_, index) => ({
      identifier: `P${String(index)}`,
      latitude: 32 + index * 0.02,
      longitude: 35,
    }));
    const log = generateNavLog(
      parse({ routePoints: points, cruiseAltitudeFt: 5000, cruise: { tasKt: 100 } }),
      JULY_2026,
    );
    // 10 legs of 1.2 nm at 100 kt: 0.72 min each, 7.2 min in all (rounding first would give 10 or 0).
    expect(log.totals.eteMin).toBeCloseTo(7.2, 1);
  });

  it("plans the alternate from where the main route ends and adds its fuel", () => {
    const log = generateNavLog(
      parse({
        routePoints: NORTH,
        cruiseAltitudeFt: 6000,
        cruise: { tasKt: 120, fuelFlowPph: 60 },
        fuelOnboardLbs: 300,
        departureTimeUtc: "2026-07-01T08:00:00Z",
        reserves: { contingencyPercent: 5 },
        alternate: {
          routePoints: [{ identifier: "D", latitude: 33.3, longitude: 35.2 }],
          cruiseAltitudeFt: 4000,
        },
      }),
    );
    const alternate = log.alternate;
    expect(alternate?.airport).toBe("D");
    expect(alternate?.legs[0]?.from).toBe("C");
    expect(log.fuel?.alternateLbs).toBe(alternate?.totals.fuelBurnLbs);
    expect(log.fuel?.contingencyLbs).toBeCloseTo((log.fuel?.tripLbs ?? 0) * 0.05, 1);
    const mainEnd = log.legs.at(-1)?.fuelRemainingLbs ?? 0;
    expect(alternate?.legs[0]?.fuelRemainingLbs).toBeCloseTo(
      mainEnd - (alternate?.legs[0]?.fuelBurnLbs ?? 0),
      0,
    );
    expect(log.notes.join(" ")).toMatch(/leaves out: final reserve, taxi fuel/);
  });

  it("says when the fuel on board is less than required", () => {
    const log = generateNavLog(
      parse({
        routePoints: NORTH,
        cruiseAltitudeFt: 6000,
        cruise: { tasKt: 120, fuelFlowPph: 60 },
        fuelOnboardLbs: 20,
        reserves: { finalReserveMin: 45 },
      }),
      JULY_2026,
    );
    expect(log.fuel?.extraLbs).toBeLessThan(0);
    expect(log.notes.join(" ")).toMatch(/less than the required fuel/);
  });

  it("rejects incomplete or inconsistent performance", async () => {
    const base = { routePoints: NORTH, cruiseAltitudeFt: 6000 };
    const cases = [
      { ...base, cruise: { tasKt: 120 }, climb: { tasKt: 80, rateFpm: 500 } },
      {
        ...base,
        cruise: { tasKt: 120, fuelFlowPph: 60 },
        climb: { tasKt: 80, rateFpm: 500 },
        departureElevationFt: 0,
      },
      { ...base, cruise: { tasKt: 120 }, reserves: { finalReserveMin: 30 } },
      { ...base, cruise: { tasKt: 120 }, departureTimeUtc: "0930" },
      { ...base, cruise: { tasKt: 120 }, routePoints: NORTH.slice(0, 1) },
    ];
    for (const input of cases) {
      const result = await generateNavLogTool.execute(input);
      expect(result.success).toBe(false);
    }
  });

  it("fails clearly when the route is too short for the climb and descent", async () => {
    const result = await generateNavLogTool.execute({
      routePoints: NORTH.slice(0, 2),
      cruiseAltitudeFt: 20_000,
      cruise: { tasKt: 120 },
      climb: { tasKt: 80, rateFpm: 500 },
      descent: { tasKt: 120, rateFpm: 500 },
      departureElevationFt: 0,
      destinationElevationFt: 0,
    });
    expect(!result.success && result.error).toMatch(/too short to climb to and descend from 20000/);
  });

  it("fails clearly when the headwind stops all progress", async () => {
    const result = await generateNavLogTool.execute({
      routePoints: NORTH,
      cruiseAltitudeFt: 6000,
      cruise: { tasKt: 60 },
      winds: [{ altitudeFt: 6000, directionDeg: 360, speedKt: 80 }],
    });
    expect(!result.success && result.error).toMatch(/crosswind|headwind/);
  });

  it("times the descent on the track flown near the end of a long leg", () => {
    // A great circle from 60°N 10°W to 40°N 40°E turns about 30° along the way; with a 100 kt wind
    // the descent must still take exactly 39,000 ft / 2,500 fpm = 15.6 min.
    const log = generateNavLog(
      parse({
        routePoints: [
          { identifier: "A", latitude: 60, longitude: -10 },
          { identifier: "B", latitude: 40, longitude: 40 },
        ],
        cruiseAltitudeFt: 39_000,
        cruise: { tasKt: 480 },
        descent: { tasKt: 400, rateFpm: 2500 },
        destinationElevationFt: 0,
        winds: [{ altitudeFt: 20_000, directionDeg: 270, speedKt: 100 }],
      }),
      JULY_2026,
    );
    const descentMin = log.legs
      .filter((leg) => leg.phase === "descent")
      .reduce((sum, leg) => sum + leg.eteMin, 0);
    expect(descentMin).toBeCloseTo(15.6, 1);
    expect(log.legs.map((leg) => leg.to)).toEqual(["TOD", "B"]);
  });

  it("climbs out of the destination and descends into the alternate", () => {
    const log = generateNavLog(
      parse({
        routePoints: NORTH,
        cruiseAltitudeFt: 6000,
        cruise: { tasKt: 120 },
        climb: { tasKt: 80, rateFpm: 700 },
        descent: { tasKt: 120, rateFpm: 500 },
        departureElevationFt: 100,
        destinationElevationFt: 300,
        alternate: {
          routePoints: [{ identifier: "D", latitude: 33.6, longitude: 35 }],
          cruiseAltitudeFt: 4000,
          elevationFt: 50,
        },
      }),
      JULY_2026,
    );
    const legs = log.alternate?.legs ?? [];
    expect(legs.map((leg) => leg.phase)).toEqual(["climb", "cruise", "descent"]);
    expect(legs[0]?.altitudeFt).toBe(4000);
    expect(legs.at(-1)?.altitudeFt).toBe(100); // 50 ft, to the nearest 100
    expect(log.alternate?.profile.topOfClimb?.timeFromDepartureMin).toBeCloseTo(3700 / 700, 1);
  });

  it("gives null magnetic values outside WMM2025's validity", () => {
    const log = generateNavLog(
      parse({
        routePoints: NORTH,
        cruiseAltitudeFt: 6000,
        cruise: { tasKt: 120 },
        departureTimeUtc: "2031-01-01T00:00:00Z",
      }),
    );
    expect(log.legs[0]?.magneticCourseDeg).toBeNull();
    expect(log.legs[0]?.magneticHeadingDeg).toBeNull();
    expect(log.notes.join(" ")).toMatch(/2025.0-2030.0/);
  });
});

describe("nav log winds", () => {
  it("interpolates direction as a vector across north", () => {
    const wind = windAt(
      [
        { altitudeFt: 2000, directionDeg: 350, speedKt: 20 },
        { altitudeFt: 4000, directionDeg: 10, speedKt: 20 },
      ],
      3000,
    );
    expect([0, 360]).toContain(Math.round(wind?.directionDeg ?? -1));
    expect(wind?.speedKt).toBeCloseTo(19.7, 1);
    expect(wind?.isClamped).toBe(false);
    expect(wind?.temperatureC).toBeNull();
  });

  it("uses the nearest level beyond the given ones, and interpolates temperature", () => {
    const levels = [
      { altitudeFt: 2000, directionDeg: 270, speedKt: 10, temperatureC: 10 },
      { altitudeFt: 6000, directionDeg: 270, speedKt: 30, temperatureC: 2 },
    ];
    expect(windAt(levels, 9000)).toMatchObject({ speedKt: 30, isClamped: true });
    expect(windAt(levels, 4000)?.temperatureC).toBeCloseTo(6, 5);
    expect(windAt([], 4000)).toBeNull();
  });

  it("takes the levels of the forecast position nearest a point", () => {
    const levels = [
      { altitudeFt: 5000, directionDeg: 360, speedKt: 40, latitude: 32, longitude: 35 },
      { altitudeFt: 5000, directionDeg: 180, speedKt: 40, latitude: 33, longitude: 35 },
    ];
    expect(levelsNear(levels, { latitude: 32.1, longitude: 35 })).toEqual([levels[0]]);
    expect(levelsNear(levels, { latitude: 32.9, longitude: 35 })).toEqual([levels[1]]);
    const unplaced = [{ altitudeFt: 5000, directionDeg: 90, speedKt: 10 }];
    expect(levelsNear(unplaced, { latitude: 0, longitude: 0 })).toBe(unplaced);
  });

  it("flies each leg in the wind forecast nearest its midpoint", () => {
    const log = generateNavLog(
      parse({
        routePoints: NORTH,
        cruiseAltitudeFt: 5000,
        cruise: { tasKt: 100 },
        winds: [
          { altitudeFt: 5000, directionDeg: 360, speedKt: 40, latitude: 32, longitude: 35 },
          { altitudeFt: 5000, directionDeg: 180, speedKt: 40, latitude: 33, longitude: 35 },
        ],
      }),
      JULY_2026,
    );
    expect(log.legs[0]?.groundSpeedKt).toBe(60);
    expect(log.legs[1]?.groundSpeedKt).toBe(140);
    expect(log.notes.join(" ")).toMatch(/Winds by position/);
    expect(() =>
      parse({
        routePoints: NORTH,
        cruiseAltitudeFt: 5000,
        cruise: { tasKt: 100 },
        winds: [{ altitudeFt: 5000, directionDeg: 0, speedKt: 1, latitude: 32 }],
      }),
    ).toThrow(/latitude and longitude together/);
  });

  it("solves the wind triangle (FAA-H-8083-25C ch. 16)", () => {
    const cross = windTriangle(360, 100, { directionDeg: 90, speedKt: 20 });
    expect(cross.trueHeadingDeg).toBeCloseTo(11.54, 1); // asin(20 / 100)
    expect(cross.groundSpeedKt).toBeCloseTo(97.98, 1);
    const tail = windTriangle(360, 100, { directionDeg: 180, speedKt: 20 });
    expect(tail.groundSpeedKt).toBeCloseTo(120, 5);
    expect(tail.windComponentKt).toBeCloseTo(20, 5);
    expect(() => windTriangle(360, 50, { directionDeg: 90, speedKt: 60 })).toThrow(/crosswind/);
  });
});

describe("nav log into generate_flight_briefing", () => {
  it("is embedded as it comes, and its fuel fills the fuel section", async () => {
    const log = await generateNavLogTool.execute(
      generateNavLogTool.meta.example as Record<string, unknown>,
    );
    if (!log.success) throw new Error(log.error);
    const briefing = await generateFlightBriefingTool.execute({
      flight: generateFlightBriefingTool.meta.example.flight,
      navLog: log.data,
      excludeSections: ["weather", "notams", "weather_charts"],
    });
    if (!briefing.success) throw new Error(briefing.error);
    expect(briefing.data.sections).toEqual(expect.arrayContaining(["nav_log", "fuel"]));
    expect(briefing.data.formattedHtml).toContain("TOC");
    expect(briefing.data.formattedHtml).toContain("Required");
  }, 60_000);
});

describe("generate_nav_log cruise segments (step climbs)", () => {
  // 20° of latitude along the meridian, a point every degree (about 60 nm)
  const MERIDIAN = Array.from({ length: 21 }, (_, index) => ({
    identifier: `P${String(index)}`,
    latitude: index,
    longitude: 0,
  }));
  const jet = {
    routePoints: MERIDIAN,
    cruiseAltitudeFt: 31000,
    cruise: { tasKt: 480, fuelFlowPph: 20000 },
    climb: { tasKt: 400, rateFpm: 2000, fuelFlowPph: 26000 },
    descent: { tasKt: 440, rateFpm: 2000, fuelFlowPph: 8000 },
    departureElevationFt: 0,
    destinationElevationFt: 0,
  };
  const plan = (extra: Record<string, unknown>) =>
    generateNavLog(parse({ ...jet, ...extra }), JULY_2026);

  it("cruises each segment at its own level and flow, and descends from the last level", () => {
    const flat = plan({});
    const stepped = plan({
      cruiseSegments: [{ fromWaypoint: "P10", altitudeFt: 35000, fuelFlowPph: 17000 }],
    });
    const cruise = stepped.legs.filter((leg) => leg.phase === "cruise");
    const before = cruise.find((leg) => leg.to === "P10");
    const after = cruise.find((leg) => leg.to === "P11");
    expect(before?.altitudeFt).toBe(31000);
    expect(after?.altitudeFt).toBe(35000);
    expect(after?.tasKt).toBe(480); // carried forward
    expect((before?.fuelBurnLbs ?? 0) / (before?.eteMin ?? 1)).toBeCloseTo(20000 / 60, 0);
    expect((after?.fuelBurnLbs ?? 0) / (after?.eteMin ?? 1)).toBeCloseTo(17000 / 60, 0);
    // descent from FL350: 17.5 min at 440 kt, about 128 nm, instead of 15.5 min from FL310
    const todFlat = flat.profile.topOfDescent?.distanceFromDepartureNm ?? 0;
    const todStepped = stepped.profile.topOfDescent?.distanceFromDepartureNm ?? 0;
    expect(todFlat - todStepped).toBeCloseTo((2 * 440) / 60, 0);
    expect(stepped.legs.find((leg) => leg.to === "TOD")?.altitudeFt).toBe(35000);
    expect(stepped.fuel?.tripLbs ?? 0).toBeLessThan(flat.fuel?.tripLbs ?? 0);
    expect(stepped.notes.join(" ")).toContain("taken as instant");
  });

  it("refuses a segment off the route, in the climb, past top of descent or without a cruise flow", async () => {
    const fails = async (extra: Record<string, unknown>) => {
      const result = await generateNavLogTool.execute({ ...jet, ...extra });
      return result.success ? "" : result.error;
    };
    const at = (fromWaypoint: string) => ({
      cruiseSegments: [{ fromWaypoint, altitudeFt: 35000 }],
    });
    expect(await fails(at("NOWHERE"))).toContain("not a route point");
    expect(await fails(at("P20"))).toContain("not a route point");
    expect(await fails(at("P1"))).toContain("is in the climb");
    expect(await fails(at("P19"))).toContain("past top of descent");
    expect(
      await fails({
        cruiseSegments: [
          { fromWaypoint: "P12", altitudeFt: 35000 },
          { fromWaypoint: "P10", altitudeFt: 37000 },
        ],
      }),
    ).toContain("route order");
    expect(
      await fails({
        cruise: { tasKt: 480 },
        climb: { tasKt: 400, rateFpm: 2000 },
        descent: { tasKt: 440, rateFpm: 2000 },
        cruiseSegments: [{ fromWaypoint: "P10", fuelFlowPph: 17000 }],
      }),
    ).toContain("needs cruise.fuelFlowPph");
  });

  it("plans the alternate without the main route's segments", () => {
    const stepped = plan({
      cruiseSegments: [{ fromWaypoint: "P10", altitudeFt: 35000, fuelFlowPph: 17000 }],
      alternate: {
        routePoints: [{ identifier: "ALT", latitude: 23, longitude: 0 }],
        cruiseAltitudeFt: 20000,
        elevationFt: 0,
      },
    });
    const alternateCruise = stepped.alternate?.legs.filter((leg) => leg.phase === "cruise") ?? [];
    for (const leg of alternateCruise) expect(leg.altitudeFt).toBe(20000);
  });
});
