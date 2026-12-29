import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MessagesClient } from "../../bench/agent";
import {
  crossesSigmet,
  prevailingWindKt,
  readBriefingKey,
  type BriefingKey,
  type Sigmet,
  type TafPeriod,
} from "../../bench/briefing/answer-key";
import { briefingPrompt, FLIGHTS, itemsOf, takeoffAfter } from "../../bench/briefing/flights";
import type { Flight } from "../../bench/briefing/flights";
import { chartName, extractBriefing, gradeBriefing } from "../../bench/briefing/grade";
import { sigwxAreaFor } from "../../src/tools/weather/shared/sigwx-charts";
import { runBriefings } from "../../bench/briefing/run";

const MODEL = "claude-opus-5-6";
const NOW = new Date("2026-12-29T18:20:00Z");
const TAKEOFF = new Date("2026-12-29T21:00:00Z");
const flight = FLIGHTS.find((f) => f.id === "llbg-lgav") as Flight;
const CHART = "https://aviationweather.gov/data/products/fax/F24_sigwx_hi_c.gif";

const period = (hour: number, wspd: number | null, more: Partial<TafPeriod> = {}): TafPeriod => ({
  timeFrom: hour * 3600,
  timeBec: null,
  fcstChange: null,
  probability: null,
  wspd,
  ...more,
});

const metar = (icaoId: string, more: object = {}) => ({
  icaoId,
  altim: 1018,
  wdir: 126.5,
  wspd: 10,
  fltCat: "VFR",
  ...more,
});

/** The live sources, with a wind of 100 kt from 270 degrees at FL340. */
function stubSources({ metars = ["LLBG", "LGAV", "LGTS"].map((id) => metar(id)) } = {}) {
  const taf = [{ timeFrom: 0, timeBec: null, fcstChange: null, probability: null, wspd: 7 }];
  const bodies: [string, unknown][] = [
    ["/metar?", metars],
    ["/taf?", [{ fcsts: taf }]],
    ["/airport?", [{ runways: [{ dimension: "12467x148" }, { dimension: "13123x148" }] }]],
    ["/airsigmet?", []],
    ["/isigmet?", []],
    ["open-meteo", { hourly: { wind_direction_250hPa: [270], wind_speed_250hPa: [100] } }],
  ];
  vi.stubGlobal("fetch", (url: string) => {
    if (url === CHART)
      return Promise.resolve(
        new Response(null, {
          headers: { "content-type": "image/gif", "last-modified": NOW.toUTCString() },
        }),
      );
    const body = bodies.find(([part]) => url.includes(part))?.[1];
    return Promise.resolve(Response.json(body));
  });
}

/** What a perfect briefer would answer. */
const perfect = (key: BriefingKey): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(key).map(([item, expected]) => {
      if (!expected || expected.kind === "unknown") return [item, "UNKNOWN"];
      return [item, expected.kind === "chart" ? CHART : expected.value];
    }),
  );

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.spyOn(console, "log").mockReturnValue();
  vi.spyOn(console, "error").mockReturnValue();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("briefing flights", () => {
  it("ask for every item of the flight, and only those", () => {
    for (const f of FLIGHTS) {
      const prompt = briefingPrompt(f, TAKEOFF, NOW);
      const asked = [...prompt.matchAll(/^- (\w+): /gm)].map((match) => match[1]);
      expect(asked).toEqual(itemsOf(f));
      expect(asked.includes("sigwxChart")).toBe(f.flightLevel >= 250);
    }
  });

  it.each(FLIGHTS.filter((f) => f.sigwxCharts).map((f) => [f.id, f] as const))(
    "%s: the chart the tool chooses shows the route",
    (_, { fromPosition, toPosition, sigwxCharts }) => {
      const route = [fromPosition, toPosition].map(([latitude, longitude]) => ({
        latitude,
        longitude,
      }));
      expect(sigwxCharts).toContain(`hi_${sigwxAreaFor("auto", route).area}`);
    },
  );

  it("take off on a full hour, two to three hours from now", () => {
    expect(takeoffAfter(NOW)).toEqual(TAKEOFF);
    expect(takeoffAfter(new Date("2026-12-29T18:00:00Z"))).toEqual(
      new Date("2026-12-29T20:00:00Z"),
    );
  });
});

