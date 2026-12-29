// Builds src/data/us-fixes.json: every fix the FAA publishes (enroute, terminal, approach and VFR
// waypoints), which the bundled waypoint snapshot almost entirely lacks.
//
// Source: FAA NASR 28-day subscription, FIX_BASE.csv from the FIX CSV download (public domain):
//   https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/
//
// Usage: npx tsx scripts/build-us-fixes.ts --nasr <dir with FIX_BASE.csv>
//
// Output: { meta, fixes: { "<ICAO region> <country>": { "<identifier>": [lat, lon] } } }, 5 decimals
// (about 1 m). The cycle comes from the file's own EFF_DATE.

import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { argument, readCsv } from "./nasr-csv";

const OUTPUT = resolve(__dirname, "../src/data/us-fixes.json");

const round = (value: number) => Math.round(value * 1e5) / 1e5;

function main(): void {
  const rows = readCsv(join(argument("nasr"), "FIX_BASE.csv"));
  const cycle = (rows[0]?.EFF_DATE ?? "").replace(/\//g, "-");
  const fixes: Record<string, Record<string, [number, number]>> = {};
  for (const row of rows) {
    const { FIX_ID: id, LAT_DECIMAL: latitude, LONG_DECIMAL: longitude } = row;
    if (!id || !latitude || !longitude) throw new Error(`Incomplete row: ${JSON.stringify(row)}`);
    const group = (fixes[`${row.ICAO_REGION_CODE ?? ""} ${row.COUNTRY_CODE ?? ""}`] ??= {});
    if (group[id]) throw new Error(`${id} appears twice in one region`);
    group[id] = [round(Number(latitude)), round(Number(longitude))];
  }
  const meta = { cycle, source: "FAA NASR 28-day subscription (public domain): FIX_BASE.csv" };
  writeFileSync(OUTPUT, `${JSON.stringify({ meta, fixes })}\n`);
  console.log(`us-fixes.json: ${String(rows.length)} fixes, cycle ${cycle}`);
}

main();
