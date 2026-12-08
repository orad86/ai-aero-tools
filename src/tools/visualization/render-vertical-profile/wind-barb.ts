// Wind barbs (WMO Manual on Codes, symbolic station model; NOAA NWS JetStream, "How to read
// a wind barb"): the shaft points toward where the wind blows from; at its far end a pennant is
// 50 kt, a full barb 10 kt and a half barb 5 kt, speed rounded to the nearest 5 kt; calm is a
// circle. Drawn north-up, barbs on the clockwise side (Northern Hemisphere convention).

import { fmt } from "../shared/svg";

const SHAFT_PX = 26;
const BARB_PX = 11;
const SPACING_PX = 4;
const PENNANT_BASE_PX = 6;
const CALM_KT = 5;

interface Vector {
  x: number;
  y: number;
}

export interface BarbCounts {
  pennants: number;
  fullBarbs: number;
  halfBarbs: number;
}

/** Pennants (50 kt), full barbs (10 kt) and half barbs (5 kt) for a speed, rounded to 5 kt. */
export function barbCounts(speedKt: number): BarbCounts {
  const rounded = Math.round(speedKt / 5) * 5;
  const pennants = Math.floor(rounded / 50);
  const fullBarbs = Math.floor((rounded % 50) / 10);
  return { pennants, fullBarbs, halfBarbs: rounded % 10 === 5 ? 1 : 0 };
}

const along = (from: Vector, direction: Vector, length: number): Vector => ({
  x: from.x + direction.x * length,
  y: from.y + direction.y * length,
});

/** The barb's feathers, from the tail of the shaft inward. */
interface Frame {
  /** The far end of the shaft. */
  tail: Vector;
  /** Unit vector from the tail toward the station. */
  inward: Vector;
  /** Unit vector toward the side the barbs are drawn on. */
  side: Vector;
}

function feathers({ tail, inward, side }: Frame, counts: BarbCounts): string {
  let parts = "";
  let offset = 0;
  for (let index = 0; index < counts.pennants; index++) {
    const base = along(tail, inward, offset);
    const apex = along(base, side, BARB_PX);
    const end = along(base, inward, PENNANT_BASE_PX);
    parts += `<polygon points="${fmt(base.x)},${fmt(base.y)} ${fmt(apex.x)},${fmt(apex.y)} ${fmt(end.x)},${fmt(end.y)}"/>`;
    offset += PENNANT_BASE_PX + 1;
  }
  const lengths = [
    ...Array<number>(counts.fullBarbs).fill(BARB_PX),
    ...Array<number>(counts.halfBarbs).fill(BARB_PX / 2),
  ];
  // A lone half barb sits a step in from the tail, so it is not read as a full one.
  if (offset === 0 && counts.fullBarbs === 0) offset = SPACING_PX;
  for (const length of lengths) {
    const base = along(tail, inward, offset);
    const end = along(along(base, side, length), inward, -length * 0.35);
    parts += `<line x1="${fmt(base.x)}" y1="${fmt(base.y)}" x2="${fmt(end.x)}" y2="${fmt(end.y)}"/>`;
    offset += SPACING_PX;
  }
  return parts;
}

/** One wind barb at an SVG point. */
export function windBarbSvg(
  at: Vector,
  { directionDeg, speedKt }: { directionDeg: number; speedKt: number },
  color: string,
): string {
  const counts = barbCounts(speedKt);
  const style = `stroke="${color}" stroke-width="1.6" fill="${color}"`;
  if (Math.round(speedKt / 5) * 5 < CALM_KT)
    return `<circle cx="${fmt(at.x)}" cy="${fmt(at.y)}" r="4" ${style} fill-opacity="0"/>`;
  const radians = (directionDeg * Math.PI) / 180;
  const toward = { x: Math.sin(radians), y: -Math.cos(radians) }; // screen y grows downward
  const tail = along(at, toward, SHAFT_PX);
  const inward = { x: -toward.x, y: -toward.y };
  const side = { x: -toward.y, y: toward.x }; // 90° clockwise on screen
  return (
    `<g ${style}><line x1="${fmt(at.x)}" y1="${fmt(at.y)}" x2="${fmt(tail.x)}" y2="${fmt(tail.y)}"/>` +
    `${feathers({ tail, inward, side }, counts)}</g>`
  );
}
