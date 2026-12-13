// Builds src/data/airway-supplement.json: what the bundled airway snapshot lacks or carries without
// altitude limits. Its build dropped every edge longer than 200 nm (most oceanic routes), it has none
// of the eastern North Atlantic entry points, and it misses most US airways.
//
// Sources (see DATA-SOURCES.md):
//   - FAA NASR 28-day subscription, CSV (public domain):
//       AWY_BASE.csv, AWY_SEG_ALT.csv  every US-published airway segment (J, V, Q, T, Atlantic, Pacific,
//                                      Bahamas …) with its minimum enroute and maximum authorised altitude
//       PFR_BASE.csv, PFR_SEG.csv      the North American Routes (NAR): between the North Atlantic
//                                      entry/exit points and the coastal fixes, and on to the airports
//       FIX_BASE.csv, NAV_BASE.csv     positions
//     https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/
//   - UK AIP ENR 4.4 and Irish AIP ENR 4.4 (eAIP HTML): the North Atlantic oceanic entry, exit and
//     landfall points of the Shanwick, Shannon and Scottish boundaries, and every free-route point.
//   - UK AIP ENR 2.2 and Irish AIP ENR 2.2: the free-route areas (scripts/free-route-airspace.ts).
//
// Usage:
//   npx tsx scripts/build-airway-supplement.ts --nasr <dir with the FIX, NAV, AWY and PFR CSV files> \
//     --uk <EG-ENR-4.4-en-GB.html> --ie <EI-ENR-4.4-en-IE.html> \
//     --uk-enr22 <EG-ENR-2.2-en-GB.html> --ie-enr22 <EI-ENR-2.2-en-IE.html> --cycle 2026-11-26
//
// Output: { meta, points: { key: [lat, lon] }, segments: [from, to, airway, nm, type, minFL, maxFL, oneWay][],
//   fra: [{ name, minFL, maxFL, links: { from: "to to …" } }] }: each free-route link is a one-way DCT.
// The graph is keyed by bare identifier. A point keeps its name as key unless the snapshot already
// uses the name for another place on its airways: then its key is "<name>~2" (shown as <name>).
// A name the snapshot has only off its airways, somewhere else, takes the position given here.

import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { AIRWAY_GRAPH } from "../src/data/airway-graph";
import { distanceNm } from "../src/utils/geodesy";
import { fraLinks, fraRoles, irishFra, ukFra, type FraPoint } from "./free-route-airspace";

const OUTPUT = resolve(__dirname, "../src/data/airway-supplement.json");
/** An AIP point is a North Atlantic boundary point when its remarks say so, or it lies this far west. */
const NAT_REMARK = /Oceanic (Entry|Exit|Landfall)|Entry & Exit|Shanwick|Reykjavik/i;
const NAT_WEST_OF_DEG = -14;
const NAT_NORTH_OF_DEG = 43;
/** Two positions of one name closer than this are the same point. */
const SAME_POINT_NM = 5;
/** Route elements that are points; the others (AIRWAY, STAR, DP, RADIAL, FRD) are not joined. */
const POINT_ELEMENTS = new Set(["FIX", "NAVAID", "END"]);

type Position = [number, number];
type Segment = [string, string, string, number, string, number | null, number | null, 0 | 1];
type Row = Record<string, string>;

function argument(name: string): string {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  if (!value) throw new Error(`Missing --${name}. See the usage at the top of this script.`);
  return value;
}

/** Rows of a NASR CSV file as records keyed by its header. */
function readCsv(path: string): Row[] {
  const text = readFileSync(path, "utf8").replace(/^﻿/, "").replace(/\r/g, "");
  const [header = "", ...lines] = text.trim().split("\n");
  const split = (line: string) =>
    line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((cell) => cell.replace(/^"|"$/g, "").trim());
  const keys = split(header);
  return lines.map((line) => {
    const cells = split(line);
    return Object.fromEntries(keys.map((key, index) => [key, cells[index] ?? ""]));
  });
}

const round = (value: number, places = 6) => Math.round(value * 10 ** places) / 10 ** places;
const apartNm = (a: Position, b: Position) =>
  distanceNm({ latitude: a[0], longitude: a[1] }, { latitude: b[0], longitude: b[1] });

function nasrPositions(dir: string): Map<string, Position> {
  const positions = new Map<string, Position>();
  for (const [file, idKey] of [
    ["NAV_BASE.csv", "NAV_ID"],
    ["FIX_BASE.csv", "FIX_ID"],
  ] as const) {
    for (const row of readCsv(join(dir, file))) {
      const id = row[idKey] ?? "";
      const position: Position = [Number(row.LAT_DECIMAL), Number(row.LONG_DECIMAL)];
      if (id && !positions.has(id) && position.every(Number.isFinite)) positions.set(id, position);
    }
  }
  return positions;
}

