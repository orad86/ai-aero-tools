// Pure parser for ICAO NOTAM geodata. No I/O, no async, no hardcoded
// waypoint/navaid tables — operates on raw coordinate tokens only.

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface Circle {
  center: GeoPoint;
  radiusNm: number;
}

export interface AltBound {
  value: number;
  unit: "FT" | "FL" | "M";
  ref: "AMSL" | "AGL" | "SFC";
}

export interface AltBounds {
  lower?: AltBound;
  upper?: AltBound;
}

export interface QLine {
  fir: string;
  qcode: string;
  traffic: string;
  purpose: string;
  scope: string;
  lowerFl: number;
  upperFl: number;
  center: GeoPoint;
  radiusNm: number;
}

export interface NotamGeo {
  center: GeoPoint;
  radiusNm: number;
  polygon?: GeoPoint[];
  extraCircles?: Circle[];
  extraPoints?: GeoPoint[];
  altBounds?: AltBounds;
  source: "q-line" | "q-line+text";
}

function hmsToDecimal(deg: number, min: number, sec: number, hemisphere: string): number {
  const dec = deg + min / 60 + sec / 3600;
  return hemisphere === "S" || hemisphere === "W" ? -dec : dec;
}

// Matches a single ICAO coord token at the start of `s`.
// Accepts DDMMn DDDMMe (most common) and DDMMSSn DDDMMSSe (seconds variant).
// Whitespace between lat and lon is optional.
export function parseIcaoCoords(s: string): GeoPoint | null {
  if (typeof s !== "string") return null;
  const trimmed = s.trim();
  // DDMMSS first (more digits → more specific)
  const dms = trimmed.match(/^(\d{2})(\d{2})(\d{2})([NS])\s*(\d{3})(\d{2})(\d{2})([EW])/);
  if (dms) {
    return {
      lat: hmsToDecimal(+dms[1], +dms[2], +dms[3], dms[4]),
      lon: hmsToDecimal(+dms[5], +dms[6], +dms[7], dms[8]),
    };
  }
  const dm = trimmed.match(/^(\d{2})(\d{2})([NS])\s*(\d{3})(\d{2})([EW])/);
  if (dm) {
    return {
      lat: hmsToDecimal(+dm[1], +dm[2], 0, dm[3]),
      lon: hmsToDecimal(+dm[4], +dm[5], 0, dm[6]),
    };
  }
  return null;
}

interface CoordMatch {
  start: number;
  end: number;
  point: GeoPoint;
}

// Finds all ICAO coord tokens in `text`. DDMMSS preferred; DDMM fills gaps.
function findAllCoords(text: string): CoordMatch[] {
  const out: CoordMatch[] = [];
  const taken = new Array<boolean>(text.length).fill(false);

  const dmsRe = /(\d{2})(\d{2})(\d{2})([NS])\s*(\d{3})(\d{2})(\d{2})([EW])/g;
  let m: RegExpExecArray | null;
  while ((m = dmsRe.exec(text)) !== null) {
    out.push({
      start: m.index,
      end: m.index + m[0].length,
      point: {
        lat: hmsToDecimal(+m[1], +m[2], +m[3], m[4]),
        lon: hmsToDecimal(+m[5], +m[6], +m[7], m[8]),
      },
    });
    for (let i = m.index; i < m.index + m[0].length; i++) taken[i] = true;
  }

  const dmRe = /(\d{2})(\d{2})([NS])\s*(\d{3})(\d{2})([EW])/g;
  while ((m = dmRe.exec(text)) !== null) {
    if (taken[m.index]) continue;
    out.push({
      start: m.index,
      end: m.index + m[0].length,
      point: {
        lat: hmsToDecimal(+m[1], +m[2], 0, m[3]),
        lon: hmsToDecimal(+m[4], +m[5], 0, m[6]),
      },
    });
    for (let i = m.index; i < m.index + m[0].length; i++) taken[i] = true;
  }

  out.sort((a, b) => a.start - b.start);
  return out;
}

