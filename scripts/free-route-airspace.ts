// Free-route airspace (FRA) for build-airway-supplement.ts: the UK and Irish FRA areas and the direct
// legs their AIPs allow between published FRA points.
//
//   - Areas: lateral limits and levels from UK AIP ENR 2.2 ("EGPX FRA", "EGTT FRA WEST") and Irish AIP
//     ENR 2.2 Table 4 (Shannon FIR/UIR/UTA, NOTA, SOTA, LARLA triangle/TAKAS box). The UK
//     Non-standard Planning Zones (ENR 2.2 section 6) may not be crossed.
//   - Points: the FRA relevance of each ENR 4.4 point: E (horizontal entry), X (exit), I
//     (intermediate), A (arrival connecting), D (departure connecting). A level condition on a role
//     ("FRA (I): ABV FL255 FRA (EX): BLW FL255") is not kept: the point gets every role it lists.
//   - Rule (UK ENR 1.3 4.3.2, Irish ENR 1.3 15.3.2): a leg runs from an E, D or I point to an I, X or
//     A point. Kept here when the whole leg stays inside one area and crosses no Planning Zone.
//
// Not modelled: the Route Availability Document (RAD), cross-border directs, the 3 NM boundary
// buffer (legs along a boundary mostly fail the inside test anyway), the Dublin CTA exclusion,
// navaids as FRA points, and the FRA of other states.

import { readFileSync } from "node:fs";

import { isInsideRing } from "../src/utils/countries";
import { destinationPoint, distanceNm, intermediatePoint } from "../src/utils/geodesy";

type Position = [number, number];

export interface FraArea {
  name: string;
  /** Flat [lon, lat, ...] ring. */
  ring: number[];
  minFL: number;
  maxFL: number | null;
}

export interface FraPoint {
  key: string;
  position: Position;
  roles: string;
}

/** The supplement's form: per area, each point's allowed next points, space-separated. */
export interface FraLinks {
  name: string;
  minFL: number;
  maxFL: number | null;
  links: Record<string, string>;
}

/** Leg samples are at most this far apart. */
const SAMPLE_NM = 5;
/** A point this close to an area's boundary belongs to it (boundary points sit on the line). */
const BOUNDARY_NM = 1;

/** The text of an eAIP page: tags and the AIXM annotations ("TAIRSPACE;TXT_NAME;123") removed. */
export function pageText(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;| /g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\bT[A-Z_]+;[A-Za-z_:.0-9]+;\d+/g, " ")
    .replace(/\s+/g, " ");
}

/** DDMM[SS[.s]]N DDDMM[SS[.s]]W pairs as a flat [lon, lat, ...] ring. */
function ringOf(text: string): number[] {
  const degrees = (value: string, degreeDigits: number) =>
    Number(value.slice(0, degreeDigits)) +
    Number(value.slice(degreeDigits, degreeDigits + 2)) / 60 +
    Number(value.slice(degreeDigits + 2) || "0") / 3600;
  const ring: number[] = [];
  for (const [, lat = "", ns, lon = "", ew] of text.matchAll(
    /\b(\d{4}(?:\d{2}(?:\.\d+)?)?)([NS]) (\d{5}(?:\d{2}(?:\.\d+)?)?)([EW])\b/g,
  )) {
    ring.push(degrees(lon, 3) * (ew === "W" ? -1 : 1), degrees(lat, 2) * (ns === "S" ? -1 : 1));
  }
  return ring;
}

const level = (value: string | undefined): number | null =>
  value === undefined || /UNL/.test(value) ? null : Number(value.replace(/\D/g, ""));

/** UK ENR 2.2: the FRA areas and the Non-standard Planning Zones. */
export function ukFra(path: string): { areas: FraArea[]; zones: number[][] } {
  const text = pageText(path);
  const areas: FraArea[] = [];
  for (const match of text.matchAll(
    /(EG[A-Z]{2} FRA[A-Z ]*)\(AS PART OF[^)]*\)(.*?)Upper limit: (FL \d+|UNL) Lower limit: (FL \d+)/g,
  )) {
    const [, name = "", body = "", upper, lower] = match;
    areas.push({
      name: name.trim(),
      ring: ringOf(body),
      minFL: level(lower) ?? 0,
      maxFL: level(upper),
    });
  }
  const zoneSection = text.slice(text.indexOf("Non-standard Planning Zone (NPZ) Identification"));
  const zones = [...zoneSection.matchAll(/EGNPZ\d+ (.*?)Upper Limit/g)].map(([, body = ""]) =>
    ringOf(body),
  );
  if (areas.length === 0 || zones.length === 0)
    throw new Error(`No FRA areas or Planning Zones found in ${path}`);
  return { areas, zones };
}

