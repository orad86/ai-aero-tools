// Reference flights (docs/reference-flights.md): every file in flights/ is planned with the pure tools
// and compared with its expected figures. The second half proves the runner itself, both ways.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { generateNavLogTool } from "../../src/tools/navigation";
import { FIGURES, referenceFlight, type ReferenceFlight } from "./format";
import { compare, failuresOf, measure, runReferenceFlight, type FigureResult } from "./runner";

const DIR = join(__dirname, "flights");
const FILES = readdirSync(DIR)
  .filter((file) => file.endsWith(".json"))
  .sort();

const textOf = (file: string): string => readFileSync(join(DIR, file), "utf8");
const load = (file: string): ReferenceFlight => referenceFlight.parse(JSON.parse(textOf(file)));

/** A copy of a flight file as plain JSON, to change before parsing. */
const rawCopy = (file: string) => JSON.parse(textOf(file)) as Record<string, any>;

const statusOf = (results: readonly FigureResult[]) =>
  Object.fromEntries(results.map((result) => [result.figure, result.status]));

// Any request to a live service fails the test that made it.
const fetchSpy = vi.fn(() => Promise.reject(new Error("a reference flight called the network")));
beforeAll(() => vi.stubGlobal("fetch", fetchSpy));
afterAll(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

describe("reference flights", () => {
  it("include the roadmap's two test flights", () => {
    expect(FILES).toEqual(expect.arrayContaining(["b738-faor-hkjk.json", "da40-lgav-lgts.json"]));
  });

  describe.each(FILES)("%s", (file) => {
    it("follows the format and is named after its id", () => {
      expect(`${load(file).id}.json`).toBe(file);
    });

    it("holds no exact date", () => {
      expect(textOf(file)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    });

    it("has every measured figure within tolerance, and at least one", async () => {
      const results = await runReferenceFlight(load(file));
      expect(failuresOf(results)).toEqual([]);
      expect(results.filter((result) => result.status === "pass").length).toBeGreaterThan(0);
    });
  });

  it("DA40: the route distance is checked, the flight time is reported as not measured", async () => {
    const results = await runReferenceFlight(load("da40-lgav-lgts.json"));
    expect(statusOf(results)).toEqual({
      routeDistanceNm: "pass",
      directDistanceNm: "noExpectation",
      flightTimeMin: "notMeasured",
      tripFuelLbs: "noExpectation",
      contingencyFuelLbs: "noExpectation",
      finalReserveFuelLbs: "noExpectation",
    });
    expect(results.find((result) => result.figure === "flightTimeMin")?.message).toBe(
      "flightTimeMin: could not measure (inputs.performance is null, and generate_nav_log needs a cruise TAS); expected 81, tolerance ± 0.5",
    );
  });

  it("737-800: the route and the direct distance are checked", async () => {
    const results = await runReferenceFlight(load("b738-faor-hkjk.json"));
    expect(statusOf(results)).toMatchObject({ routeDistanceNm: "pass", directDistanceNm: "pass" });
    expect(results.filter((result) => result.status === "noExpectation")).toHaveLength(4);
  });
});

describe("the reference-flight runner", () => {
  it("fails a wrong expectation and names the figure, the expected value, the value found and the tolerance", async () => {
    const raw = rawCopy("da40-lgav-lgts.json");
    raw.expected.routeDistanceNm.value = 170;
    const results = await runReferenceFlight(referenceFlight.parse(raw));
    expect(results.find((result) => result.figure === "routeDistanceNm")).toEqual({
      figure: "routeDistanceNm",
      status: "fail",
      expected: 170,
      tolerance: 0.5,
      found: 162.1,
      message:
        "routeDistanceNm is out of tolerance: expected 170, tolerance ± 0.5, found 162.1 (off by 7.9)",
    });
    expect(failuresOf(results)).toHaveLength(1);
  });

  it("accepts a difference equal to the tolerance and refuses one just above it", async () => {
    const flight = load("da40-lgav-lgts.json");
    const found = await measure(flight);
    const status = (value: number) =>
      compare(flight, { ...found, routeDistanceNm: { value } })[0]?.status;
    expect([status(161.5), status(162.5), status(162.51), status(161.49)]).toEqual([
      "pass",
      "pass",
      "fail",
      "fail",
    ]);
  });

  // A flight in still air at one speed and fuel flow, so the expected time and fuel follow from their
  // definitions: time = distance / speed, fuel = flow × time, reserves as the policy states them.
  async function stillAirFlight(wrong: Partial<Record<"timeMin" | "tripLbs", number>> = {}) {
    const raw = rawCopy("da40-lgav-lgts.json");
    const TAS_KT = 120;
    const FLOW_PPH = 60;
    raw.inputs.performance = {
      source: "Round figures chosen for this test, not a DA40's",
      cruise: { tasKt: TAS_KT, fuelFlowPph: FLOW_PPH },
    };
    raw.inputs.reserves = {
      source: "Chosen for this test",
      contingencyPercent: 5,
      finalReserveMin: 45,
    };
    const { routeDistanceNm } = await measure(referenceFlight.parse(raw));
    const timeMin = ((routeDistanceNm.value ?? Number.NaN) / TAS_KT) * 60;
    const tripLbs = (FLOW_PPH * timeMin) / 60;
    const source = "The definition, computed in the test";
    // The nav log rounds each figure to 0.1, and the time is the sum of seven rounded legs.
    raw.expected.flightTimeMin = { value: wrong.timeMin ?? timeMin, tolerance: 0.4, source };
    raw.expected.tripFuelLbs = { value: wrong.tripLbs ?? tripLbs, tolerance: 0.4, source };
    raw.expected.contingencyFuelLbs = { value: tripLbs * 0.05, tolerance: 0.05, source };
    raw.expected.finalReserveFuelLbs = { value: FLOW_PPH * 0.75, tolerance: 0.05, source };
    return referenceFlight.parse(raw);
  }

  it("measures time and fuel with generate_nav_log when the flight has performance figures", async () => {
    const results = await runReferenceFlight(await stillAirFlight());
    expect(failuresOf(results)).toEqual([]);
    expect(statusOf(results)).toMatchObject({
      flightTimeMin: "pass",
      tripFuelLbs: "pass",
      contingencyFuelLbs: "pass",
      finalReserveFuelLbs: "pass",
    });
  });

  it("fails a wrong time and a wrong trip fuel", async () => {
    const results = await runReferenceFlight(await stillAirFlight({ timeMin: 60, tripLbs: 100 }));
    expect(statusOf(results)).toMatchObject({ flightTimeMin: "fail", tripFuelLbs: "fail" });
    expect(failuresOf(results)).toHaveLength(2);
  });

  it("reports fuel as not measured without a fuel flow, and a reserve without its policy", async () => {
    const raw = rawCopy("da40-lgav-lgts.json");
    const source = "Chosen for this test";
    const want = { value: 1, tolerance: 0, source };
    Object.assign(raw.expected, { tripFuelLbs: want, contingencyFuelLbs: want });
    raw.inputs.performance = { source, cruise: { tasKt: 120 } };
    const noFlow = await runReferenceFlight(referenceFlight.parse(raw));
    expect(statusOf(noFlow)).toMatchObject({ tripFuelLbs: "notMeasured" });
    expect(noFlow.find((result) => result.figure === "tripFuelLbs")?.message).toContain(
      "could not measure (inputs.performance gives no fuel flow)",
    );

    raw.inputs.performance.cruise.fuelFlowPph = 60;
    const noPolicy = await runReferenceFlight(referenceFlight.parse(raw));
    expect(statusOf(noPolicy)).toMatchObject({
      tripFuelLbs: "fail",
      contingencyFuelLbs: "notMeasured",
    });
  });

  it("passes climb, descent, elevations and winds to generate_nav_log as the file gives them", async () => {
    const raw = rawCopy("da40-lgav-lgts.json");
    const source = "Chosen for this test";
    const climb = { tasKt: 80, rateFpm: 500, fuelFlowPph: 70 };
    const descent = { tasKt: 120, rateFpm: 500, fuelFlowPph: 40 };
    const levels = [{ altitudeFt: 9000, directionDeg: 340, speedKt: 30, temperatureC: -5 }];
    const reserves = { contingencyPercent: 5, finalReserveMin: 45 };
    Object.assign(raw.inputs, {
      performance: { source, cruise: { tasKt: 120, fuelFlowPph: 60 }, climb, descent },
      departureElevationFt: 300,
      destinationElevationFt: 20,
      winds: { source, levels },
      reserves: { source, ...reserves },
      departureTimeOfDayUtc: "08:00",
    });
    const flight = referenceFlight.parse(raw);
    const direct = await generateNavLogTool.execute({
      routePoints: flight.inputs.route.points,
      cruiseAltitudeFt: 9000,
      cruise: { tasKt: 120, fuelFlowPph: 60 },
      climb,
      descent,
      departureElevationFt: 300,
      destinationElevationFt: 20,
      winds: levels,
      reserves,
      departureTimeUtc: "2026-12-01T08:00:00Z",
    });
    if (!direct.success) throw new Error(direct.error);
    const found = await measure(flight);
    expect(found.flightTimeMin.value).toBe(direct.data.totals.eteMin);
    expect(found.tripFuelLbs.value).toBe(direct.data.fuel?.tripLbs);
    expect(found.contingencyFuelLbs.value).toBe(direct.data.fuel?.contingencyLbs);
    // A headwind, a climb and a descent: not the still-air cruise time.
    const stillAir = await measure(await stillAirFlight());
    expect(found.flightTimeMin.value).toBeGreaterThan((stillAir.flightTimeMin.value ?? 0) + 5);
  });

  it("stops with the tool's own error when a flight cannot be planned", async () => {
    const raw = rawCopy("da40-lgav-lgts.json");
    raw.inputs.performance = {
      source: "Chosen for this test",
      cruise: { tasKt: 120 },
      climb: { tasKt: 80, rateFpm: 500 },
    };
    await expect(runReferenceFlight(referenceFlight.parse(raw))).rejects.toThrow(
      /da40-lgav-lgts: generate_nav_log could not plan the flight: .*departureElevationFt/s,
    );
  });
});

describe("the reference-flight format", () => {
  const issuesOf = (change: (raw: Record<string, any>) => void): string[] => {
    const raw = rawCopy("da40-lgav-lgts.json");
    change(raw);
    const parsed = referenceFlight.safeParse(raw);
    return parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join("."));
  };

  it("accepts the seeded file unchanged", () => {
    expect(issuesOf(() => undefined)).toEqual([]);
  });

  it("refuses a key it does not have, such as a registration or a pilot's name", () => {
    expect(issuesOf((raw) => (raw.inputs.registration = "SX-ABC"))).toEqual(["inputs"]);
    expect(issuesOf((raw) => (raw.pilot = "A. Pilot"))).toEqual([""]);
  });

  it("refuses a day in the month", () => {
    expect(issuesOf((raw) => (raw.inputs.month = "2026-12-14"))).toEqual(["inputs.month"]);
  });

  it("refuses an expected value without a tolerance or without a source", () => {
    expect(issuesOf((raw) => delete raw.expected.routeDistanceNm.tolerance)).toEqual([
      "expected.routeDistanceNm",
    ]);
    expect(issuesOf((raw) => delete raw.expected.routeDistanceNm.source)).toEqual([
      "expected.routeDistanceNm",
    ]);
  });

  it("refuses a figure left out without saying so", () => {
    expect(issuesOf((raw) => delete raw.expected.tripFuelLbs)).toEqual(["expected.tripFuelLbs"]);
    expect(issuesOf((raw) => (raw.expected.tripFuelLbs = { value: null }))).toEqual([
      "expected.tripFuelLbs",
    ]);
  });

  it("refuses a route that does not join the two airports", () => {
    expect(issuesOf((raw) => raw.inputs.route.points.pop())).toEqual(["inputs.route.points"]);
  });

  it("has one expectation for each figure the runner measures", () => {
    expect(Object.keys(load("da40-lgav-lgts.json").expected)).toEqual([...FIGURES]);
  });
});
