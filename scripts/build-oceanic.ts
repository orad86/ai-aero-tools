// Builds src/data/oceanic.json: the oceanic points and route segments the bundled airway snapshot
// lacks (its build dropped every edge longer than 200 nm, which removed most oceanic routes, and it
// has none of the eastern North Atlantic entry points).
//
// Sources (see DATA-SOURCES.md):
//   - FAA NASR 28-day subscription, CSV (public domain): the Pacific (PA) and Atlantic (AT) ATS
//     routes in AWY_BASE.csv, positions from FIX_BASE.csv and NAV_BASE.csv.
//     https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/
//   - UK AIP ENR 4.4 and Irish AIP ENR 4.4 (eAIP HTML): the North Atlantic oceanic entry, exit and
//     landfall points of the Shanwick, Shannon and Scottish boundaries.
//
// Usage:
//   npx tsx scripts/build-oceanic.ts --nasr <dir with FIX_BASE.csv, NAV_BASE.csv, AWY_BASE.csv> \
//     --uk <EG-ENR-4.4-en-GB.html> --ie <EI-ENR-4.4-en-IE.html> --cycle 2026-11-26
// Only points and segments missing from the bundled data are written; re-run it on a new cycle.

import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { AIRWAY_GRAPH } from "../src/data/airway-graph";
import { WAYPOINT_DATABASE } from "../src/data/waypoints";
import { distanceNm } from "../src/utils/geodesy";

const OUTPUT = resolve(__dirname, "../src/data/oceanic.json");
/** NASR airway designations kept: Pacific and Atlantic ATS routes. */
const OCEANIC_DESIGNATIONS = new Set(["PA", "AT"]);
/** An AIP point is a North Atlantic boundary point when its remarks say so, or it lies this far west. */
const NAT_REMARK = /Oceanic (Entry|Exit|Landfall)|Entry & Exit|Shanwick|Reykjavik/i;
const NAT_WEST_OF_DEG = -14;
const NAT_NORTH_OF_DEG = 43;
/** Two positions of one name closer than this are the same point. */
const SAME_POINT_NM = 5;

type Position = [number, number];

function argument(name: string): string {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  if (!value) throw new Error(`Missing --${name}. See the usage at the top of this script.`);
  return value;
}

/** Rows of a NASR CSV file as records keyed by its header. */
function readCsv(path: string): Record<string, string>[] {
  const [header = "", ...lines] = readFileSync(path, "utf8").replace(/\r/g, "").trim().split("\n");
  const split = (line: string) =>
    line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((cell) => cell.replace(/^"|"$/g, "").trim());
  const keys = split(header);
  return lines.map((line) => {
    const cells = split(line);
    return Object.fromEntries(keys.map((key, index) => [key, cells[index] ?? ""]));
  });
}

function nasrPositions(dir: string): Map<string, Position> {
  const positions = new Map<string, Position>();
  for (const file of ["NAV_BASE.csv", "FIX_BASE.csv"]) {
    const idKey = file.startsWith("NAV") ? "NAV_ID" : "FIX_ID";
    for (const row of readCsv(join(dir, file))) {
      const id = row[idKey] ?? "";
      const position: Position = [Number(row.LAT_DECIMAL), Number(row.LONG_DECIMAL)];
      if (id && !positions.has(id) && position.every(Number.isFinite)) positions.set(id, position);
    }
  }
  return positions;
}

/** Designated points of an eAIP ENR 4.4 page: rows with id "SP-<name>", DDMMSS[.s]N DDDMMSS[.s]W. */
function aipPoints(path: string): Map<string, { position: Position; remarks: string }> {
  const html = readFileSync(path, "utf8");
  const points = new Map<string, { position: Position; remarks: string }>();
  for (const row of html.matchAll(/<tr id="SP-([A-Z]{5})".*?<\/tr>/gs)) {
    const text = row[0]
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ");
    const lat = /\b(\d{2})(\d{2})(\d{2}(?:\.\d+)?)([NS])\b/.exec(text);
    const lon = /\b(\d{3})(\d{2})(\d{2}(?:\.\d+)?)([EW])\b/.exec(text);
    if (!row[1] || !lat || !lon) continue;
    const degrees = (match: RegExpExecArray) =>
      (Number(match[1]) + Number(match[2]) / 60 + Number(match[3]) / 3600) *
      (match[4] === "S" || match[4] === "W" ? -1 : 1);
    const position: Position = [round(degrees(lat)), round(degrees(lon))];
    points.set(row[1], { position, remarks: text });
  }
  return points;
}

