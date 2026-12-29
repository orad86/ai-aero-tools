// generate_flight_briefing: every section by default; given data is used as is, missing weather and
// NOTAMs are fetched, the nav log, fuel, W&B and charts are computed when the caller passed none, a
// section that cannot be computed says what it needs, and everything from the caller is escaped.

import { beforeEach, describe, expect, it, vi } from "vitest";

const { getMetarTafMock, getNotamsMock, getWindsAloftMock, fetchChartImageMock, awcAirportMock } =
  vi.hoisted(() => ({
    getMetarTafMock: vi.fn(),
    getNotamsMock: vi.fn(),
    getWindsAloftMock: vi.fn(),
    fetchChartImageMock: vi.fn(),
    awcAirportMock: vi.fn(),
  }));
vi.mock("../../../src/tools/airspace/get-airport/awc-airport", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchAwcAirport: awcAirportMock,
}));
vi.mock("../../../src/tools/weather/get-metar-taf/logic", () => ({ getMetarTaf: getMetarTafMock }));
vi.mock("../../../src/tools/airspace/get-notams/logic", () => ({ getNotams: getNotamsMock }));
vi.mock("../../../src/tools/weather/get-winds-aloft/logic", () => ({
  getWindsAloft: getWindsAloftMock,
}));
vi.mock("../../../src/utils/weather/chart-image", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchChartImage: fetchChartImageMock,
}));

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
    source: "SkyLink",
    count: 1,
    notams: [notam("A0001/26", "QMRLC", `A0001/26 NOTAMN A) ${icao} E) RWY 16/34 CLSD`)],
    isPossiblyIncomplete: false,
    notes: [],
  }));
  getWindsAloftMock
    .mockReset()
    .mockImplementation(
      async ({ points }: { points: { latitude: number; longitude: number }[] }) => ({
        points: points.map((point) => ({
          ...point,
          windDirectionDeg: 270,
          windSpeedKt: 20,
          temperatureC: 10,
        })),
      }),
    );
  awcAirportMock.mockReset().mockResolvedValue({ elevationFt: 100 });
  fetchChartImageMock.mockReset().mockResolvedValue({
    isEmbedded: true,
    src: "data:image/png;base64,iVBORw0KGgo=",
    lastModifiedUtc: null,
  });
});

const LOADING = {
  aircraftModel: "C172S",
  emptyWeightLbs: 1680,
  emptyArmIn: 39.6,
  stationLoads: [{ station: "frontSeats", weightLbs: 340 }],
  fuelGal: 40,
};

