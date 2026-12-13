import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Every document tool must treat input and fetched text as plain text:
// hostile strings come out escaped, never as live markup.

vi.mock("@aws-sdk/client-dynamodb", () => ({ DynamoDBClient: class {} }));
vi.mock("@aws-sdk/lib-dynamodb", () => ({
  DynamoDBDocumentClient: { from: vi.fn().mockReturnValue({ send: vi.fn() }) },
  GetCommand: class {},
  PutCommand: class {},
  QueryCommand: class {},
  UpdateCommand: class {},
  DeleteCommand: class {},
  ScanCommand: class {},
}));

import { generateNavLogTool } from "../../src/tools/navigation";
import { calculateWeightBalanceTool } from "../../src/tools/aircraft/calculate-weight-balance";
import { generateWeatherChartsTool } from "../../src/tools/weather";
import {
  footerDisclaimer,
  formatNumber,
  formatTime,
  generateAlert,
  generateDocFooter,
  generateSummaryCard,
} from "../../src/utils/html-templates";

const SCRIPT = "<script>alert(1)</script>";
const IMG_ONERROR = '<img src=x onerror="alert(1)">';

/** Fails if the HTML contains anything that would run script or load a remote URL. */
function expectNoLiveMarkup(html: string): void {
  expect(html).not.toMatch(/<script/i);
  expect(html).not.toMatch(/<img[^>]*onerror/i);
  expect(html).not.toMatch(/<iframe/i);
  expect(html).not.toMatch(/url\(\s*['"]?https?:/i);
  expect(html).not.toMatch(/javascript:/i);
}

const originalFetch = globalThis.fetch;
beforeEach(() => {
  // No real network: every upstream call fails, tools must degrade gracefully.
  globalThis.fetch = vi.fn(async () => new Response("unavailable", { status: 503 }));
});
afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("generate_nav_log", () => {
  it("escapes waypoint identifiers in the leg table", async () => {
    const result: any = await generateNavLogTool.execute({
      routePoints: [
        { identifier: "LLBG", latitude: 32.0114, longitude: 34.8867 },
        { identifier: "<b>X</b>", latitude: 33.5, longitude: 33.9 },
        { identifier: "LCLK", latitude: 34.875, longitude: 33.6249 },
      ],
      aircraftType: `C172 ${IMG_ONERROR}`,
      cruiseAltitudeFt: 8000,
      departureTimeUtc: "2026-04-07T12:00:00Z",
      cruise: { tasKt: 110, fuelFlowPph: 50 },
      fuelOnboardLbs: 300,
    });
    expect(result.success).toBe(true);
    expect(result.data.formattedHtml).toContain("&lt;B&gt;X&lt;/B&gt;");
    expectNoLiveMarkup(result.data.formattedHtml);
  });
});

describe("calculate_weight_balance", () => {
  it("escapes load labels", async () => {
    const result = await calculateWeightBalanceTool.execute({
      aircraftModel: "C172S",
      emptyWeightLbs: 1680,
      emptyArmIn: 39.6,
      stationLoads: [{ station: "frontSeats", weightLbs: 180, label: `Pilot ${SCRIPT}` }],
      fuelGal: 30,
    });
    if (!result.success) throw new Error(result.error);
    expect(result.data.formattedHtml).toContain("Pilot &lt;script&gt;");
    expectNoLiveMarkup(result.data.formattedHtml);
  });

  it("escapes the aircraft, station and source text of a caller profile", async () => {
    const result = await calculateWeightBalanceTool.execute({
      aircraft: {
        name: `Hostile ${SCRIPT}`,
        maxTakeoffWeightLbs: 2500,
        stations: [{ id: "pilot", name: `Pilot ${IMG_ONERROR}`, armIn: 37, maxWeightLbs: 100 }],
        fuelArmIn: 48,
        usableFuelGal: 50,
        cgEnvelope: [
          { weightLbs: 1500, forwardLimitIn: 35, aftLimitIn: 47 },
          { weightLbs: 2500, forwardLimitIn: 41, aftLimitIn: 47 },
        ],
        source: `POH ${SCRIPT}`,
      },
      emptyWeightLbs: 1500,
      emptyArmIn: 40,
      stationLoads: [{ station: "pilot", weightLbs: 180 }],
      fuelGal: 30,
    });
    if (!result.success) throw new Error(result.error);
    // over the station maximum, so the name is echoed in a failed check and a warning too
    expect(result.data.isWithinLimits).toBe(false);
    expect(result.data.formattedHtml).toContain("Hostile &lt;script&gt;");
    expectNoLiveMarkup(result.data.formattedHtml);
    expectNoLiveMarkup(result.data.envelopeChartSvg);
  });
});

describe("generate_weather_charts", () => {
  it("never fetches a chart URL outside the allowlist and reports it as skipped", async () => {
    const result: any = await generateWeatherChartsTool.execute({
      charts: [
        { title: "Metadata", url: "http://169.254.169.254/latest/meta-data" },
        { title: "Internal", url: "https://intranet.example.com/chart.png" },
      ],
    });
    expect(result.success).toBe(true);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(result.data.skippedCharts).toHaveLength(2);
    expect(result.data.formattedHtml).not.toContain("169.254.169.254");
  });

  it("escapes chart titles and descriptions", async () => {
    const result: any = await generateWeatherChartsTool.execute({
      charts: [
        {
          title: SCRIPT,
          url: "https://aviationweather.gov/data/products/fax/F24_sigwx_mid_eur.gif",
          description: IMG_ONERROR,
        },
      ],
    });
    expect(result.success).toBe(true);
    expectNoLiveMarkup(result.data.formattedHtml);
    expect(result.data.formattedHtml).toContain("&lt;script&gt;");
  });
});

describe("shared html-templates helpers", () => {
  it("format minutes as H:MM, rounding first, past 24 hours too", () => {
    expect(formatTime(59.6)).toBe("1:00");
    expect(formatTime(125)).toBe("2:05");
    expect(formatTime(1530)).toBe("25:30");
  });

  it("escape their plain-text parameters", () => {
    expect(generateSummaryCard({ label: SCRIPT, value: "1", subtext: IMG_ONERROR })).not.toContain(
      "<script",
    );
    expect(generateAlert({ title: "W", items: [SCRIPT], type: "warning" })).toContain(
      "<li>&lt;script&gt;",
    );
  });

  it("formatNumber never passes a string through unchanged", () => {
    expect(formatNumber(SCRIPT as unknown as number)).toBe("N/A");
    expect(formatNumber(1234)).toBe((1234).toLocaleString());
  });
});

describe("document footer", () => {
  it("always says the document is not for operational navigation, once", () => {
    expect(footerDisclaimer("For planning only.")).toBe(
      "For planning only. Not for operational navigation.",
    );
    expect(footerDisclaimer()).toMatch(/Not for operational navigation\.$/);
    const own = "For planning only. Not for operational navigation: check every figure.";
    expect(footerDisclaimer(own)).toBe(own);
    expect(generateDocFooter({ disclaimer: SCRIPT })).toContain(
      "&lt;script&gt;alert(1)&lt;/script&gt; Not for operational navigation.",
    );
  });
});
