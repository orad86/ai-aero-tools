// Israeli domestic VFR: a CVFR corridor route, then a nav log for it (no key, no network).
//   find_cvfr_route → generate_nav_log
// Run: npx tsx --tsconfig examples/tsconfig.json examples/cvfr-route.ts
//
// The aircraft figures and the wind are example values: use your POH and the forecast.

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

interface RoutePoint {
  identifier: string;
  latitude: number;
  longitude: number;
}

async function main(): Promise<void> {
  // Herzliya to Haifa along the published CVFR reporting points.
  const route = await call("find_cvfr_route", { waypoints: ["LLHZ", "LLHA"] });
  console.log(`Route: ${String(route.routeString)} (${String(route.totalDistanceNm)} NM)`);

  const navLog = await call("generate_nav_log", {
    routePoints: (route.waypoints as RoutePoint[]).map(({ identifier, latitude, longitude }) => ({
      identifier,
      latitude,
      longitude,
    })),
    cruiseAltitudeFt: 1500,
    cruise: { tasKt: 100, fuelFlowPph: 45 },
    climb: { tasKt: 70, rateFpm: 600, fuelFlowPph: 55 },
    descent: { tasKt: 100, rateFpm: 500, fuelFlowPph: 35 },
    departureElevationFt: 40,
    destinationElevationFt: 28,
    winds: [{ altitudeFt: 2000, directionDeg: 270, speedKt: 12, temperatureC: 18 }],
    departureTimeUtc: "2026-12-21T08:00:00Z",
    fuelOnboardLbs: 150,
    reserves: { finalReserveMin: 45 },
  });
  const file = join(tmpdir(), "nav-log.html");
  writeFileSync(file, String(navLog.formattedHtml));
  console.log(`Nav log written to ${file}`);
  for (const note of (navLog.notes as string[] | undefined) ?? []) console.log(`  note: ${note}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