/** Irish ENR 2.2 Table 4: the Ireland FRA areas. */
export function irishFra(path: string): FraArea[] {
  const text = pageText(path);
  const start = text.indexOf("Table 4: Ireland Free Route Airspace");
  const table = text.slice(start, text.indexOf("Addressing of Flight Plan Messages", start));
  const names = /(Shannon FIR\/UIR\/UTA|NOTA|SOTA|LARLA triangle\/TAKAS box)(?= \d{4})/g;
  const starts = [...table.matchAll(names)];
  const areas = starts.map((match, index) => {
    const body = table.slice(match.index, starts[index + 1]?.index);
    const levels = /FL ?(\d{3}) ?(?:to|\/) ?(FL ?\d{3}|UNL)/.exec(body);
    return {
      name: `Ireland FRA ${match[1] ?? ""}`,
      ring: ringOf(body.slice(0, levels?.index)),
      minFL: Number(levels?.[1]),
      maxFL: level(levels?.[2]),
    };
  });
  if (areas.length === 0 || areas.some((area) => !Number.isFinite(area.minFL)))
    throw new Error(`Ireland FRA table not read from ${path}`);
  return areas;
}

/** FRA roles of an ENR 4.4 row: the UK's relevance column and every "FRA (…)" remark. */
export function fraRoles(rowText: string): string {
  const column = /\b([EXIAD]{1,5}) TDESIGNATED_POINT;CUSTOM_ATT1/.exec(rowText)?.[1] ?? "";
  const remarks = [...rowText.matchAll(/FRA \(([EXIAD/]+)\)/g)].map(([, roles = ""]) => roles);
  return [...new Set([...column, ...remarks.join("")].filter((role) => role !== "/"))]
    .sort()
    .join("");
}

const geo = ([latitude, longitude]: Position) => ({ latitude, longitude });
const inside = (ring: number[], latitude: number, longitude: number) =>
  isInsideRing(longitude, latitude, ring);

function belongsTo(area: FraArea, position: Position): boolean {
  if (inside(area.ring, ...position)) return true;
  return [0, 45, 90, 135, 180, 225, 270, 315].some((bearing) => {
    const near = destinationPoint(geo(position), bearing, BOUNDARY_NM);
    return inside(area.ring, near.latitude, near.longitude);
  });
}

/** True when every sample of the great circle a→b lies inside the area and outside every zone. */
function legInside(area: FraArea, zones: number[][], a: Position, b: Position): boolean {
  const samples = Math.max(2, Math.ceil(distanceNm(geo(a), geo(b)) / SAMPLE_NM));
  for (let step = 1; step < samples; step += 1) {
    const { latitude, longitude } = intermediatePoint(geo(a), geo(b), step / samples);
    if (!inside(area.ring, latitude, longitude)) return false;
    if (zones.some((zone) => inside(zone, latitude, longitude))) return false;
  }
  return true;
}

const LEAVES = /[EDI]/;
const ENTERS = /[IXA]/;

/** Every allowed direct leg of each area. */
export function fraLinks(areas: FraArea[], zones: number[][], points: FraPoint[]): FraLinks[] {
  return areas.map((area) => {
    const members = points.filter((point) => belongsTo(area, point.position));
    const links: Record<string, string> = {};
    for (const from of members.filter((point) => LEAVES.test(point.roles))) {
      const targets = members
        .filter((to) => to.key !== from.key && ENTERS.test(to.roles))
        .filter((to) => legInside(area, zones, from.position, to.position))
        .map((to) => to.key);
      if (targets.length > 0) links[from.key] = targets.join(" ");
    }
    return { name: area.name, minFL: area.minFL, maxFL: area.maxFL, links };
  });
}
