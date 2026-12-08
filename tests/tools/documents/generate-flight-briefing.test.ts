// generate_flight_briefing: given data is used as is, missing weather and NOTAMs are fetched,
// sections without data are left out, and everything from the caller is escaped or sanitized.

import { beforeEach, describe, expect, it, vi } from "vitest";

const { getMetarTafMock, getNotamsMock } = vi.hoisted(() => ({
  getMetarTafMock: vi.fn(),
  getNotamsMock: vi.fn(),
}));
vi.mock("../../../src/tools/weather/get-metar-taf/logic", () => ({ getMetarTaf: getMetarTafMock }));
vi.mock("../../../src/tools/airspace/get-notams/logic", () => ({ getNotams: getNotamsMock }));

import { EXAMPLE_FLIGHT, generateFlightBriefingTool } from "../../../src/tools/documents";
import { MAX_INFORMATIONAL_NOTAMS } from "../../../src/tools/documents/generate-flight-briefing/html-sections";
import { notamCategory } from "../../../src/utils/notam/notam-category";

const SCRIPT = "<script>alert(1)</script>";
const FLIGHT = { ...EXAMPLE_FLIGHT, alternateIcao: undefined };

const notam = (id: string, qcode: string | null, text: string) => ({ id, qcode, text });

async function brief(input: Record<string, unknown>) {
  const result = await generateFlightBriefingTool.execute({ flight: FLIGHT, ...input });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

beforeEach(() => {
  getMetarTafMock.mockReset().mockImplementation(async ({ icao }: { icao: string }) => ({
    icao,
    metar: { raw: `METAR ${icao} 071200Z 30010KT 9999 FEW030 18/10 Q1015` },
    taf: null,
  }));
  getNotamsMock.mockReset().mockImplementation(async ({ icao }: { icao: string }) => ({
    icao,
    source: "notams.online",
    count: 1,
    notams: [notam("A0001/26", "QMRLC", `A0001/26 NOTAMN A) ${icao} E) RWY 16/34 CLSD`)],
    isPossiblyIncomplete: false,
    notes: [],
  }));
});

describe("generate_flight_briefing", () => {
  it("fetches weather and NOTAMs for each airport and lists the sections it left out", async () => {
    const data = await brief({});
    expect(getMetarTafMock).toHaveBeenCalledTimes(2);
    expect(data.airports.map((airport) => [airport.role, airport.icao, airport.name])).toEqual([
      ["departure", "LLHZ", "Herzliya Airport"],
      ["destination", "LLHA", "Uri Michaeli Haifa International Airport"],
    ]);
    expect(data.airports[0]?.weather).toEqual({
      metar: "METAR LLHZ 071200Z 30010KT 9999 FEW030 18/10 Q1015",
      taf: null,
      source: "fetched",
    });
    expect(data.airports[0]?.notams?.notams[0]?.category).toBe("critical");
    expect(data.sections).toEqual(["flight_summary", "weather", "notams", "flight_plan_form"]);
    expect(data.notes).toEqual([
      "No nav_log section: pass generate_nav_log output as navLog.",
      expect.stringContaining("No fuel section"),
      expect.stringContaining("No weight_balance section"),
      expect.stringContaining("No weather_charts section"),
    ]);
    expect(data.icaoMessage).toContain("(FPL-4XCGB-VG");
    expect(data.formattedHtml).toContain("RWY 16/34 CLSD");
  });

  it("uses get_metar_taf and get_notams output as given and fetches nothing for it", async () => {
    const data = await brief({
      metarTaf: [
        { icao: "LLHZ", metar: { raw: "METAR LLHZ GIVEN" }, taf: null },
        { icao: "llha", metar: null, taf: { raw: "TAF LLHA GIVEN" } },
      ],
      notams: [
        { icao: "LLHZ", source: "Notamify", notams: [] },
        { icao: "LLHA", source: "Notamify", notams: [], isPossiblyIncomplete: true },
      ],
    });
    expect(getMetarTafMock).not.toHaveBeenCalled();
    expect(getNotamsMock).not.toHaveBeenCalled();
    expect(data.airports[1]?.weather?.taf).toBe("TAF LLHA GIVEN");
    expect(data.airports[1]?.notams?.source).toBe("given (Notamify)");
    expect(data.airports[1]?.notes[0]).toContain("may be incomplete");
  });

  it("fetches nothing for sections left out, and briefs each airport once", async () => {
    const data = await brief({
      flight: { ...FLIGHT, alternateIcao: "LLHZ" },
      excludeSections: ["weather", "notams"],
    });
    expect(getMetarTafMock).not.toHaveBeenCalled();
    expect(getNotamsMock).not.toHaveBeenCalled();
    expect(data.airports).toHaveLength(2);
    expect(data.sections).not.toContain("weather");
  });

  it("puts a failed upstream call in the airport's notes instead of failing", async () => {
    getMetarTafMock.mockRejectedValue(new Error("aviationweather.gov timed out"));
    getNotamsMock.mockRejectedValue(new Error("both NOTAM sources failed"));
    const data = await brief({});
    expect(data.airports[0]?.weather).toEqual({ metar: null, taf: null, source: null });
    expect(data.airports[0]?.notams).toBeNull();
    expect(data.airports[0]?.notes).toEqual([
      "METAR/TAF not available: aviationweather.gov timed out",
      "NOTAMs not available: both NOTAM sources failed",
    ]);
    expect(data.formattedHtml).toContain("NOTAMs not available.");
    expect(data.formattedHtml).toContain("METAR/TAF not available: aviationweather.gov timed out");
    expect(data.formattedHtml).toContain("NOTAMs not available: both NOTAM sources failed");
  });

  it("says on the page when an empty NOTAM list may be incomplete", async () => {
    getNotamsMock.mockImplementation(async ({ icao }: { icao: string }) => ({
      icao,
      source: "notams.online",
      count: 0,
      notams: [],
      isPossiblyIncomplete: true,
      notes: [],
    }));
    const data = await brief({ excludeSections: ["weather"] });
    expect(data.formattedHtml).toContain(
      "No NOTAMs found (notams.online); the list may be incomplete.",
    );
    expect(data.formattedHtml).toContain("The NOTAM list may be incomplete");
    expect(data.formattedHtml).not.toContain("No NOTAMs in force");
  });

  it("shows critical and operational NOTAMs in full and caps informational ones by count", async () => {
    const long = "X".repeat(3000);
    const informational = Array.from({ length: MAX_INFORMATIONAL_NOTAMS + 3 }, (_, index) =>
      notam(`C${String(index)}/26`, "QKKKK", `CHECKLIST END-INFO-${String(index)}`),
    );
    const data = await brief({
      notams: [
        {
          icao: "LLHZ",
          notams: [
            notam("A1/26", "QMRLC", `RWY CLSD ${long} END-CRIT`),
            notam("A2/26", "QOBCE", "CRANE END-OPS"),
            ...informational,
          ],
        },
        { icao: "LLHA", notams: [] },
      ],
    });
    const html = data.formattedHtml;
    expect(html).toContain(`${long} END-CRIT`);
    expect(html).toContain("END-OPS");
    expect(html).toContain(`END-INFO-${String(MAX_INFORMATIONAL_NOTAMS - 1)}<`);
    expect(html).not.toContain(`END-INFO-${String(MAX_INFORMATIONAL_NOTAMS)}<`);
    expect(html).toContain("3 more informational NOTAMs not shown.");
  });

  it("shows check_flight_compliance's verdict, the failed checks and its fuel", async () => {
    const data = await brief({
      compliance: {
        isCompliant: false,
        isFuelCompliant: true,
        checks: [
          {
            regulation: "91.169",
            description: "Alternate",
            status: "fail",
            details: "Alternate required but none filed",
          },
        ],
        fuel: {
          tripLbs: 60,
          alternateLbs: 0,
          reserveLbs: 22.5,
          reserveMin: 30,
          holdingLbs: 0,
          contingencyLbs: 6,
          totalLbs: 88.5,
        },
        warnings: [],
      },
    });
    expect(data.compliance).toEqual({
      isCompliant: false,
      failedChecks: ["91.169: Alternate required but none filed"],
    });
    expect(data.sections).toContain("fuel");
    expect(data.formattedHtml).toContain("NOT COMPLIANT");
    expect(data.formattedHtml).toContain("91.169: Alternate required but none filed");
    expect(data.formattedHtml).toContain("Final reserve (30 min)");
    expect(data.formattedHtml).toContain("89 lbs");
    expect(data.formattedHtml).not.toContain("COMPLIANT (check_flight_compliance)");
  });

  it("falls back to generate_nav_log's fuel, and says when fuel is short", async () => {
    const navLog = {
      formattedHtml:
        '<html><body><div class="doc-header"><div>Nav Log Header</div></div><table><tr><td>LEG-ROW</td></tr></table></body></html>',
      totals: { distanceNm: 40, eteMin: 25 },
      fuel: {
        tripLbs: 50,
        contingencyLbs: null,
        alternateLbs: null,
        finalReserveLbs: 30,
        requiredLbs: 80,
        onboardLbs: 70,
        extraLbs: -10,
      },
    };
    const data = await brief({ navLog });
    expect(data.sections).toEqual(expect.arrayContaining(["nav_log", "fuel"]));
    expect(data.formattedHtml).toContain("LEG-ROW");
    expect(data.formattedHtml).not.toContain("Nav Log Header");
    expect(data.formattedHtml).toContain("Short by");
    expect(data.formattedHtml).toContain("no regulatory check");
  });

  it("sanitizes embedded documents and escapes caller text", async () => {
    const hostile = `<html><head><style>.x{background:url(https://evil.example/x)}</style><style>.ok{color:red}</style></head>
      <body><div class="ok">W&amp;B table</div>${SCRIPT}<iframe src="https://evil.example"></iframe></body></html>`;
    const data = await brief({
      weightBalance: { formattedHtml: hostile, isWithinLimits: true },
      weatherCharts: {
        formattedHtml: `<div>Chart</div><img src="https://169.254.169.254/" onerror="alert(1)">`,
      },
      metarTaf: [{ icao: "LLHZ", metar: { raw: `METAR ${SCRIPT}` } }],
      crewNotes: `Brief ${SCRIPT}`,
      flight: { ...FLIGHT, supplementary: { pilotInCommand: SCRIPT } },
    });
    const html = data.formattedHtml;
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<iframe/i);
    expect(html).not.toMatch(/onerror/i);
    expect(html).not.toMatch(/url\(\s*['"]?https?:/i);
    expect(html).toContain(".ok{color:red}");
    expect(html).toContain("W&amp;B table");
    expect(html).toContain("Brief &lt;script&gt;");
  });

  it("rejects an embedded document without formattedHtml", async () => {
    const result = await generateFlightBriefingTool.execute({
      flight: FLIGHT,
      navLog: { totals: { distanceNm: 1, eteMin: 1 } },
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("navLog.formattedHtml");
  });

  it("skips weather and NOTAMs for a ZZZZ aerodrome", async () => {
    const data = await brief({
      flight: { ...FLIGHT, departureIcao: "ZZZZ", otherInformation: "DEP/3210N03449E" },
    });
    expect(data.airports.map((airport) => airport.icao)).toEqual(["LLHA"]);
    expect(data.notes).toContain(
      "Aerodromes given as ZZZZ have no weather or NOTAMs in the briefing.",
    );
  });
});

describe("NOTAM categories (ICAO NOTAM Code)", () => {
  it.each([
    ["QMRLC", "RWY 12/30 CLSD", "critical"],
    ["QICAS", "ILS RWY 12 U/S", "critical"],
    ["QFALC", "AD CLSD", "critical"],
    ["QNVAS", "VOR BGN U/S", "critical"],
    ["QMRAK", "RWY 12/30 RESUMED NORMAL OPS", "operational"],
    ["QOBCE", "CRANE NEAR RWY 30", "operational"],
    ["QRDCA", "DANGER AREA ACTIVE", "operational"],
    ["QKKKK", "CHECKLIST", "informational"],
    ["MRLC", "RWY CLSD", "critical"],
    ["QMRXX", "RWY 12/30 CLSD DUE WIP", "critical"],
    ["QMRXX", "RWY 12/30 MARKINGS FADED", "operational"],
    ["QWELW", "AD CLSD", "operational"],
    ["QMPLC", "ACFT STANDS 1-5 CLSD", "operational"],
    ["QMXLC", "TWY B CLSD", "operational"],
    ["QFFAU", "RFF NOT AVBL", "critical"],
  ])("%s → %s", (qcode, text, expected) => {
    expect(notamCategory({ qcode, text })).toBe(expected);
  });

  it("reads the Q) line, then the text, when no Q-code is given", () => {
    expect(
      notamCategory({ text: "Q) LLLL/QMRLC/IV/NBO/A/000/999/3201N03453E005\nE) RWY 12/30 CLSD" }),
    ).toBe("critical");
    expect(notamCategory({ qcode: "QXXXX", text: "AD CLSD FOR VIP" })).toBe("critical");
    expect(notamCategory({ text: "TWY B CLSD" })).toBe("operational");
    expect(notamCategory({ text: "ILS RWY 12 U/S" })).toBe("critical");
    expect(notamCategory({ text: "SNOWTAM 0367 LLHA 12071730" })).toBe("operational");
    expect(notamCategory({ text: "OFFICE HOURS CHANGED" })).toBe("informational");
  });
});