// Parses the Q-line found in an icao_message. Example:
//   Q) LLLL/QRRCA/IV/BO /W /070/400/3247N03441E022
// Some sources write the whole NOTAM on one line, so item A) ends it too.
export function parseQLine(icaoMessage: string): QLine | null {
  if (typeof icaoMessage !== "string") return null;
  const lineMatch = icaoMessage.match(/Q\)\s*([^\n\r]+?)(?=\s*\bA\)|[\n\r]|$)/);
  if (!lineMatch) return null;
  const parts = lineMatch[1].split("/").map((s) => s.trim());
  if (parts.length < 8) return null;

  const [fir, qcode, traffic, purpose, scope, lower, upper, coordAndRadius] = parts;

  if (!/^[A-Z]{4}$/.test(fir)) return null;
  if (!/^Q[A-Z]{4}$/.test(qcode)) return null;

  const coordMatch = coordAndRadius.match(/^(\d{2})(\d{2})([NS])(\d{3})(\d{2})([EW])(\d{0,3})$/);
  if (!coordMatch) return null;

  const center: GeoPoint = {
    lat: hmsToDecimal(+coordMatch[1], +coordMatch[2], 0, coordMatch[3]),
    lon: hmsToDecimal(+coordMatch[4], +coordMatch[5], 0, coordMatch[6]),
  };
  const radiusNm = coordMatch[7] ? parseInt(coordMatch[7], 10) : 0;
  const lowerFl = /^\d{1,3}$/.test(lower) ? parseInt(lower, 10) : 0;
  const upperFl = /^\d{1,3}$/.test(upper) ? parseInt(upper, 10) : 999;

  return {
    fir,
    qcode,
    traffic,
    purpose,
    scope,
    lowerFl,
    upperFl,
    center,
    radiusNm,
  };
}

function parseAltToken(raw: string): AltBound | undefined {
  const s = raw.trim().toUpperCase();
  if (!s) return undefined;
  if (/^(SFC|GND|SURFACE)\b/.test(s)) {
    return { value: 0, unit: "FT", ref: "SFC" };
  }
  const flMatch = s.match(/^FL\s*(\d{2,3})\b/);
  if (flMatch) {
    return { value: parseInt(flMatch[1], 10), unit: "FL", ref: "AMSL" };
  }
  const num = s.match(/^(\d+)\s*(FT|M)\b\s*(AMSL|MSL|AGL|SFC|GND)?/);
  if (num) {
    const unit = num[2] === "M" ? "M" : "FT";
    const refRaw = num[3] ?? "AMSL";
    const ref: AltBound["ref"] =
      refRaw === "AGL" ? "AGL" : refRaw === "SFC" || refRaw === "GND" ? "SFC" : "AMSL";
    return { value: parseInt(num[1], 10), unit, ref };
  }
  return undefined;
}

// Parses F) and G) fields out of an icao_message.
export function parseAltitudeBounds(icaoMessage: string): AltBounds | null {
  if (typeof icaoMessage !== "string") return null;
  const fMatch = icaoMessage.match(/\bF\)\s*([^\n\r]*?)(?=\s*G\)|[\n\r]|$)/);
  const gMatch = icaoMessage.match(/\bG\)\s*([^\n\r]*?)(?=[\n\r]|$)/);
  const lower = fMatch ? parseAltToken(fMatch[1]) : undefined;
  const upper = gMatch ? parseAltToken(gMatch[1]) : undefined;
  if (!lower && !upper) return null;
  return { lower, upper };
}

function isConsumed(pos: number, ranges: Array<[number, number]>): boolean {
  for (const [a, b] of ranges) if (pos >= a && pos < b) return true;
  return false;
}