/** Graph keys for named points, and the positions the supplement adds or corrects. */
function pointKeys() {
  const incoming = new Set(
    Object.values(AIRWAY_GRAPH.edges).flatMap((edges) => edges.map((edge) => edge.to)),
  );
  const onAirways = (id: string) => (AIRWAY_GRAPH.edges[id]?.length ?? 0) > 0 || incoming.has(id);
  const points: Record<string, Position> = {};
  let renamed = 0;
  /** `keep`: write the position even when the graph has the point (for the waypoint list). */
  const keyOf = (id: string, position: Position | undefined, keep = false): string | undefined => {
    const graph = AIRWAY_GRAPH.coords[id];
    if (!position) return graph ? id : undefined;
    if (graph && apartNm(graph, position) <= SAME_POINT_NM) {
      if (keep) points[id] = position;
      return id;
    }
    const key = graph && onAirways(id) ? `${id}~2` : id;
    if (key !== id && !points[key]) renamed += 1;
    points[key] = position;
    return key;
  };
  const positionOf = (key: string): Position => {
    const position = points[key] ?? AIRWAY_GRAPH.coords[key];
    if (!position) throw new Error(`No position for ${key}`);
    return position;
  };
  return { keyOf, positionOf, points, renamed: () => renamed };
}

type Keys = ReturnType<typeof pointKeys>;

function airwayType(designation: string, id: string): string {
  if (designation === "J") return "jet";
  if (designation === "V") return "victor";
  if (designation === "RN") return id.startsWith("T") ? "tango" : "rnav";
  return "other";
}

/** Feet as a flight level (hundreds of feet), or null when not published. */
const flightLevel = (feet: string | undefined): number | null =>
  feet ? Math.round(Number(feet) / 100) : null;

/** Every NASR airway segment, both ways, with its altitude limits. Gaps are left out. */
function airwaySegments(dir: string, nasr: Map<string, Position>, keys: Keys): Segment[] {
  const designations = new Map(
    readCsv(join(dir, "AWY_BASE.csv")).map((row) => [
      `${row.AWY_LOCATION ?? ""}|${row.AWY_ID ?? ""}`,
      row.AWY_DESIGNATION ?? "",
    ]),
  );
  const segments: Segment[] = [];
  for (const row of readCsv(join(dir, "AWY_SEG_ALT.csv"))) {
    const [fromId = "", toId = "", id = ""] = [row.FROM_POINT, row.TO_POINT, row.AWY_ID];
    if (!toId || row.AWY_SEG_GAP_FLAG === "Y") continue;
    const from = keys.keyOf(fromId, nasr.get(fromId));
    const to = keys.keyOf(toId, nasr.get(toId));
    if (!from || !to) continue;
    const designation = designations.get(`${row.AWY_LOCATION ?? ""}|${id}`) ?? "";
    segments.push([
      from,
      to,
      id,
      round(apartNm(keys.positionOf(from), keys.positionOf(to)), 2),
      airwayType(designation, id),
      flightLevel(row.MIN_ENROUTE_ALT || row.GPS_MIN_ENROUTE_ALT),
      flightLevel(row.MAX_AUTH_ALT),
      0,
    ]);
  }
  return segments;
}

/**
 * The North American Routes, one way as published: consecutive points of each route joined under the
 * route's designator (N704B …, type "nar"), or DCT for the domestic part beyond the coastal fix. Pairs around an
 * airway, a STAR or a SID are left out: the airway is in AWY, the procedures are not routed.
 */
