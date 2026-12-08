// ═══════════════════════════════════════════════════════════════
// METAR text parsing helpers
// ═══════════════════════════════════════════════════════════════
// Extracts ceiling and visibility from a raw METAR string.

function parseFraction(str: string): number {
  const parts = str.trim().split(/\s+/);
  if (parts.length === 2) {
    const whole = parseInt(parts[0], 10);
    const [num, den] = parts[1].split("/").map(Number);
    return whole + num / den;
  }
  if (str.includes("/")) {
    const [num, den] = str.split("/").map(Number);
    return num / den;
  }
  return parseFloat(str);
}

/**
 * Extract ceiling (ft AGL) and visibility (statute miles) from a raw METAR string.
 *
 * - **Ceiling** is the lowest BKN/OVC layer, or VV (vertical visibility) when
 *   reported. Returns `undefined` if no ceiling is present (clear / FEW / SCT).
 * - **Visibility** handles both US SM format (`10SM`, `1 1/2SM`, `P6SM`) and
 *   ICAO 4-digit meters (`9999`, `4000`). Converts meters to SM. `9999` → 10 SM.
 *   Returns `undefined` if no recognized visibility token is found.
 */
export function parseMetarWeather(rawMetar: string): { ceiling?: number; visibility?: number } {
  // Ceiling: lowest BKN or OVC layer, or VV
  const cloudPattern = /\b(BKN|OVC)(\d{3})\b/g;
  let ceiling: number | undefined;
  let match;
  while ((match = cloudPattern.exec(rawMetar)) !== null) {
    const height = parseInt(match[2], 10) * 100;
    if (ceiling === undefined || height < ceiling) ceiling = height;
  }
  const vvMatch = rawMetar.match(/\bVV(\d{3})\b/);
  if (vvMatch) {
    const vvHeight = parseInt(vvMatch[1], 10) * 100;
    if (ceiling === undefined || vvHeight < ceiling) ceiling = vvHeight;
  }

  // Visibility: US SM format or ICAO meters
  let visibility: number | undefined;
  const smMatch = rawMetar.match(/\b(P)?(\d+(?:\s+\d+\/\d+)?|\d+\/\d+)SM\b/);
  if (smMatch) {
    visibility = smMatch[1] === "P" ? 10 : parseFraction(smMatch[2]);
  } else {
    // ICAO 4-digit meters (avoid matching altimeter, time, etc.)
    const mMatch = rawMetar.match(/\s(\d{4})\s/);
    if (mMatch) {
      const meters = parseInt(mMatch[1], 10);
      visibility = meters >= 9999 ? 10 : Math.round((meters / 1609) * 10) / 10;
    }
  }
  return { ceiling, visibility };
}
