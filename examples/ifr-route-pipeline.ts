// An IFR route chained through four tools, from bundled data only (no key, no network):
//   find_airway_exit_fixes → find_airway_entry_fixes → find_enroute_route → render_route_map
// Run: npx tsx --tsconfig examples/tsconfig.json examples/ifr-route-pipeline.ts
//
// The airway data is a frozen snapshot: check every route against current charts.
// Published SIDs and STARs are not in the data; ATC assigns them.

import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { handlers, setLogLevel } from "ai-aero-tools";

setLogLevel("warn");

async function call(name: string, args: Record<string, unknown>) {
  const result = await handlers[name]?.(args);
  if (!result?.success) throw new Error(`${name}: ${String(result?.error ?? "unknown tool")}`);
  return result.data;
}

interface Fix {
  fix: string;
  distanceNm: number;
  airways: string[];
}
interface RoutePoint {
  identifier: string;
  latitude: number;
  longitude: number;
}

async function main(): Promise<void> {
  const [departureIcao, destinationIcao] = ["LCLK", "LGAV"];

  // 1. Where to join and leave the airways.
  const exits = await call("find_airway_exit_fixes", { departureIcao, destinationIcao });
  const entries = await call("find_airway_entry_fixes", { destinationIcao, departureIcao });
  const exit = (exits.fixes as Fix[])[0];
  const entry = (entries.fixes as Fix[])[0];
  if (!exit || !entry) throw new Error("No airway fix near one of the airports.");
  console.log(`Exit ${exit.fix} (${exit.airways.join(", ")}), entry ${entry.fix}`);

  // 2. The shortest airway route through those fixes, at FL380.
  const route = await call("find_enroute_route", {
    waypoints: [departureIcao, exit.fix, entry.fix, destinationIcao],
    cruiseAltitudeFt: 38000,
  });
  console.log(`Route: ${String(route.routeString)} (${String(route.totalDistanceNm)} NM)`);
  for (const note of route.notes as string[]) console.log(`  note: ${note}`);

  // 3. A map of it. includeBasemap: false keeps the example offline.
  const map = await call("render_route_map", {
    title: `${departureIcao} to ${destinationIcao}`,
    routePoints: (route.waypoints as RoutePoint[]).map(({ identifier, latitude, longitude }) => ({
      identifier,
      latitude,
      longitude,
    })),
    includeBasemap: false,
  });
  const file = join(tmpdir(), "route-map.html");
  writeFileSync(file, String(map.html));
  console.log(`Map written to ${file}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