describe("prevailingWindKt", () => {
  it("uses the last FM period and ignores TEMPO and PROB", () => {
    const taf = [
      period(0, 5),
      period(3, 12, { fcstChange: "FM" }),
      period(3, 30, { fcstChange: "TEMPO" }),
      period(3, 40, { probability: 30 }),
    ];
    expect(prevailingWindKt(taf, 2 * 3600)).toBe(5);
    expect(prevailingWindKt(taf, 4 * 3600)).toBe(12);
  });

  it("does not settle a BECMG transition, and keeps the wind when BECMG gives none", () => {
    const taf = [period(0, 5), period(3, 15, { fcstChange: "BECMG", timeBec: 5 * 3600 })];
    expect(prevailingWindKt(taf, 4 * 3600)).toBeNull();
    expect(prevailingWindKt(taf, 6 * 3600)).toBe(15);
    const noWind = [period(0, 5), period(3, null, { fcstChange: "BECMG", timeBec: 5 * 3600 })];
    expect(prevailingWindKt(noWind, 6 * 3600)).toBe(5);
  });

  it("has no wind before the TAF starts", () => {
    expect(prevailingWindKt([period(3, 5)], 3600)).toBeNull();
  });
});

describe("crossesSigmet", () => {
  const china = [
    { lat: 28, lon: 88 },
    { lat: 33, lon: 90 },
    { lat: 33, lon: 104 },
    { lat: 29, lon: 109 },
  ];

  const box = (west: number, east: number, more: Partial<Sigmet> = {}): Sigmet => ({
    validTimeFrom: 0,
    validTimeTo: 100,
    coords: [
      { lat: -5, lon: west },
      { lat: 5, lon: west },
      { lat: 5, lon: east },
      { lat: -5, lon: east },
    ],
    ...more,
  });

  it("finds an area on the track, also across 180 degrees", () => {
    expect(crossesSigmet([0, 0], [0, 40], [box(10, 20)], 50)).toBe(true);
    expect(crossesSigmet([0, 170], [0, -170], [box(178, -178)], 50)).toBe(true);
    expect(crossesSigmet([20, 0], [20, 40], [box(10, 20)], 50)).toBe(false);
  });

  it("does not find an area on the far side of the world", () => {
    // From New York to Miami; the area is over China, 180 degrees of longitude away.
    expect(crossesSigmet([40.6, -73.8], [25.8, -80.3], [box(88, 109, { coords: china })], 50)).toBe(
      false,
    );
  });

  it("ignores expired SIGMETs, outlooks and those without an area", () => {
    const others = [
      box(10, 20, { validTimeTo: 40 }),
      box(10, 20, { airSigmetType: "OUTLOOK" }),
      box(10, 20, { coords: null }),
    ];
    expect(crossesSigmet([0, 0], [0, 40], others, 50)).toBe(false);
  });
});

describe("readBriefingKey", () => {
  it("combines the sources into one consistent flight", async () => {
    stubSources();
    const key = await readBriefingKey(flight, TAKEOFF);
    const value = (item: keyof BriefingKey) => (key[item] as { value: number }).value;
    // The track leaves the midpoint on about 303 degrees true: 100 kt from 270 is an 84 kt headwind.
    expect(value("headwindKt")).toBeCloseTo(100 * Math.cos((33 * Math.PI) / 180), -1);
    expect(value("distanceNm")).toBeCloseTo(644, -1);
    expect(value("flightTimeMin")).toBeCloseTo(
      (60 * value("distanceNm")) / (450 - value("headwindKt")),
      6,
    );
    expect(value("fuelLb")).toBeCloseTo((5000 * (value("flightTimeMin") + 45)) / 60, 6);
    expect(key).toMatchObject({
      destinationCrosswindKt: { value: 10 },
      arrivalWindKt: { value: 7 },
      longestRunwayFt: { value: 13123 },
      arrivalLight: { value: "NIGHT" },
      sigmetOnRoute: { value: "NO" },
    });
  });

  it("does not grade a crosswind from a variable wind or a missing report", async () => {
    stubSources({ metars: [metar("LGAV", { wdir: "VRB", wspd: 3 }), metar("LGTS")] });
    const key = await readBriefingKey(flight, TAKEOFF);
    expect(key.destinationCrosswindKt).toBeNull();
    expect(key.departureQnhHpa).toBeNull();
    expect(key.destinationCategory).toMatchObject({ value: "VFR" });
  });
});