describe("generate_flight_briefing", () => {
  it("is complete by default: every section, fetched weather and NOTAMs, its own nav log and charts", async () => {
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
    expect(data.sections).toEqual([
      "flight_summary",
      "route_summary",
      "nav_log",
      "weight_balance",
      "fuel",
      "weather",
      "weather_charts",
      "notams",
      "crew_notes",
      "flight_plan_form",
    ]);
    expect(data.navLog?.source).toBe("computed");
    expect(data.navLog?.totals?.distanceNm).toBeGreaterThan(15);
    // fuel from the C172's typical cruise fuel flow; W&B needs the loading
    expect(data.incompleteSections.map((item) => item.section)).toEqual(["weight_balance"]);
    expect(data.fuel?.tripLbs).toBeGreaterThan(0);
    expect(data.missingData).toEqual(
      expect.arrayContaining([
        {
          section: "weight_balance",
          ask: expect.stringContaining("the loading of the C172"),
          isRequired: true,
        },
        { section: "fuel", ask: expect.stringContaining("typical 54 pph"), isRequired: false },
        {
          section: "nav_log",
          ask: expect.stringContaining("climb and descent performance"),
          isRequired: false,
        },
      ]),
    );
    expect(data.notes).toEqual(
      expect.arrayContaining([
        expect.stringContaining("weight_balance not computed: needs the loading of the C172"),
        expect.stringContaining("Cruise fuel flow 54 pph is the typical value for the C172"),
      ]),
    );
    expect(data.formattedHtml).toContain("Not computed:</strong> needs the loading of the C172");
    expect(data.formattedHtml).toContain("Not given: the C172&#39;s cruise power setting");
    expect(data.formattedHtml).toContain("SIGWX FL100-450 Middle East");
    expect(data.formattedHtml).toContain("data:image/png;base64,");
    expect(data.icaoMessage).toContain("(FPL-4XCGB-VG");
    expect(data.formattedHtml).toContain("RWY 16/34 CLSD");
    expect(data.formattedHtml).toContain('<div class="crew-notes empty">');
  });

  it("computes fuel along its nav log and W&B from the loading, with the nav log's trip fuel", async () => {
    const data = await brief({
      fuelPlan: { finalReserveMin: 30 },
      performance: { cruise: { fuelFlowPph: 51 } },
      loading: LOADING,
    });
    expect(data.incompleteSections).toEqual([]);
    expect(data.fuel?.tripLbs).toBeGreaterThan(0);
    expect(data.fuel?.finalReserveLbs).toBe(25.5);
    expect(data.fuel?.onboardLbs).toBe(240);
    expect(data.weightBalance).toEqual({
      isWithinLimits: true,
      takeoffWeightLbs: 2260,
      source: "computed",
    });
    expect(data.notes).toEqual(
      expect.arrayContaining([
        "Fuel on board taken from loading.fuelGal.",
        "Landing weight uses the nav log's trip fuel.",
      ]),
    );
    expect(data.formattedHtml).toContain("Final reserve");
    expect(data.formattedHtml).toContain("5 % contingency");
    // only the climb and descent defaults are left to ask for
    expect(data.missingData.map((item) => item.section)).toEqual(["nav_log"]);
  });

  it("flies each leg in the winds forecast nearest it", async () => {
    await brief({ performance: { cruise: { fuelFlowPph: 51 } } });
    expect(getWindsAloftMock).toHaveBeenCalledWith(
      expect.objectContaining({ flightLevel: 35, timeUtc: "2026-12-10T08:00:00Z" }),
    );
  });

  it("plans in still air and keeps the charts as links when the fetches fail", async () => {
    getWindsAloftMock.mockRejectedValue(new Error("open-meteo down"));
    fetchChartImageMock.mockResolvedValue({ isEmbedded: false, reason: "HTTP 503" });
    const data = await brief({});
    expect(data.navLog?.source).toBe("computed");
    expect(data.notes).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Winds aloft not available (open-meteo down)"),
        expect.stringContaining("not embedded: HTTP 503"),
      ]),
    );
    expect(data.formattedHtml).toContain("Winds aloft not available (open-meteo down)");
  });

  it("says what a section needs when it cannot be computed", async () => {
    const data = await brief({ flight: { ...FLIGHT, cruiseLevel: "VFR" } });
    expect(data.incompleteSections).toEqual(
      expect.arrayContaining([
        { section: "nav_log", needs: expect.stringContaining("cruiseLevel") },
        { section: "fuel", needs: expect.stringContaining("a navigation log") },
      ]),
    );
    expect(data.missingData).toContainEqual({
      section: "nav_log",
      ask: expect.stringContaining("cruiseLevel"),
      isRequired: true,
    });
    expect(data.sections).toContain("nav_log");
  });

  it("plans a jet from its type alone: typical fuel flow, typical W&B profile, asks for the rest", async () => {
    const flight = {
      ...FLIGHT,
      aircraftId: "4XABC",
      aircraftType: "C650",
      flightRules: "I",
      departureIcao: "LLBG",
      destinationIcao: "LCLK",
      alternateIcao: undefined,
      routeString: "DCT",
      cruiseTasKt: 450,
      cruiseLevel: "F350",
    };
    const data = await brief({
      flight,
      loading: {
        stationLoads: [
          { station: "pilot", weightLbs: 190 },
          { station: "copilot", weightLbs: 190 },
        ],
        fuelGal: 900,
      },
    });
    expect(data.fuel?.tripLbs).toBeGreaterThan(0);
    expect(data.weightBalance?.source).toBe("computed");
    expect(data.formattedHtml).toContain("typical values");
    const asks = data.missingData.map((item) => [item.section, item.isRequired, item.ask]);
    expect(asks).toEqual(
      expect.arrayContaining([
        ["fuel", false, expect.stringContaining("C650's cruise power setting")],
        ["fuel", false, expect.stringContaining("destination alternate")],
        ["weight_balance", false, expect.stringContaining("basic empty weight and arm")],
      ]),
    );
  });

  it("flies the alternate at the level given, else at about 100 ft per nm of its leg, and asks", async () => {
    const flight = {
      ...FLIGHT,
      aircraftType: "C650",
      flightRules: "I",
      departureIcao: "LLBG",
      destinationIcao: "LROP",
      alternateIcao: "LRCL",
      routeString: "DCT",
      cruiseTasKt: 450,
      cruiseLevel: "F360",
    };
    const byDefault = await brief({ flight, excludeSections: ["weight_balance"] });
    expect(byDefault.fuel?.alternateLbs).toBeGreaterThan(0);
    expect(byDefault.notes).toContainEqual(
      expect.stringMatching(/^Alternate cruise altitude 16000 ft is a default/),
    );
    expect(byDefault.missingData).toContainEqual({
      section: "fuel",
      ask: expect.stringContaining("fuelPlan.alternateCruiseLevel"),
      isRequired: false,
    });
    const given = await brief({
      flight,
      fuelPlan: { alternateCruiseLevel: "F120" },
      excludeSections: ["weight_balance"],
    });
    expect(given.notes.join(" ")).not.toMatch(/Alternate cruise altitude/);
    expect(given.missingData.map((item) => item.ask).join(" ")).not.toMatch(/alternateCruiseLevel/);
  });

  it("plans with every performance override given, and asks for none of them", async () => {
    const data = await brief({
      performance: {
        cruise: { powerSetting: "75 % / 2500 rpm", tasKt: 120, fuelFlowPph: 60 },
        climb: { tasKt: 80, rateFpm: 800, fuelFlowPph: 70 },
        descent: { tasKt: 115, angleDeg: 4, fuelFlowPph: 40 },
        departureElevationFt: 120,
        destinationElevationFt: 30,
      },
    });
    expect(awcAirportMock).not.toHaveBeenCalled();
    expect(data.formattedHtml).toContain("75 % / 2500 rpm, 120 kt TAS, 60 pph");
    expect(data.notes).toContainEqual(
      expect.stringContaining(
        "Planned at 120 kt TAS (performance.cruise); the flight plan files 110 kt",
      ),
    );
    expect(data.notes.join(" ")).not.toMatch(/Defaults used|typical value/);
    const asks = data.missingData.map((item) => item.ask).join(" ");
    expect(asks).not.toMatch(/climb and descent|power setting|elevation/);
  });

  it("names only the climb and descent defaults it used", async () => {
    const data = await brief({ performance: { climb: { rateFpm: 2500 } } });
    const defaults = data.notes.find((note) => note.startsWith("Defaults used"));
    expect(defaults).toContain("climb TAS 83 kt");
    expect(defaults).toContain("3° descent path");
    expect(defaults).not.toContain("1500 fpm");
    expect(data.missingData).toContainEqual({
      section: "nav_log",
      ask: expect.stringContaining("performance.climb and performance.descent"),
      isRequired: false,
    });
  });

  it("refuses a descent given both a rate and an angle", async () => {
    const result = await generateFlightBriefingTool.execute({
      flight: FLIGHT,
      performance: { descent: { rateFpm: 500, angleDeg: 3 } },
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("rateFpm or angleDeg");
  });

  it("takes a jet's typical fuel flow from the EUROCONTROL table, labelled unverified", async () => {
    const flight = { ...FLIGHT, aircraftType: "B744", cruiseTasKt: 480, cruiseLevel: "F350" };
    const data = await brief({ flight });
    const note = data.notes.find((item) => item.startsWith("Cruise fuel flow"));
    expect(note).toContain("21130 pph is the typical value for the B744");
    expect(note).toContain("EUROCONTROL");
  });

  describe("step climbs", () => {
    const longHaul = {
      ...FLIGHT,
      aircraftType: "B744",
      flightRules: "I",
      departureIcao: "LLBG",
      destinationIcao: "LGAV",
      cruiseTasKt: 480,
      cruiseLevel: "F350",
      routeString: "3300N03300E 3500N03000E/N0480F370",
    };
    const elevations = { departureElevationFt: 135, destinationElevationFt: 308 };

    it("notes a level change in the route string when no cruise segments are given", async () => {
      const data = await brief({ flight: longHaul, performance: elevations });
      expect(data.notes.join(" ")).toContain("changes level (3500N03000E F370)");
      expect(data.missingData).toContainEqual(
        expect.objectContaining({ ask: expect.stringContaining("performance.cruiseSegments") }),
      );
    });

    it("plans the step climbs it is given", async () => {
      const data = await brief({
        flight: longHaul,
        performance: {
          ...elevations,
          cruiseSegments: [{ fromWaypoint: "3500N03000E", altitudeFt: 37000, fuelFlowPph: 19000 }],
        },
      });
      expect(data.navLog?.source).toBe("computed");
      expect(data.formattedHtml).toContain("35,000 ft");
      expect(data.formattedHtml).toContain("37,000 ft");
      expect(data.notes.join(" ")).not.toContain("changes level");
      expect(data.formattedHtml).toContain("taken as instant");
    });
  });

  it("asks for the fuel flow and a profile when the type has none built in", async () => {
    const flight = { ...FLIGHT, aircraftType: "CONC", cruiseTasKt: 1150, cruiseLevel: "F350" };
    const data = await brief({ flight });
    expect(data.navLog?.source).toBe("computed");
    expect(data.fuel?.tripLbs ?? null).toBeNull();
    expect(data.incompleteSections).toEqual(
      expect.arrayContaining([
        {
          section: "weight_balance",
          needs: expect.stringContaining("CONC's weight-and-balance profile"),
        },
        { section: "fuel", needs: expect.stringContaining("cruise fuel flow") },
      ]),
    );
    expect(data.missingData.filter((item) => item.isRequired).map((item) => item.section)).toEqual([
      "fuel",
      "weight_balance",
    ]);
  });

  it("embeds the high-level charts of the WAFS area holding a long-haul flight's airports", async () => {
    const data = await brief({
      flight: { ...FLIGHT, departureIcao: "EGLL", destinationIcao: "KJFK", cruiseLevel: "F350" },
      excludeSections: ["nav_log", "fuel", "weight_balance"],
    });
    expect(data.formattedHtml).toContain("SIGWX high level (FL250 and up) area H");
    expect(data.formattedHtml).toContain("WAFS area H");
  });

  it("fetches a long leg's winds about every 150 NM, at most 20 points per call", async () => {
    await brief({
      flight: { ...FLIGHT, departureIcao: "EGLL", destinationIcao: "KJFK", cruiseLevel: "F350" },
      performance: { cruise: { fuelFlowPph: 20000 } },
      excludeSections: ["weather_charts", "fuel", "weight_balance"],
    });
    const calls = getWindsAloftMock.mock.calls as [{ points: unknown[]; flightLevel: number }][];
    const atCruise = calls.filter(([input]) => input.flightLevel === 350);
    expect(atCruise.length).toBeGreaterThan(1);
    for (const [input] of calls) expect(input.points.length).toBeLessThanOrEqual(20);
    const positions = atCruise.reduce((sum, [input]) => sum + input.points.length, 0);
    expect(positions).toBeGreaterThan(20);
  });

  it("briefs the en-route alternates of Field 18 RALT/", async () => {
    const data = await brief({
      flight: { ...FLIGHT, otherInformation: "RALT/EINN BIKF SHANNON CYQX RMK/TEST" },
      excludeSections: ["nav_log", "fuel", "weight_balance", "weather_charts"],
    });
    const enRoute = data.airports.filter((airport) => airport.role === "enroute_alternate");
    expect(enRoute.map((airport) => airport.icao)).toEqual(["EINN", "BIKF", "CYQX"]);
    expect(getMetarTafMock).toHaveBeenCalledWith(expect.objectContaining({ icao: "BIKF" }));
    expect(getNotamsMock).toHaveBeenCalledWith(expect.objectContaining({ icao: "CYQX" }));
    expect(data.formattedHtml).toContain("En-route alternate");
  });

  it("adds the oceanic and diversions section only when its inputs are given", async () => {
    const without = await brief({ excludeSections: ["nav_log", "fuel", "weight_balance"] });
    expect(without.sections).not.toContain("oceanic");
    const data = await brief({
      excludeSections: ["nav_log", "fuel", "weight_balance", "weather_charts"],
      oceanicTrack: {
        id: "A",
        direction: "west",
        waypoints: ["PIKIL", "56/20", "56/30", "55/40", "53/50", "HECKK"],
        westFlightLevels: [350, 360, 370],
        validFromUtc: "2026-12-13T11:30:00Z",
        validToUtc: "2026-12-13T19:00:00Z",
        issuedBy: "EGGX",
        remarks: ["<b>PBCS</b> tracks: A B"],
      },
      pet: {
        etps: [
          {
            from: "EINN",
            to: "BIKF",
            criticalScenario: "depressurised",
            scenarios: [
              {
                name: "all engines",
                nearestIdentifier: "55N030W",
                distanceFromDepartureNm: 1009.5,
                timeMin: 78,
                fuelLbs: 27386,
              },
              {
                name: "depressurised",
                nearestIdentifier: "55N030W",
                distanceFromDepartureNm: 981.7,
                timeMin: 111,
                fuelLbs: 47928,
              },
            ],
          },
        ],
      },
      countriesCrossed: [{ code: "IE", name: "Ireland", entryDistanceNm: 290 }],
    });
    expect(data.sections).toContain("oceanic");
    const html = data.formattedHtml;
    expect(html).toContain("Oceanic track NAT A (westbound)");
    expect(html).toContain("PIKIL 56/20 56/30 55/40 53/50 HECKK");
    expect(html).toContain("Reminders, not procedures");
    expect(html).toContain("&lt;b&gt;PBCS&lt;/b&gt;");
    expect(html).toContain('<tr class="bold"><td>EINN / BIKF</td><td>depressurised</td>');
    expect(html).toContain("47928 lbs");
    expect(html).toContain("Ireland");
  });

  it("leaves out only the sections asked for", async () => {
    const data = await brief({
      excludeSections: ["weather_charts", "nav_log", "fuel", "weight_balance"],
    });
    expect(data.sections).not.toContain("weather_charts");
    expect(fetchChartImageMock).not.toHaveBeenCalled();
    expect(getWindsAloftMock).not.toHaveBeenCalled();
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
      source: "SkyLink",
      count: 0,
      notams: [],
      isPossiblyIncomplete: true,
      notes: [],
    }));
    const data = await brief({ excludeSections: ["weather"] });
    expect(data.formattedHtml).toContain("No NOTAMs found (SkyLink); the list may be incomplete.");
    expect(data.formattedHtml).toContain("The NOTAM list may be incomplete");
    expect(data.formattedHtml).not.toContain("No NOTAMs in force");
  });

  it("does not say that nothing is upcoming when Notamify was asked for two days only", async () => {
    const data = await brief({
      notams: [
        { icao: "LLHZ", source: "Notamify", notams: [] },
        { icao: "LLHA", source: "SkyLink", notams: [] },
      ],
    });
    expect(data.formattedHtml).toContain("No NOTAMs for today and tomorrow (given (Notamify))");
    expect(data.formattedHtml).toContain("cover today and tomorrow only");
    expect(data.formattedHtml).toContain("No NOTAMs in force or upcoming (given (SkyLink))");
  });

  it("marks a NOTAM that has not started with its start time", async () => {
    const closure = notam("A0740/26", "QFALC", "A0740/26 NOTAMN E) AD CLSD DUE WIP.");
    const data = await brief({
      notams: [
        {
          icao: "LLHZ",
          notams: [
            { ...closure, startUtc: "2999-01-15T16:00:00Z" },
            { ...notam("A0001/26", "QMRLC", "RWY CLSD"), startUtc: "2020-01-01T00:00:00Z" },
          ],
        },
        { icao: "LLHA", notams: [] },
      ],
    });
    expect(data.formattedHtml.match(/UPCOMING, from/g)).toHaveLength(1);
    expect(data.formattedHtml).toContain("UPCOMING, from 2999-01-15 16:00Z");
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
    expect(data.navLog?.source).toBe("given");
    expect(getWindsAloftMock).not.toHaveBeenCalled();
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
