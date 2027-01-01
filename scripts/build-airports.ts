// Builds src/data/airports.ts from OurAirports' airports.csv (public domain, https://ourairports.com/data/).
//
//   npx tsx scripts/build-airports.ts                   downloads the file and rebuilds
//   npx tsx scripts/build-airports.ts --csv <file>      rebuilds from a copy already downloaded
//
// Listed: every row with an ICAO code (`icao_code`) whose type is not "closed", under that code,
// except the codes in EXCLUDED_CODES. The tools look airports up by ICAO code, so a row without one
// is left out.
//
// A code the previous build had is not dropped silently:
// - former: OurAirports still has an open airport under that identifier (`ident`) at the same place,
//   but has withdrawn or changed its ICAO code. Kept under the old code with today's data.
// - dropped: OurAirports marks it closed, or no longer has it. Left out, and reported: a closed
//   airport must not be offered as an open one.
//
// It also sets `builtAt` of `airports` in src/data/data-meta.ts to the date fetched.

import { readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Airport } from "../src/data/airports";
import { distanceNm } from "../src/utils/geodesy";

export const SOURCE_URL = "https://davidmegginson.github.io/ourairports-data/airports.csv";
const OUTPUT = resolve(__dirname, "../src/data/airports.ts");
const DATA_META = resolve(__dirname, "../src/data/data-meta.ts");

const COLUMNS = [
  "ident",
  "type",
  "name",
  "latitude_deg",
  "longitude_deg",
  "scheduled_service",
  "icao_code",
] as const;

/**
 * ICAO codes of OurAirports that are never listed. XXXX: OurAirports gives it to "North Pole Santa
 * Airport" at 90°N, a joke entry typed as a large airport with scheduled service. It is not an ICAO
 * location indicator, and find_nearby_airports would offer it as a real airport.
 */
export const EXCLUDED_CODES: ReadonlySet<string> = new Set(["XXXX"]);

/** The build stops when more of the previous build's codes than this are no longer listed. */
export const MAX_LOST_SHARE = 0.02;
/** An identifier's row this close to the previous record is the same airport. */
const SAME_AIRPORT_NM = 5;
/** A listed airport that moved more than this since the previous build is reported. */
const MOVED_NM = 1;

export type Row = Record<string, string>;

/** Cells of a CSV text (RFC 4180): quoted cells may hold commas, line breaks and "" for a quote. */
function cells(text: string): string[][] {
  const lines: string[][] = [];
  let line: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      line.push(cell);
      cell = "";
    } else if (char === "\n") {
      line.push(cell);
      lines.push(line);
      line = [];
      cell = "";
    } else if (char !== "\r") cell += char;
  }
  if (quoted) throw new Error("airports.csv ends inside a quoted cell: the file is cut short");
  if (cell !== "" || line.length > 0) lines.push([...line, cell]);
  return lines;
}

/** Rows of airports.csv keyed by its header. Throws on a missing column or a row of the wrong width. */
export function parseCsv(text: string): Row[] {
  const [header = [], ...lines] = cells(text.replace(/^\uFEFF/, ""));
  for (const column of COLUMNS)
    if (!header.includes(column)) throw new Error(`airports.csv has no "${column}" column`);
  return lines.map((line, index) => {
    if (line.length !== header.length)
      throw new Error(
        `airports.csv row ${String(index + 2)} has ${String(line.length)} cells, the header has ${String(header.length)}: the file is cut short or its layout changed`,
      );
    return Object.fromEntries(header.map((column, position) => [column, line[position] ?? ""]));
  });
}

export interface Build {
  /** Sorted by ICAO code. */
  airports: Airport[];
  /** Airports listed by OurAirports with an ICAO code. */
  listed: number;
  /** Codes the previous build did not have. */
  added: string[];
  /** Codes kept for an open airport whose ICAO code OurAirports withdrew (`listedAs` null) or changed. */
  former: { icao: string; listedAs: string | null }[];
  /** Codes of the previous build left out: closed or gone in OurAirports, or in EXCLUDED_CODES. */
  dropped: { icao: string; reason: "closed" | "not in OurAirports" | "excluded by the script" }[];
  /** Rows with an ICAO code that were not listed, with the reason. */
  skipped: string[];
  /** Listed airports more than MOVED_NM from their place in the previous build. */
  moved: { icao: string; nm: number }[];
  /** Per OurAirports type: rows in the file, rows with an ICAO code, rows listed. */
  kinds: Record<string, { rows: number; withIcaoCode: number; listed: number }>;
  /** Comment for the line of a former code. */
  remarks: Record<string, string>;
}

