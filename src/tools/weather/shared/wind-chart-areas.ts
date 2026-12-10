// Which wind/temperature chart shows a route: WAFC London's (Avinor, ippc.no) when every point is on
// it, otherwise the smallest NOAA AWC WAFS area that holds every point. Bounds are conservative:
// a point near an edge may pick a larger area, never one it is missing from.

export const AWC_WIND_AREAS = ["a", "b1", "c", "d", "e", "f", "g", "h", "i", "j", "m"] as const;
export type AwcWindArea = (typeof AWC_WIND_AREAS)[number];

export interface LatLon {
  latitude: number;
  longitude: number;
}

interface AreaBounds {
  name: string;
  latMin: number;
  latMax: number;
  /** Degrees east; lonMax above 180 marks an area across the antimeridian. */
  lonMin: number;
  lonMax: number;
  /** Polar-stereographic charts: bounds are a rough inner box, used only when no Mercator area fits. */
  isPolar: boolean;
}

/** AWC's area list (aviationweather.gov/fax), trimmed to what each chart visibly covers. */
export const AWC_WIND_AREA_BOUNDS: Readonly<Record<AwcWindArea, AreaBounds>> = {
  a: { name: "Americas", latMin: -50, latMax: 65, lonMin: -120, lonMax: -25, isPolar: false },
  b1: {
    name: "Americas-Africa",
    latMin: -40,
    latMax: 50,
    lonMin: -125,
    lonMax: 25,
    isPolar: false,
  },
  c: { name: "Europe-Africa", latMin: -45, latMax: 68, lonMin: -30, lonMax: 65, isPolar: false },
  d: { name: "Asia", latMin: -28, latMax: 65, lonMin: -15, lonMax: 133, isPolar: false },
  e: { name: "Asia-Australia", latMin: -47, latMax: 45, lonMin: 24, lonMax: 180, isPolar: false },
  f: { name: "Pacific", latMin: -45, latMax: 45, lonMin: 105, lonMax: 260, isPolar: false },
  m: { name: "Pacific", latMin: -10, latMax: 70, lonMin: 100, lonMax: 250, isPolar: false },
  g: { name: "Asia (polar)", latMin: 15, latMax: 85, lonMin: 30, lonMax: 130, isPolar: true },
  h: {
    name: "North Atlantic (polar)",
    latMin: 15,
    latMax: 85,
    lonMin: -100,
    lonMax: 20,
    isPolar: true,
  },
  i: {
    name: "North Pacific (polar)",
    latMin: 15,
    latMax: 85,
    lonMin: 160,
    lonMax: 250,
    isPolar: true,
  },
  j: { name: "South Pole", latMin: -90, latMax: -20, lonMin: -180, lonMax: 180, isPolar: true },
};

/**
 * WAFC London EUR/NAT chart footprint (latitude, longitude), traced inside the drawn area of the ippc.no
 * charts. It ends around Crete and Rhodes in the south-east: Cyprus and Israel are off the chart.
 */
const IPPC_FOOTPRINT: readonly (readonly [number, number])[] = [
  [72, -30],
  [72, 40],
  [55, 40],
  [40, 30],
  [34, 28],
  [31, 10],
  [30, -20],
  [40, -40],
  [60, -40],
];

/** Ray casting on latitude/longitude, which is close enough for a footprint this coarse. */
function isInsidePolygon(point: LatLon, polygon: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [latI, lonI] = polygon[i] ?? [0, 0];
    const [latJ, lonJ] = polygon[j] ?? [0, 0];
    const crosses = latI > point.latitude !== latJ > point.latitude;
    if (
      crosses &&
      point.longitude < ((lonJ - lonI) * (point.latitude - latI)) / (latJ - latI) + lonI
    ) {
      inside = !inside;
    }
  }
  return inside;
}

export function isOnIppcChart(points: readonly LatLon[]): boolean {
  return points.every((point) => isInsidePolygon(point, IPPC_FOOTPRINT));
}

function isInArea(point: LatLon, bounds: AreaBounds): boolean {
  if (point.latitude < bounds.latMin || point.latitude > bounds.latMax) return false;
  const longitude =
    bounds.lonMax > 180 && point.longitude < 0 ? point.longitude + 360 : point.longitude;
  return longitude >= bounds.lonMin && longitude <= bounds.lonMax;
}

const spanOf = (bounds: AreaBounds) =>
  (bounds.latMax - bounds.latMin) * (bounds.lonMax - bounds.lonMin);

/** The smallest AWC area holding every point (Mercator areas first), or null when none does. */
export function smallestAwcArea(points: readonly LatLon[]): AwcWindArea | null {
  const fitting = AWC_WIND_AREAS.filter((area) =>
    points.every((point) => isInArea(point, AWC_WIND_AREA_BOUNDS[area])),
  );
  const ranked = [...fitting].sort((first, second) => {
    const a = AWC_WIND_AREA_BOUNDS[first];
    const b = AWC_WIND_AREA_BOUNDS[second];
    return Number(a.isPolar) - Number(b.isPolar) || spanOf(a) - spanOf(b);
  });
  return ranked[0] ?? null;
}

export type WindChartSource =
  { source: "ippc"; reason: string } | { source: "awc"; area: AwcWindArea; reason: string };

/** The chart source for the points, or the caller's AWC area; throws when no area holds the points. */
export function chooseWindChartSource(
  points: readonly LatLon[],
  area: AwcWindArea | undefined,
): WindChartSource {
  if (area) return { source: "awc", area, reason: `AWC area ${area.toUpperCase()} as requested` };
  if (points.length === 0)
    throw new Error("Give routePoints or an AWC area (a, b1, c, d, e, f, g, h, i, j, m).");
  if (isOnIppcChart(points))
    return { source: "ippc", reason: "every point is on the WAFC London EUR/NAT chart (ippc.no)" };
  const awc = smallestAwcArea(points);
  if (!awc)
    throw new Error(
      "No single AWC wind chart area holds every point. Split the route, or give area (a, b1, c, d, e, f, g, h, i, j, m).",
    );
  const { name } = AWC_WIND_AREA_BOUNDS[awc];
  return {
    source: "awc",
    area: awc,
    reason: `AWC area ${awc.toUpperCase()} (${name}): the smallest chart holding every point; the WAFC London chart does not cover them all`,
  };
}

/** The published level nearest `flightLevel` (the lower one on a tie). */
export function nearestLevel(levels: readonly number[], flightLevel: number): number {
  return levels.reduce(
    (best, level) => (Math.abs(level - flightLevel) < Math.abs(best - flightLevel) ? level : best),
    levels[0] ?? flightLevel,
  );
}
