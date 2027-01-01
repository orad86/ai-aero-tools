import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  buildAirports,
  EXCLUDED_CODES,
  parseCsv,
  render,
  report,
  withBuiltAt,
  type Row,
} from "../../scripts/build-airports";
import {
  AIRPORTS_BUILT_AT,
  COMPLETE_AIRPORT_DATABASE,
  type Airport,
} from "../../src/data/airports";
import { DATASETS } from "../../src/data/data-meta";
import { loadAirports } from "../../src/data/loaders";
import {
  findBundledAirport,
  requireBundledAirport,
} from "../../src/tools/airspace/shared/airport-lookup";
import { distanceNm } from "../../src/utils/geodesy";

// The header and 13 rows of OurAirports' airports.csv as downloaded on 2027-01-01, copied with grep.
const SAMPLE = readFileSync(join(__dirname, "../fixtures/ourairports-airports-sample.csv"), "utf8");
const rows = parseCsv(SAMPLE);

function row(ident: string): Row {
  const found = rows.find((candidate) => candidate.ident === ident);
  if (!found) throw new Error(`No ${ident} in the sample`);
  return found;
}

/** The airport a build before this one would have held for a sample row, under the row's identifier. */
function before(ident: string, change: Partial<Airport> = {}): Airport {
  const source = row(ident);
  return {
    icao: ident,
    name: source.name ?? "",
    lat: Number(source.latitude_deg),
    lon: Number(source.longitude_deg),
    type: "small_airport",
    scheduled_service: "no",
    ...change,
  };
}

const codes = (airports: readonly Airport[]) => airports.map((airport) => airport.icao);
const SMALL_SAMPLE = { maxLostShare: 1 };

describe("parseCsv (OurAirports airports.csv)", () => {
  it("reads quoted cells with a comma or a doubled quote", () => {
    expect(rows).toHaveLength(13);
    expect(row("03OI").name).toBe("Cleveland Clinic, Marymount Hospital Heliport");
    expect(row("LGKF").name).toBe('Kefalonia International Airport "Anna Pollatou"');
  });

  it("refuses a file without a column it needs", () => {
    expect(() => parseCsv(SAMPLE.replace('"icao_code"', '"icao"'))).toThrow(
      /no "icao_code" column/,
    );
  });

  it("refuses a file that is cut short", () => {
    const lastRow = SAMPLE.trimEnd().lastIndexOf("\n");
    expect(() => parseCsv(SAMPLE.slice(0, lastRow + 60))).toThrow(/cut short/);
  });
});