/** The airport of a row under `icao`, or the reason the row cannot be used. */
function toAirport(row: Row, icao: string): Airport | string {
  const lat = Number(row.latitude_deg);
  const lon = Number(row.longitude_deg);
  const hasPosition =
    row.latitude_deg !== "" &&
    row.longitude_deg !== "" &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180 &&
    (lat !== 0 || lon !== 0);
  if (!/^[A-Z0-9]{4}$/.test(icao)) return `${icao}: not a four-character code`;
  if (!hasPosition) return `${icao}: no usable position`;
  if (!row.name) return `${icao}: no name`;
  return {
    icao,
    name: row.name ?? "",
    lat,
    lon,
    type: row.type ?? "",
    scheduled_service: row.scheduled_service ?? "",
  };
}

const place = (airport: Airport) => ({ latitude: airport.lat, longitude: airport.lon });

/**
 * The dataset from OurAirports' rows and the previous build. Throws when two rows share an ICAO
 * code, or when so many of the previous codes are gone that the file must be wrong.
 */
export function buildAirports(
  rows: readonly Row[],
  previous: readonly Airport[],
  options: { maxLostShare?: number } = {},
): Build {
  const { maxLostShare = MAX_LOST_SHARE } = options;
  const byCode = new Map<string, Airport>();
  const byIdent = new Map<string, Row>();
  const skipped: string[] = [];
  const kinds: Build["kinds"] = {};
  for (const row of rows) {
    const kind = (kinds[row.type ?? ""] ??= { rows: 0, withIcaoCode: 0, listed: 0 });
    kind.rows += 1;
    byIdent.set(row.ident ?? "", row);
    const icao = row.icao_code ?? "";
    if (icao === "") continue;
    kind.withIcaoCode += 1;
    if (row.type === "closed") continue;
    const airport = EXCLUDED_CODES.has(icao)
      ? `${icao}: excluded by the script`
      : toAirport(row, icao);
    if (typeof airport === "string") skipped.push(airport);
    else if (byCode.has(icao)) throw new Error(`Two OurAirports rows have the ICAO code ${icao}`);
    else {
      byCode.set(icao, airport);
      kind.listed += 1;
    }
  }
  const listed = byCode.size;

  const known = new Set(previous.map((airport) => airport.icao));
  const added = [...byCode.keys()].filter((icao) => !known.has(icao)).sort();
  const lost = previous.filter((airport) => !byCode.has(airport.icao));
  if (lost.length > previous.length * maxLostShare)
    throw new Error(
      `${String(lost.length)} of the ${String(previous.length)} airports of the previous build are not listed (limit ${String(maxLostShare * 100)} %): the file is cut short or its layout changed`,
    );
  const moved = previous
    .flatMap((before) => {
      const now = byCode.get(before.icao);
      const nm = now ? distanceNm(place(before), place(now)) : 0;
      return nm > MOVED_NM ? [{ icao: before.icao, nm: Math.round(nm * 10) / 10 }] : [];
    })
    .sort((first, second) => second.nm - first.nm);

  const former: Build["former"] = [];
  const dropped: Build["dropped"] = [];
  const remarks: Build["remarks"] = {};
  for (const before of lost) {
    if (EXCLUDED_CODES.has(before.icao)) {
      dropped.push({ icao: before.icao, reason: "excluded by the script" });
      continue;
    }
    const row = byIdent.get(before.icao);
    const current = row && row.type !== "closed" ? toAirport(row, before.icao) : "no open row";
    if (
      typeof current !== "string" &&
      distanceNm(place(before), place(current)) <= SAME_AIRPORT_NM
    ) {
      const listedAs = row?.icao_code ? row.icao_code : null;
      former.push({ icao: before.icao, listedAs });
      byCode.set(before.icao, current);
      remarks[before.icao] = listedAs
        ? `former ICAO code: OurAirports lists this airport as ${listedAs}`
        : "former ICAO code: OurAirports lists this airport without one";
      continue;
    }
    dropped.push({
      icao: before.icao,
      reason: row?.type === "closed" ? "closed" : "not in OurAirports",
    });
  }
  const airports = [...byCode.values()].sort((first, second) =>
    first.icao < second.icao ? -1 : 1,
  );
  return { airports, listed, added, former, dropped, skipped, moved, kinds, remarks };
}

export interface Fetched {
  /** When the file was downloaded (ISO 8601). */
  fetchedAt: string;
  /** The server's Last-Modified header; null when unknown. */
  lastModified: string | null;
}

