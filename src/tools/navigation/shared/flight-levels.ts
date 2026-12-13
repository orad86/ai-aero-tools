// Cruising levels as ICAO Item 15 writes them: F350 (flight level), A045 (altitude, hundreds of
// feet), S1130 (metric level, tens of metres), M0840 (metric altitude, tens of metres).
//
// China flies metric levels, and each one is published with the feet it is flown at (AIP China
// ENR 1.7; 8900-12500 m are the RVSM levels): 11300 m is FL371, not 37,073 ft. Metric values not in
// the table are converted exactly.

const FEET_PER_METRE = 1 / 0.3048;

/** China metric levels, metres → feet flown (AIP China ENR 1.7). */
const CHINA_METRIC_LEVELS_FT: Readonly<Record<number, number>> = {
  600: 2000,
  900: 3000,
  1200: 3900,
  1500: 4900,
  1800: 5900,
  2100: 6900,
  2400: 7900,
  2700: 8900,
  3000: 9800,
  3300: 10800,
  3600: 11800,
  3900: 12800,
  4200: 13800,
  4500: 14800,
  4800: 15700,
  5100: 16700,
  5400: 17700,
  5700: 18700,
  6000: 19700,
  6300: 20700,
  6600: 21700,
  6900: 22600,
  7200: 23600,
  7500: 24600,
  7800: 25600,
  8100: 26600,
  8400: 27600,
  8900: 29100,
  9200: 30100,
  9500: 31100,
  9800: 32100,
  10100: 33100,
  10400: 34100,
  10700: 35100,
  11000: 36100,
  11300: 37100,
  11600: 38100,
  11900: 39100,
  12200: 40100,
  12500: 41100,
  13100: 43000,
  13700: 44900,
  14300: 46900,
  14900: 48900,
};

/** Feet flown at a metric level: the China table's value, else the exact conversion. */
export function metricLevelFt(metres: number): number {
  return CHINA_METRIC_LEVELS_FT[metres] ?? Math.round(metres * FEET_PER_METRE);
}

/** Feet for an Item 15 cruising level (F350, A045, S1130, M0840), or null when it is not one. */
export function cruiseLevelFt(level: string | undefined): number | null {
  const match = /^([FASM])(\d{3,4})$/.exec(level?.trim().toUpperCase() ?? "");
  if (!match) return null;
  const value = Number(match[2]);
  return match[1] === "F" || match[1] === "A" ? value * 100 : metricLevelFt(value * 10);
}