describe("buildAirports", () => {
  it("lists the open airports that have an ICAO code, under that code", () => {
    const build = buildAirports(rows, []);
    expect(codes(build.airports)).toEqual(["CYHC", "FAAR", "FACC", "KDJT", "LGKF", "LLBG", "LLHZ"]);
    expect(build.listed).toBe(7);
    expect(build.airports.find((airport) => airport.icao === "LLBG")).toEqual({
      icao: "LLBG",
      name: row("LLBG").name,
      lat: Number(row("LLBG").latitude_deg),
      lon: Number(row("LLBG").longitude_deg),
      type: "large_airport",
      scheduled_service: "yes",
    });
  });

  it("keeps an airport that has an ICAO code and no IATA code", () => {
    expect(row("LLHZ").icao_code).toBe("LLHZ");
    expect(row("LLHZ").iata_code).toBe("");
    expect(codes(buildAirports(rows, []).airports)).toContain("LLHZ");
  });

  it("goes by the ICAO code, not the OurAirports identifier", () => {
    // The row with the identifier FACC has the ICAO code FAAR; another row has the ICAO code FACC.
    expect(row("FACC").icao_code).toBe("FAAR");
    const build = buildAirports(rows, []);
    expect(build.airports.find((airport) => airport.icao === "FACC")?.name).toBe(row("FAGO").name);
    expect(build.airports.find((airport) => airport.icao === "FAAR")?.name).toBe(row("FACC").name);
  });

  it("leaves out closed airports and rows without an ICAO code, and counts each kind", () => {
    const build = buildAirports(rows, []);
    for (const ident of ["CYJT", "00A", "03OI", "12JY", "UESK"])
      expect(codes(build.airports)).not.toContain(ident);
    expect(build.kinds.closed).toEqual({ rows: 1, withIcaoCode: 0, listed: 0 });
    expect(build.kinds.heliport).toEqual({ rows: 2, withIcaoCode: 0, listed: 0 });
    expect(build.kinds.large_airport).toEqual({ rows: 4, withIcaoCode: 4, listed: 3 });
  });

  it("leaves out a closed airport even when its row still has an ICAO code", () => {
    const closed = rows.map((each) => (each.ident === "LLHZ" ? { ...each, type: "closed" } : each));
    const build = buildAirports(closed, []);
    expect(codes(build.airports)).not.toContain("LLHZ");
    expect(build.kinds.closed).toEqual({ rows: 2, withIcaoCode: 1, listed: 0 });
  });

  it("never lists a code the script excludes (XXXX, OurAirports' North Pole entry)", () => {
    expect(row("GL-0021").icao_code).toBe("XXXX");
    expect(row("GL-0021").type).toBe("large_airport");
    expect(EXCLUDED_CODES.has("XXXX")).toBe(true);
    const build = buildAirports(rows, []);
    expect(codes(build.airports)).not.toContain("XXXX");
    expect(build.skipped).toEqual(["XXXX: excluded by the script"]);
  });

  describe("with a previous build", () => {
    const gone: Airport = { ...before("LLBG"), icao: "QQQQ", name: "No longer in OurAirports" };
    const northPole: Airport = { ...before("GL-0021"), icao: "XXXX" };
    const previous = [
      before("KPBI"),
      before("UESK"),
      before("CYJT"),
      before("LLBG"),
      gone,
      northPole,
    ];

    it("keeps every code the previous build had, except the closed, removed and excluded ones", () => {
      const build = buildAirports(rows, previous, SMALL_SAMPLE);
      const droppedCodes = ["CYJT", "QQQQ", "XXXX"];
      for (const airport of previous) {
        if (droppedCodes.includes(airport.icao))
          expect(codes(build.airports)).not.toContain(airport.icao);
        else expect(codes(build.airports)).toContain(airport.icao);
      }
      expect(build.dropped.map((entry) => entry.icao)).toEqual(droppedCodes);
      expect(build.added).toEqual(["CYHC", "FAAR", "FACC", "KDJT", "LGKF", "LLHZ"]);
    });

    it("keeps a former code of an open airport, with today's data", () => {
      const build = buildAirports(rows, previous, SMALL_SAMPLE);
      expect(build.former).toEqual([
        { icao: "KPBI", listedAs: "KDJT" },
        { icao: "UESK", listedAs: null },
      ]);
      expect(build.airports.find((airport) => airport.icao === "UESK")).toMatchObject({
        type: "medium_airport",
        scheduled_service: "yes",
      });
      expect(build.remarks.KPBI).toMatch(/lists this airport as KDJT/);
    });

    it("drops a closed, removed or excluded airport, and says why", () => {
      const build = buildAirports(rows, previous, SMALL_SAMPLE);
      expect(build.dropped).toEqual([
        { icao: "CYJT", reason: "closed" },
        { icao: "QQQQ", reason: "not in OurAirports" },
        { icao: "XXXX", reason: "excluded by the script" },
      ]);
      expect(build.remarks.CYJT).toBeUndefined();
      expect(report(build, previous.length)).toMatch(/dropped \(3\): CYJT \(closed\)/);
    });

    it("does not take an identifier at another place for the same airport", () => {
      const elsewhere = before("UESK", { lat: Number(row("LLBG").latitude_deg) });
      const build = buildAirports(rows, [elsewhere], SMALL_SAMPLE);
      expect(build.former).toEqual([]);
      expect(build.dropped).toEqual([{ icao: "UESK", reason: "not in OurAirports" }]);
      expect(codes(build.airports)).not.toContain("UESK");
    });

    it("reports an airport that moved", () => {
      const moved = before("LLBG", { lat: Number(row("LLBG").latitude_deg) + 1 });
      expect(buildAirports(rows, [moved]).moved).toEqual([{ icao: "LLBG", nm: 60 }]);
      expect(buildAirports(rows, [before("LLBG")]).moved).toEqual([]);
    });

    it("refuses a file that lost more than 2 % of the previous build's codes", () => {
      expect(() => buildAirports(rows, previous)).toThrow(/5 of the 6 airports .* cut short/);
    });
  });

  it("refuses two rows with the same ICAO code", () => {
    expect(() => buildAirports([...rows, row("LLBG")], [])).toThrow(/ICAO code LLBG/);
  });

  it("leaves out a row without a position and reports it", () => {
    const noPosition = rows.map((each) =>
      each.ident === "LLHZ" ? { ...each, latitude_deg: "" } : each,
    );
    const build = buildAirports(noPosition, []);
    expect(codes(build.airports)).not.toContain("LLHZ");
    expect(build.skipped).toEqual(["XXXX: excluded by the script", "LLHZ: no usable position"]);
  });
});