/** The text of src/data/airports.ts. */
export function render(build: Build, { fetchedAt, lastModified }: Fetched): string {
  const lines = build.airports.map((airport) => {
    const remark = build.remarks[airport.icao];
    const record = `{ icao: ${JSON.stringify(airport.icao)}, name: ${JSON.stringify(airport.name)}, lat: ${String(airport.lat)}, lon: ${String(airport.lon)}, type: ${JSON.stringify(airport.type)}, scheduled_service: ${JSON.stringify(airport.scheduled_service)} },`;
    return remark ? `  ${record} // ${remark}` : `  ${record}`;
  });
  return `// Generated by scripts/build-airports.ts; do not edit by hand.
// Source: OurAirports airports.csv (public domain), ${SOURCE_URL}
// Fetched: ${fetchedAt}${lastModified ? ` (the file's Last-Modified: ${lastModified})` : ""}
// Total airports: ${String(build.airports.length)}
//   ${String(build.listed)} listed by OurAirports with an ICAO code (closed airports left out);
//   ${String(build.former.length)} under a former ICAO code: still open in OurAirports, which has withdrawn or changed the code.

export interface Airport {
  icao: string;
  name: string;
  lat: number;
  lon: number;
  type: string;
  scheduled_service: string;
}

export const AIRPORTS_BUILT_AT = ${JSON.stringify(fetchedAt)};

export const COMPLETE_AIRPORT_DATABASE: Airport[] = [
${lines.join("\n")}
];
`;
}

/** The text of src/data/data-meta.ts with `builtAt` of its `airports` record set. */
export function withBuiltAt(dataMeta: string, builtAt: string): string {
  const record = /(\n {2}airports: \{[^}]*?builtAt: ")[^"]*(")/;
  if (!record.test(dataMeta))
    throw new Error(
      'src/data/data-meta.ts has no "airports" record with a builtAt: nothing was written',
    );
  return dataMeta.replace(
    record,
    (_match, start: string, end: string) => `${start}${builtAt}${end}`,
  );
}

/** What the build did, for the terminal and the pull request. */
export function report(build: Build, previousCount: number): string {
  const kinds = Object.entries(build.kinds)
    .sort(([first], [second]) => first.localeCompare(second))
    .map(
      ([type, count]) =>
        `  ${type.padEnd(16)}${String(count.rows).padStart(7)}${String(count.withIcaoCode).padStart(16)}${String(count.listed).padStart(8)}`,
    );
  const dropped = build.dropped.map((entry) => `${entry.icao} (${entry.reason})`);
  const list = (items: string[]) => (items.length > 0 ? items.join(", ") : "none");
  return [
    `  ${"type".padEnd(16)}${"rows".padStart(7)}${"with ICAO code".padStart(16)}${"listed".padStart(8)}`,
    ...kinds,
    `Previous build: ${String(previousCount)} airports. This build: ${String(build.airports.length)}.`,
    `Listed by OurAirports: ${String(build.listed)}. New codes: ${String(build.added.length)}.`,
    `Former codes kept (${String(build.former.length)}): ${list(build.former.map((entry) => `${entry.icao} (${entry.listedAs ? `now ${entry.listedAs}` : "code withdrawn"})`))}`,
    `Codes of the previous build dropped (${String(build.dropped.length)}): ${list(dropped)}`,
    `Rows with an ICAO code left out (${String(build.skipped.length)}): ${list(build.skipped)}`,
    `Moved more than ${String(MOVED_NM)} NM (${String(build.moved.length)}): ${list(build.moved.map((entry) => `${entry.icao} ${String(entry.nm)} NM`))}`,
  ].join("\n");
}

async function download(): Promise<{ text: string } & Fetched> {
  const response = await fetch(SOURCE_URL, { headers: { "User-Agent": "airport-data-build" } });
  if (!response.ok)
    throw new Error(`${SOURCE_URL} answered HTTP ${String(response.status)}: nothing was written`);
  return {
    text: await response.text(),
    fetchedAt: new Date().toISOString(),
    lastModified: response.headers.get("last-modified"),
  };
}

/** A copy downloaded earlier: its modification time stands for the date fetched. */
function localCopy(path: string): { text: string } & Fetched {
  return {
    text: readFileSync(path, "utf8"),
    fetchedAt: statSync(path).mtime.toISOString(),
    lastModified: null,
  };
}

async function main(): Promise<void> {
  const csvAt = process.argv.indexOf("--csv");
  const path = csvAt >= 0 ? process.argv[csvAt + 1] : undefined;
  if (csvAt >= 0 && !path) throw new Error("--csv needs the path of an airports.csv file");
  const source = path ? localCopy(path) : await download();
  const previous = (await import("../src/data/airports")).COMPLETE_AIRPORT_DATABASE;
  const build = buildAirports(parseCsv(source.text), previous);
  const dataMeta = withBuiltAt(readFileSync(DATA_META, "utf8"), source.fetchedAt);
  writeFileSync(OUTPUT, render(build, source));
  writeFileSync(DATA_META, dataMeta);
  console.log(report(build, previous.length));
  console.log(
    `Wrote ${OUTPUT} and set builtAt of "airports" in ${DATA_META} to ${source.fetchedAt}`,
  );
}

if (require.main === module)
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
