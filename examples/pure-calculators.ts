// Flight-planning calculators: no key, no network. Every input is given, nothing is looked up.
// Run: npx tsx --tsconfig examples/tsconfig.json examples/pure-calculators.ts

import { handlers, setLogLevel } from "ai-aero-tools";

setLogLevel("warn");

/** Calls one tool and stops on failure, printing the tool's own error. */
async function call(name: string, args: Record<string, unknown>) {
  const result = await handlers[name]?.(args);
  if (!result?.success) throw new Error(`${name}: ${String(result?.error ?? "unknown tool")}`);
  return result.data;
}

async function main(): Promise<void> {
  // Heading and ground speed for a course of 090 with a north wind.
  const wind = await call("calculate_e6b", {
    calculation: "wind_correction",
    trueCourseDeg: 90,
    tasKt: 120,
    windDirectionDeg: 360,
    windSpeedKt: 20,
  });
  console.log("Wind correction:", wind.explanation);

  // Climb, cruise and descent fuel for a 185 NM trip at 9,000 ft.
  const fuel = await call("calculate_fuel_profile", {
    routeDistanceNm: 185,
    cruiseAltitudeFt: 9000,
    departureElevationFt: 135,
    destinationElevationFt: 8,
    performance: {
      climbRateFpm: 700,
      climbSpeedKt: 90,
      climbFuelFlowPph: 90,
      cruiseSpeedKt: 140,
      cruiseFuelFlowPph: 60,
      descentRateFpm: 500,
      descentSpeedKt: 150,
      descentFuelFlowPph: 40,
    },
  });
  console.log("Fuel profile:", fuel.explanation);

  // Point of no return over the sea, LLBG to LCLK.
  const pnr = await call("calculate_pnr", {
    routePoints: [
      { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
      { latitude: 34.875, longitude: 33.6249, identifier: "LCLK" },
    ],
    groundSpeedOutboundKt: 120,
    groundSpeedInboundKt: 100,
    fuelOnboardLbs: 120,
    fuelFlowOutboundPph: 50,
    fuelFlowInboundPph: 50,
    reserveFuelLbs: 45,
  });
  console.log("Point of no return:", pnr.explanation);

  // Sunrise, sunset and civil twilight (NOAA solar algorithm, computed locally).
  const sun = await call("get_sunrise_sunset", {
    latitude: 32.0114,
    longitude: 34.8867,
    date: "2026-12-21",
  });
  console.log("Sun at LLBG:", sun);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