const round = (value: number, places = 6) => Math.round(value * 10 ** places) / 10 ** places;

function natPoints(paths: string[]): Map<string, Position> {
  const selected = new Map<string, Position>();
  for (const path of paths) {
    for (const [name, { position, remarks }] of aipPoints(path)) {
      const isBoundary =
        NAT_REMARK.test(remarks) ||
        (position[1] <= NAT_WEST_OF_DEG && position[0] >= NAT_NORTH_OF_DEG);
      if (isBoundary && !selected.has(name)) selected.set(name, position);
    }
  }
  return selected;
}

const bundledWaypoints = new Set(WAYPOINT_DATABASE.map((entry) => entry.identifier));
const hasEdge = (from: string, to: string) =>
  (AIRWAY_GRAPH.edges[from] ?? []).some((edge) => edge.to === to);

function main(): void {
  const nasrDir = argument("nasr");
  const positions = nasrPositions(nasrDir);
  const points: Record<string, Position> = {};
  const segments: [string, string, string, number][] = [];
  let collisions = 0;
  /**
   * NASR's position of a point. Undefined when NASR lacks it, or when the graph already uses the name
   * for a point elsewhere: the graph is keyed by bare identifier, so an edge would join two places.
   */
  const positionOf = (id: string): Position | undefined => {
    const nasr = positions.get(id);
    const graph = AIRWAY_GRAPH.coords[id];
    if (!nasr || !graph) return nasr ?? graph;
    const apartNm = distanceNm(
      { latitude: nasr[0], longitude: nasr[1] },
      { latitude: graph[0], longitude: graph[1] },
    );
    if (apartNm <= SAME_POINT_NM) return nasr;
    collisions += 1;
    return undefined;
  };

  for (const row of readCsv(join(nasrDir, "AWY_BASE.csv"))) {
    if (!OCEANIC_DESIGNATIONS.has(row.AWY_DESIGNATION ?? "")) continue;
    const fixes = (row.AIRWAY_STRING ?? "").split(" ").filter(Boolean);
    fixes.slice(1).forEach((to, index) => {
      const from = fixes[index] ?? "";
      const [a, b] = [positionOf(from), positionOf(to)];
      if (!a || !b || hasEdge(from, to)) return;
      for (const [id, position] of [
        [from, a],
        [to, b],
      ] as const)
        if (!AIRWAY_GRAPH.coords[id]) points[id] = position;
      const dist = round(
        distanceNm({ latitude: a[0], longitude: a[1] }, { latitude: b[0], longitude: b[1] }),
        2,
      );
      segments.push([from, to, row.AWY_ID ?? "", dist]);
    });
  }
  for (const [name, position] of natPoints([argument("uk"), argument("ie")])) {
    if (!bundledWaypoints.has(name) || !AIRWAY_GRAPH.coords[name]) points[name] = position;
  }

  const output = {
    meta: {
      builtAt: new Date().toISOString(),
      cycle: argument("cycle"),
      sources: [
        "FAA NASR 28-day subscription (public domain): Pacific and Atlantic ATS routes",
        "UK AIP ENR 4.4 and Irish AIP ENR 4.4: North Atlantic entry, exit and landfall points",
      ],
    },
    points: Object.fromEntries(Object.entries(points).sort(([a], [b]) => a.localeCompare(b))),
    segments,
  };
  writeFileSync(OUTPUT, `${JSON.stringify(output, null, 1)}\n`);
  console.log(
    `oceanic.json: ${String(Object.keys(points).length)} points, ${String(segments.length)} segments (${String(collisions)} skipped: name used elsewhere in the graph)`,
  );
}

main();