describe("render", () => {
  it("writes every airport on its own line, and the array reads back unchanged", () => {
    const build = buildAirports(rows, [before("KPBI"), before("CYJT")], SMALL_SAMPLE);
    const text = render(build, { fetchedAt: "2027-01-01T00:00:00.000Z", lastModified: null });
    expect(text).toContain("// Total airports: 8\n");
    expect(text).toContain('export const AIRPORTS_BUILT_AT = "2027-01-01T00:00:00.000Z";');
    expect(text).toMatch(
      /icao: "KPBI".*\/\/ former ICAO code: OurAirports lists this airport as KDJT/,
    );
    expect(text).not.toContain("CYJT");
    const literal = /COMPLETE_AIRPORT_DATABASE: Airport\[\] = (\[[\s\S]*\]);/.exec(text)?.[1];
    expect(new Function(`return ${literal ?? ""}`)()).toEqual(build.airports);
  });
});

describe("withBuiltAt", () => {
  const dataMeta = readFileSync(join(__dirname, "../../src/data/data-meta.ts"), "utf8");

  it("sets the build date of the airports record in data-meta.ts, and nothing else", () => {
    const changed = withBuiltAt(dataMeta, "2031-02-03T04:05:06.000Z");
    expect(changed).toMatch(/airports: \{[^}]*builtAt: "2031-02-03T04:05:06.000Z"/);
    expect(changed.split("2031-02-03T04:05:06.000Z")).toHaveLength(2);
    expect(withBuiltAt(changed, DATASETS.airports.builtAt)).toBe(dataMeta);
  });

  it("refuses a data-meta.ts without an airports record", () => {
    expect(() => withBuiltAt(dataMeta.replace("  airports: {", "  airfields: {"), "x")).toThrow(
      /no "airports" record/,
    );
  });
});

describe("the bundled airports", () => {
  it("finds a well-known airport where OurAirports has it", async () => {
    const airport = await findBundledAirport("LLBG");
    const source = {
      latitude: Number(row("LLBG").latitude_deg),
      longitude: Number(row("LLBG").longitude_deg),
    };
    expect(airport?.icao).toBe("LLBG");
    expect(airport && distanceNm(airport, source)).toBeLessThan(1);
  });

  it("has no entry for an unknown code, and says what to do", async () => {
    expect(await findBundledAirport("ZZZZ")).toBeUndefined();
    await expect(requireBundledAirport("ZZZZ", "search by position")).rejects.toThrow(
      /ZZZZ is not in the bundled airport database.*search by position/,
    );
  });

  it("does not list a closed airport (CYJT) or OurAirports' North Pole entry (XXXX)", async () => {
    expect(row("CYJT").type).toBe("closed");
    expect(await findBundledAirport("CYJT")).toBeUndefined();
    expect(await findBundledAirport("XXXX")).toBeUndefined();
  });

  it("finds an airport that has an ICAO code and no IATA code", async () => {
    expect(row("LLHZ").iata_code).toBe("");
    expect((await findBundledAirport("LLHZ"))?.type).toBe(row("LLHZ").type);
  });

  it("loads lazily, through the loader", async () => {
    expect(await loadAirports()).toBe(COMPLETE_AIRPORT_DATABASE);
  });

  it("has one entry per four-character code, in code order, each with a name, a type and a position", () => {
    const list = codes(COMPLETE_AIRPORT_DATABASE);
    expect(new Set(list).size).toBe(list.length);
    expect([...list].sort()).toEqual(list);
    for (const airport of COMPLETE_AIRPORT_DATABASE) {
      expect(airport.icao).toMatch(/^[A-Z0-9]{4}$/);
      expect(airport.name).not.toBe("");
      expect(airport.type).not.toBe("");
      expect(Math.abs(airport.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(airport.lon)).toBeLessThanOrEqual(180);
      expect(airport.lat !== 0 || airport.lon !== 0).toBe(true);
    }
  });

  it("is as long as its header says, and data-meta.ts has its build date", () => {
    const header = readFileSync(join(__dirname, "../../src/data/airports.ts"), "utf8").slice(
      0,
      600,
    );
    const total = Number(/Total airports: (\d+)/.exec(header)?.[1]);
    expect(COMPLETE_AIRPORT_DATABASE).toHaveLength(total);
    expect(DATASETS.airports.builtAt).toBe(AIRPORTS_BUILT_AT);
  });
});
