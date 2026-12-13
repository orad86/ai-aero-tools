// Reads a North Atlantic track message (NAT Doc 007, the OTS message) into tracks:
//
//   C MALOT 54/20 5530/30 5530/40 5330/50 PELTU
//   EAST LVLS NIL
//   WEST LVLS 340 350 360 370 380 390 400
//   EUR RTS WEST NIL
//   NAR N592A N600B-
//
// Track points are named fixes or lat/long in the message's own form (54/20 = 54N 020W,
// 5530/30 = 55°30'N 030W); they are rewritten as ICAO Item 15 coordinates (54N020W,
// 5530N03000W), which find_enroute_route reads. Points are listed in the direction of flight.

import type { FeedEntry } from "./feed";

export interface NatTrack {
  /** Track letter: A, B, ... (westbound, Shanwick) or ... Y, Z (eastbound, Gander). */
  id: string;
  direction: "east" | "west" | null;
  /** Points in the direction of flight, ready for find_enroute_route. */
  waypoints: string[];
  eastFlightLevels: number[];
  westFlightLevels: number[];
  /** European routes joining the track (EUR RTS). */
  europeanRoutes: string[];
  /** North American routes joining the track (NAR). */
  northAmericanRoutes: string[];
}

export interface NatMessage {
  /** EGGX (Shanwick) or CZQX (Gander). */
  issuedBy: string;
  notamNumber: string;
  /** Track message identification number: the day of the year the tracks start. */
  tmi: string | null;
  validFromUtc: string | null;
  validToUtc: string | null;
  tracks: NatTrack[];
  remarks: string[];
}

const NAMED_POINT = /^[A-Z]{5}$/;
const LAT_LONG_POINT = /^(\d{2})(\d{2})?\/(\d{2,3})$/;
const TRACK_LINE = /^([A-Z]) (.+?)-?$/;
const NIL = "NIL";

/** 54/20 → 54N020W; 5530/30 → 5530N03000W; a named fix is kept. Null when neither. */
export function natPoint(token: string): string | null {
  if (NAMED_POINT.test(token)) return token;
  const match = LAT_LONG_POINT.exec(token);
  if (!match) return null;
  const [, latitude = "", minutes, longitude = ""] = match;
  const degrees = longitude.padStart(3, "0");
  return minutes ? `${latitude}${minutes}N${degrees}00W` : `${latitude}N${degrees}W`;
}

const words = (text: string): string[] =>
  text
    .replace(/-$/, "")
    .split(/\s+/)
    .filter((word) => word !== "" && word !== NIL);

const levels = (text: string): number[] => words(text).map(Number).filter(Number.isFinite);

function trackFrom(line: string): NatTrack | null {
  const match = TRACK_LINE.exec(line);
  if (!match) return null;
  const [, id = "", rest = ""] = match;
  const points = rest.split(/\s+/).map(natPoint);
  if (points.length < 2 || points.some((point) => point === null)) return null;
  return {
    id,
    direction: null,
    waypoints: points.filter((point): point is string => point !== null),
    eastFlightLevels: [],
    westFlightLevels: [],
    europeanRoutes: [],
    northAmericanRoutes: [],
  };
}

/** Applies a detail line (levels, routes) to the track it follows. */
function applyDetail(track: NatTrack, line: string): void {
  if (line.startsWith("EAST LVLS")) track.eastFlightLevels = levels(line.slice(9));
  else if (line.startsWith("WEST LVLS")) track.westFlightLevels = levels(line.slice(9));
  else if (line.startsWith("EUR RTS"))
    track.europeanRoutes = words(line.slice(7)).filter((w) => w !== "EAST" && w !== "WEST");
  else if (line.startsWith("NAR")) track.northAmericanRoutes = words(line.slice(3));
}

const isFrame = (line: string): boolean =>
  /^NAT-\d+\/\d+ TRACKS/.test(line) ||
  /^[A-Z]{3} \d{2}\/\d{4}Z TO/.test(line) ||
  /PARTS?-?$/.test(line) ||
  line.startsWith("END OF PART");

/** Numbered remarks, their continuation lines joined. */
function remarksFrom(lines: readonly string[]): string[] {
  const remarks: string[] = [];
  for (const line of lines) {
    const text = line.replace(/-$/, "");
    if (/^\d+\./.test(text) || remarks.length === 0) remarks.push(text);
    else remarks[remarks.length - 1] = `${remarks[remarks.length - 1] ?? ""} ${text}`;
  }
  return remarks.filter((remark) => remark !== "");
}

/** The tracks and remarks of one whole message (its parts joined in order). */
export function parseTrackText(text: string): { tracks: NatTrack[]; remarks: string[] } {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !isFrame(line));
  const remarksAt = lines.findIndex((line) => /^REMARKS[.:]?$/.test(line));
  const body = remarksAt === -1 ? lines : lines.slice(0, remarksAt);
  const tracks: NatTrack[] = [];
  for (const line of body) {
    const track = trackFrom(line);
    const current = tracks[tracks.length - 1];
    if (track) tracks.push(track);
    else if (current) applyDetail(current, line);
  }
  for (const track of tracks) {
    if (track.eastFlightLevels.length > 0) track.direction = "east";
    else if (track.westFlightLevels.length > 0) track.direction = "west";
  }
  return { tracks, remarks: remarksAt === -1 ? [] : remarksFrom(lines.slice(remarksAt + 1)) };
}

/** Part number from "NAT-2/3 TRACKS", for ordering the parts of a message. */
const partOf = (entry: FeedEntry): number =>
  Number(/^NAT-(\d+)\//.exec(entry.condition_message.trim())?.[1] ?? entry.part_no ?? 0);

/** The feed's entries grouped into whole messages, each parsed. */
export function parseTrackMessages(entries: readonly FeedEntry[]): NatMessage[] {
  const byNotam = new Map<string, FeedEntry[]>();
  for (const entry of entries) {
    const parts = byNotam.get(entry.notam_number_formatted) ?? [];
    parts.push(entry);
    byNotam.set(entry.notam_number_formatted, parts);
  }
  return [...byNotam.entries()].map(([notamNumber, parts]) => {
    const ordered = [...parts].sort((first, second) => partOf(first) - partOf(second));
    const text = ordered.map((part) => part.condition_message).join("\n");
    const first = ordered[0];
    return {
      issuedBy: first?.icao_id ?? "",
      notamNumber,
      tmi: /TMI IS (\d+)/.exec(text)?.[1] ?? null,
      validFromUtc: first?.start_datetime ?? null,
      validToUtc: first?.end_datetime ?? null,
      ...parseTrackText(text),
    };
  });
}