// Extracts free-text geometry from the E) body of a NOTAM.
export function parseGeometryFromText(message: string): {
  polygon?: GeoPoint[];
  circles?: Circle[];
  points?: GeoPoint[];
} | null {
  if (typeof message !== "string" || !message) return null;
  const consumed: Array<[number, number]> = [];

  // 1. Polygon: header + ≥3 coord tokens separated only by delimiters
  let polygon: GeoPoint[] | undefined;
  const polyHeader =
    /(?:AREA\s+BOUNDED\s+BY|POLYGON|PLGN|VERTICES|BOUNDED\s+BY\s+COORDINATES)\s*[:\-]?\s*/i;
  const headerMatch = message.match(polyHeader);
  if (headerMatch && headerMatch.index !== undefined) {
    const afterStart = headerMatch.index + headerMatch[0].length;
    const after = message.slice(afterStart);
    const allAfter = findAllCoords(after);
    const vertices: GeoPoint[] = [];
    let lastEnd = 0;
    for (const c of allAfter) {
      const between = after.slice(lastEnd, c.start);
      // Only delimiters: whitespace, comma, hyphen, en/em dash, or the word TO
      if (lastEnd > 0 && !/^[\s,\-–—]*(?:TO\s*)?[\s,\-–—]*$/i.test(between)) {
        break;
      }
      vertices.push(c.point);
      lastEnd = c.end;
    }
    if (vertices.length >= 3) {
      const first = vertices[0];
      const last = vertices[vertices.length - 1];
      if (first.lat !== last.lat || first.lon !== last.lon) {
        vertices.push(first);
      }
      polygon = vertices;
      consumed.push([headerMatch.index, afterStart + lastEnd]);
    }
  }

  // 2. Circles: "CIRCLE RADIUS X NM CENTRED ON <coord>" or "WI X NM OF <coord>"
  const circles: Circle[] = [];
  const circleRes = [
    /(?:CIRCLE|WITHIN|WI)\s+(?:RADIUS\s+)?(\d+(?:\.\d+)?)\s*NM\s+(?:CENTERED|CENTRED|CTR)\s+(?:AT|ON)\s+(\d{2}\d{2}(?:\d{2})?[NS]\s*\d{3}\d{2}(?:\d{2})?[EW])/gi,
    /\bWI\s+(\d+(?:\.\d+)?)\s*NM\s+(?:OF|FROM)\s+(\d{2}\d{2}(?:\d{2})?[NS]\s*\d{3}\d{2}(?:\d{2})?[EW])/gi,
  ];
  for (const re of circleRes) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(message)) !== null) {
      if (isConsumed(m.index, consumed)) continue;
      const center = parseIcaoCoords(m[2]);
      if (!center) continue;
      const radiusNm = parseFloat(m[1]);
      if (!Number.isFinite(radiusNm) || radiusNm <= 0) continue;
      circles.push({ center, radiusNm });
      consumed.push([m.index, m.index + m[0].length]);
    }
  }

  // 3. Lone coord tokens not consumed by polygon or circle
  const allCoords = findAllCoords(message);
  const points: GeoPoint[] = [];
  for (const c of allCoords) {
    if (isConsumed(c.start, consumed)) continue;
    points.push(c.point);
  }

  if (!polygon && circles.length === 0 && points.length === 0) return null;
  return {
    polygon,
    circles: circles.length > 0 ? circles : undefined,
    points: points.length > 0 ? points : undefined,
  };
}

// Extracts the E) body from an icao_message. Used as fallback when the
// caller doesn't pass `message` separately.
function extractEBody(icaoMessage: string): string {
  const m = icaoMessage.match(/\bE\)\s*([\s\S]*?)(?=\n[A-Z]\)|$)/);
  return m ? m[1] : "";
}

// Top-level: Q-line (required) + altitude (F/G) + free-text geometry.
export function parseNotamGeo(icaoMessage: string, message?: string): NotamGeo | null {
  const q = parseQLine(icaoMessage);
  if (!q) return null;
  const altBounds = parseAltitudeBounds(icaoMessage) ?? undefined;
  const body = message && message.trim().length > 0 ? message : extractEBody(icaoMessage);
  const text = parseGeometryFromText(body);
  return {
    center: q.center,
    radiusNm: q.radiusNm,
    polygon: text?.polygon,
    extraCircles: text?.circles,
    extraPoints: text?.points,
    altBounds,
    source: text ? "q-line+text" : "q-line",
  };
}