function narSegments(dir: string, nasr: Map<string, Position>, keys: Keys): Segment[] {
  const routeKey = (row: Row) =>
    `${row.ORIGIN_ID ?? ""}|${row.DSTN_ID ?? ""}|${row.ROUTE_NO ?? ""}`;
  const routes = new Map<
    string,
    { row: Row; elements: { seq: number; value: string; type: string }[] }
  >();
  for (const row of readCsv(join(dir, "PFR_BASE.csv")))
    if (row.PFR_TYPE_CODE === "NAR") routes.set(routeKey(row), { row, elements: [] });
  for (const row of readCsv(join(dir, "PFR_SEG.csv"))) {
    if (row.PFR_TYPE_CODE !== "NAR") continue;
    routes.get(routeKey(row))?.elements.push({
      seq: Number(row.SEGMENT_SEQ),
      value: row.SEG_VALUE ?? "",
      type: row.SEG_TYPE ?? "",
    });
  }
  const segments = new Map<string, Segment>();
  for (const { row, elements } of routes.values()) {
    const ordered = [...elements].sort((a, b) => a.seq - b.seq);
    const origin = { value: row.ORIGIN_ID ?? "", type: "END" };
    const destination = { value: row.DSTN_ID ?? "", type: "END" };
    const path = [origin, ...ordered];
    if (ordered.at(-1)?.value !== destination.value) path.push(destination);
    const airway = row.DESIGNATOR || "DCT";
    path.slice(1).forEach((to, index) => {
      const from = path[index];
      if (!from || !POINT_ELEMENTS.has(from.type) || !POINT_ELEMENTS.has(to.type)) return;
      const [a, b] = [
        keys.keyOf(from.value, nasr.get(from.value)),
        keys.keyOf(to.value, nasr.get(to.value)),
      ];
      if (!a || !b || a === b) return;
      const nm = round(apartNm(keys.positionOf(a), keys.positionOf(b)), 2);
      const type = row.DESIGNATOR ? "nar" : "other";
      segments.set(`${a}|${b}|${airway}`, [a, b, airway, nm, type, null, null, 1]);
    });
  }
  return [...segments.values()];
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
    points.set(row[1], { position: [round(degrees(lat)), round(degrees(lon))], remarks: text });
  }
  return points;
}

/** The North Atlantic boundary points of the AIP pages, keyed into the graph. */
function addNatPoints(paths: string[], keys: Keys): void {
  for (const path of paths) {
    for (const [name, { position, remarks }] of aipPoints(path)) {
      const isBoundary =
        NAT_REMARK.test(remarks) ||
        (position[1] <= NAT_WEST_OF_DEG && position[0] >= NAT_NORTH_OF_DEG);
      if (isBoundary) keys.keyOf(name, position, true);
    }
  }
}

/** Every point with a free-route role in the AIP pages (the first page wins a name), keyed into the graph. */
function fraPoints(paths: string[], keys: Keys): FraPoint[] {
  const byName = new Map<string, { position: Position; roles: string }>();
  for (const path of paths) {
    for (const [name, { position, remarks }] of aipPoints(path)) {
      const roles = fraRoles(remarks);
      const known = byName.get(name);
      if (known && apartNm(known.position, position) <= SAME_POINT_NM)
        known.roles = [...new Set([...known.roles, ...roles])].sort().join("");
      else if (!known && roles) byName.set(name, { position, roles });
    }
  }
  return [...byName].map(([name, { position, roles }]) => {
    const key = keys.keyOf(name, position, true) ?? name;
    return { key, position: keys.positionOf(key), roles };
  });
}

function main(): void {
  const nasrDir = argument("nasr");
  const nasr = nasrPositions(nasrDir);
  const keys = pointKeys();
  const airways = airwaySegments(nasrDir, nasr, keys);
  const nars = narSegments(nasrDir, nasr, keys);
  addNatPoints([argument("uk"), argument("ie")], keys);
  const uk = ukFra(argument("uk-enr22"));
  const fra = fraLinks(
    [...uk.areas, ...irishFra(argument("ie-enr22"))],
    uk.zones,
    fraPoints([argument("uk"), argument("ie")], keys),
  );
  const output = {
    meta: {
      builtAt: new Date().toISOString(),
      cycle: argument("cycle"),
      sources: [
        "FAA NASR 28-day subscription (public domain): airways (AWY) and North American Routes (PFR)",
        "UK AIP ENR 4.4 and Irish AIP ENR 4.4: North Atlantic entry, exit and landfall points, free-route points",
        "UK AIP ENR 2.2 and Irish AIP ENR 2.2: free-route areas and Planning Zones",
      ],
      format:
        "segments: [from, to, airway, nm, type, minFL, maxFL, oneWay]; fra links: one-way DCT legs; a key name~2 is shown as name",
    },
    points: Object.fromEntries(Object.entries(keys.points).sort(([a], [b]) => a.localeCompare(b))),
    segments: [...airways, ...nars],
    fra,
  };
  writeFileSync(OUTPUT, `${JSON.stringify(output)}\n`);
  console.log(
    `airway-supplement.json: ${String(Object.keys(keys.points).length)} points (${String(keys.renamed())} as name~2), ${String(airways.length)} airway and ${String(nars.length)} NAR segments; free-route links: ${fra.map((area) => `${area.name} ${String(Object.values(area.links).reduce((sum, to) => sum + to.split(" ").length, 0))}`).join(", ")}`,
  );
}

main();