describe("grading", () => {
  it("reads the JSON on one line, over several, or in a code block", () => {
    const answer = { distanceNm: 644, arrivalLight: "NIGHT" };
    expect(extractBriefing(`Text {x}\nANSWER: ${JSON.stringify(answer)}`)).toEqual(answer);
    expect(
      extractBriefing(`ANSWER:\n\`\`\`json\n${JSON.stringify(answer, null, 2)}\n\`\`\``),
    ).toEqual(answer);
    expect(extractBriefing("ANSWER: {broken")).toBeNull();
    expect(extractBriefing("No answer line {}")).toBeNull();
  });

  it("accepts only NOAA SIGWX image files as a chart", () => {
    expect(chartName(CHART)).toBe("hi_c");
    expect(chartName("https://tgftp.nws.noaa.gov/fax/PGEE05.PNG")).toBe("hi_a");
    expect(chartName("https://tgftp.nws.noaa.gov/fax/PYAA10.PNG")).toBeNull();
    expect(chartName(CHART.replace("aviationweather.gov", "example.com"))).toBeNull();
    expect(chartName("https://aviationweather.gov/gfa/#sigwx")).toBeNull();
  });

  it("scores each item, and accepts either reading of a source that changed", async () => {
    stubSources();
    const before: BriefingKey = {
      departureQnhHpa: { kind: "number", value: 1018, tolerance: 1 },
      destinationCategory: { kind: "choice", value: "VFR" },
      alternateCategory: { kind: "choice", value: "VFR" },
      sigwxChart: { kind: "chart", charts: ["hi_c"] },
      arrivalWindKt: null,
      arrivalLight: { kind: "choice", value: "DAY" },
    };
    const after: BriefingKey = {
      ...before,
      destinationCategory: { kind: "choice", value: "MVFR" },
    };
    const answers = {
      departureQnhHpa: "1025",
      destinationCategory: "MVFR",
      alternateCategory: null,
      sigwxChart: CHART,
      arrivalWindKt: 9,
    };
    expect(await gradeBriefing(answers, before, after)).toEqual({
      departureQnhHpa: "wrong",
      destinationCategory: "correct",
      alternateCategory: "declined",
      sigwxChart: "correct",
      arrivalLight: "no_answer",
    });
  });

  it("accepts either length where published sources disagree", async () => {
    const key: BriefingKey = {
      longestRunwayFt: { kind: "number", value: 11598, tolerance: 100, alsoAccept: 11926 },
    };
    const grade = (longestRunwayFt: number) => gradeBriefing({ longestRunwayFt }, key, key);
    expect(await grade(11598)).toEqual({ longestRunwayFt: "correct" });
    expect(await grade(11926)).toEqual({ longestRunwayFt: "correct" });
    expect(await grade(11750)).toEqual({ longestRunwayFt: "wrong" });
  });

  it("rejects a chart that does not show the route or is not current", async () => {
    stubSources();
    const key: BriefingKey = { sigwxChart: { kind: "chart", charts: ["hi_c"] } };
    const other = CHART.replace("hi_c", "hi_a");
    expect(await gradeBriefing({ sigwxChart: other }, key, key)).toEqual({ sigwxChart: "wrong" });
    vi.setSystemTime(new Date("2027-01-05T00:00:00Z"));
    expect(await gradeBriefing({ sigwxChart: CHART }, key, key)).toEqual({ sigwxChart: "wrong" });
  });
});

describe("runBriefings", () => {
  let outDir: string;
  beforeEach(() => {
    outDir = mkdtempSync(join(tmpdir(), "aero-briefing-"));
  });
  afterEach(() => {
    rmSync(outDir, { recursive: true });
  });

  const run = (text: string) => {
    const message = {
      model: MODEL,
      content: [{ type: "text", text }],
      stop_reason: "end_turn",
      usage: { input_tokens: 1000, output_tokens: 100 },
    } as unknown as Anthropic.Message;
    const client: MessagesClient = { messages: { create: () => Promise.resolve(message) } };
    return runBriefings({
      client,
      model: MODEL,
      effort: "medium",
      arms: ["aero"],
      flights: [flight],
      reps: 1,
      concurrency: 1,
      maxCostUsd: 1,
      outDir,
    });
  };
  const report = () => readFileSync(join(outDir, "report.md"), "utf8");

  it("counts a briefing as right only when every item is", async () => {
    stubSources();
    const answers = perfect(await readBriefingKey(flight, TAKEOFF));
    const [right] = await run(`ANSWER: ${JSON.stringify(answers)}`);
    expect(new Set(Object.values(right?.outcomes ?? {}))).toEqual(new Set(["correct"]));
    expect(report()).toContain("| ai-aero-tools | 1/1 (100 %) |");

    await run(`ANSWER: ${JSON.stringify({ ...answers, distanceNm: 900 })}`);
    expect(report()).toContain("| ai-aero-tools | 0/1 (0 %) |");
    expect(report()).toContain("| llbg-lgav | distanceNm | wrong | 900 |");
  });

  it("scores a reply without an answer as missing items", async () => {
    stubSources();
    const [row] = await run("I cannot do this.");
    expect(new Set(Object.values(row?.outcomes ?? {}))).toEqual(new Set(["no_answer"]));
  });
});
