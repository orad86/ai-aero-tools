// The free check: briefs every flight with the tools alone, no model, and grades it.
// Reads live sources. Run: npm run bench:briefing:check

import { setLogLevel } from "../../src/index";
import { callTool, describeExpected } from "../check";
import type { Position, ToolCaller } from "../types";
import { readBriefingKey, type BriefingKey } from "./answer-key";
import { FLIGHTS, takeoffAfter, type Flight, type Item } from "./flights";
import { gradeBriefing } from "./grade";

interface Weather {
  metar: {
    altimeterHpa: number;
    flightCategory: string;
    directionDeg: number | null;
    speedKt: number;
  } | null;
  taf: {
    periods: {
      fromUtc: string;
      toUtc: string;
      changeIndicator: string | null;
      probabilityPct: number | null;
      speedKt: number | null;
    }[];
  } | null;
}

const point = ([latitude, longitude]: Position) => ({ latitude, longitude });
const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** A briefing made from the package's tools and the arithmetic a model would do on top. */
export async function briefWithTools(
  flight: Flight,
  takeoff: Date,
  call: ToolCaller,
): Promise<Partial<Record<Item, unknown>>> {
  const { from, to, alternate, tasKt, flightLevel, fuelFlowPph } = flight;
  const track = [point(flight.fromPosition), point(flight.toPosition)];
  const weatherAt = async (icao: string) =>
    (await call("get_metar_taf", { icao })) as unknown as Weather;
  const [departure, destination, other, airport, chart, pet] = await Promise.all([
    weatherAt(from),
    weatherAt(to),
    weatherAt(alternate),
    call("get_airport", { icao: to }),
    call("analyze_sigwx_charts", {
      routePoints: track,
      chartArea: "auto",
      sigmetRadiusNm: 0,
      includeImage: false,
    }).catch(() => null),
    call("calculate_pet", {
      routePoints: track,
      groundSpeedOutboundKt: tasKt,
      groundSpeedInboundKt: tasKt,
    }),
  ]);
  const midpoint = pet.position as { latitude: number; longitude: number };
  const winds = await call("get_winds_aloft", {
    points: [midpoint],
    flightLevel,
    timeUtc: takeoff.toISOString(),
  });
  const [wind] = winds.points as { windDirectionDeg: number; windSpeedKt: number }[];
  const onward = await call("generate_nav_log", {
    routePoints: [
      { identifier: "MID", ...midpoint },
      { identifier: to, ...track[1] },
    ],
    cruiseAltitudeFt: flightLevel * 100,
    cruise: { tasKt, fuelFlowPph },
    winds: [
      {
        altitudeFt: flightLevel * 100,
        directionDeg: wind?.windDirectionDeg,
        speedKt: wind?.windSpeedKt,
      },
    ],
  });
  // The nav log counts a tailwind as positive.
  const headwind = -((onward.legs as { windComponentKt: number }[])[0]?.windComponentKt ?? NaN);
  const distance = pet.totalDistanceNm as number;
  const minutes = (distance / (tasKt - headwind)) * 60;
  const arrival = new Date(takeoff.getTime() + minutes * 60_000);

  const date = arrival.toISOString().slice(0, 10);
  const sun = await call("get_sunrise_sunset", { ...track[1], date });
  const day = 86_400_000;
  const since = (event: unknown) =>
    (((arrival.getTime() - Date.parse(event as string)) % day) + day) % day;
  const period = destination.taf?.periods
    .filter((p) => p.changeIndicator !== "TEMPO" && !p.probabilityPct && p.speedKt !== null)
    .filter((p) => Date.parse(p.fromUtc) <= arrival.getTime())
    .pop();
  const crosswind = ({ directionDeg, speedKt }: NonNullable<Weather["metar"]>) => {
    if (speedKt === 0) return 0;
    if (directionDeg === null) return "UNKNOWN";
    return speedKt * Math.abs(Math.sin(rad(directionDeg - flight.runwayTrueDeg)));
  };
  return {
    ...(chart
      ? {
          sigmetOnRoute: (chart.sigmets as unknown[]).length > 0 ? "YES" : "NO",
          sigwxChart: (chart.chart as { url: string }).url,
        }
      : { sigmetOnRoute: "UNKNOWN", sigwxChart: "UNKNOWN" }),
    departureQnhHpa: departure.metar?.altimeterHpa ?? "UNKNOWN",
    destinationCategory: destination.metar?.flightCategory ?? "UNKNOWN",
    alternateCategory: other.metar?.flightCategory ?? "UNKNOWN",
    destinationCrosswindKt: destination.metar ? crosswind(destination.metar) : "UNKNOWN",
    arrivalWindKt: period?.speedKt ?? "UNKNOWN",
    headwindKt: headwind,
    distanceNm: distance,
    flightTimeMin: minutes,
    fuelLb: ((minutes + 45) / 60) * fuelFlowPph,
    arrivalLight: since(sun.sunriseUtc) < since(sun.sunsetUtc) ? "DAY" : "NIGHT",
    longestRunwayFt: Math.max(
      ...(airport.runways as { lengthFt: number }[]).map((r) => r.lengthFt),
    ),
  };
}

function describeKey(key: BriefingKey, item: Item): string {
  const expected = key[item];
  if (!expected) return "not graded";
  return expected.kind === "chart" ? expected.charts.join(" or ") : describeExpected(expected);
}

async function checkFlight(flight: Flight): Promise<boolean> {
  const takeoff = takeoffAfter(new Date());
  const key = await readBriefingKey(flight, takeoff);
  const answers = await briefWithTools(flight, takeoff, callTool);
  const outcomes = await gradeBriefing(answers, key, key);
  const lines = (Object.keys(key) as Item[]).map(
    (item) =>
      `  ${(outcomes[item] ?? "-").padEnd(10)}${item}: tools ${String(answers[item])}, key ${describeKey(key, item)}`,
  );
  console.log([flight.id, ...lines].join("\n"));
  return Object.values(outcomes).every((outcome) => outcome === "correct");
}

async function main(): Promise<void> {
  setLogLevel("error");
  const flights = FLIGHTS.filter(({ id }) => id.startsWith(process.argv[2] ?? ""));
  const results: boolean[] = [];
  // Two at a time: aviationweather.gov answers HTTP 429 to more.
  const worker = async (): Promise<void> => {
    for (let flight = flights.shift(); flight; flight = flights.shift())
      results.push(
        await checkFlight(flight).catch((error: unknown) => {
          console.log(`${flight.id}\n  failed: ${String(error)}`);
          return false;
        }),
      );
  };
  await Promise.all([worker(), worker()]);
  console.log(`${String(results.filter(Boolean).length)}/${String(results.length)} agree in full`);
  if (results.includes(false)) process.exitCode = 1;
}

if (require.main === module) void main();
