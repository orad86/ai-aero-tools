// The scoreboard: the numbers the roadmap states, measured and written to one JSON file.
// Offline and free: bundled data and find_enroute_route only, no model and no network.
// Run: npm run bench:scoreboard -- [--out <file>] [--pairs <file>]
// Exit code: 0 when every figure was measured, 2 when at least one is null.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parseArgs } from "node:util";

import { z } from "zod";

import { version as packageVersion } from "../package.json";
import { setLogLevel } from "../src/index";
import {
  BUILT_IN_MODELS,
  BUILT_IN_PROFILES,
  isVerifiedModel,
} from "../src/tools/aircraft/calculate-weight-balance/profiles";
import type { EnrouteRouteResult } from "../src/tools/navigation/find-enroute-route";
import { distanceNm } from "../src/utils/geodesy";
import { callTool } from "./check";

export interface Figure {
  /** The measured number, or null when it could not be measured. */
  value: number | null;
  /** What the number counts. */
  meaning: string;
  /** The check or the data file the number comes from. */
  source: string;
  /** Why the value is null, or what the count is made of. */
  note: string | null;
}

export const FIGURE_IDS = [
  "routePairsTested",
  "routePairsWithoutAirwayRoute",
  "routePairsOver25PercentLonger",
  "airportsMissing",
  "weightBalanceVerifiedProfiles",
  "weightBalanceTypicalProfiles",
] as const;
export type FigureId = (typeof FIGURE_IDS)[number];

export interface Scoreboard {
  /** When the figures were measured, from the clock (ISO 8601, UTC). */
  generatedAtUtc: string;
  packageVersion: string;
  figures: Record<FigureId, Figure>;
}

/** Exit code when at least one figure could not be measured (1 is a crash or a bad option). */
export const EXIT_UNMEASURED = 2;

const ROOT = join(__dirname, "..");
const OUT_FILE = join(__dirname, "scoreboard.json");
/** The airport pairs to route: a JSON array of { "from": "EFHK", "to": "ESSA" }. */
export const ROUTE_PAIRS_FILE = join(__dirname, "scoreboard-pairs.json");

/** The figure's own definition: a route "more than 25% longer than the direct distance". */
const LONG_ROUTE_RATIO = 1.25;

const routePairsSchema = z
  .array(z.object({ from: z.string().min(1), to: z.string().min(1) }))
  .min(1);
type RoutePair = z.infer<typeof routePairsSchema>[number];

type RouteFigureId =
  "routePairsTested" | "routePairsWithoutAirwayRoute" | "routePairsOver25PercentLonger";

const ROUTE_MEANINGS: Record<RouteFigureId, string> = {
  routePairsTested: "Airport pairs routed with find_enroute_route, with no option but the two ends",
  routePairsWithoutAirwayRoute:
    "Pairs that no airway route connects: the tool flies a gap direct (isDirectFallback)",
  routePairsOver25PercentLonger:
    "Pairs with an airway route whose totalDistanceNm is more than 25% over the great circle between the two ends",
};

/** Routes every pair once. A pair the tool rejects stops the count: the list needs correcting. */
async function countRoutes(pairs: readonly RoutePair[]): Promise<Record<RouteFigureId, number>> {
  let withoutAirwayRoute = 0;
  let longer = 0;
  for (const { from, to } of pairs) {
    const route = (await callTool("find_enroute_route", { waypoints: [from, to] }).catch(
      (error: unknown) => {
        throw new Error(
          `${from} to ${to}: ${error instanceof Error ? error.message : String(error)}`,
        );
      },
    )) as unknown as EnrouteRouteResult;
    const [first, last] = [route.waypoints[0], route.waypoints[route.waypoints.length - 1]];
    if (!first || !last) throw new Error(`${from} to ${to}: the route has no points`);
    if (route.isDirectFallback) withoutAirwayRoute += 1;
    else if (route.totalDistanceNm > LONG_ROUTE_RATIO * distanceNm(first, last)) longer += 1;
  }
  return {
    routePairsTested: pairs.length,
    routePairsWithoutAirwayRoute: withoutAirwayRoute,
    routePairsOver25PercentLonger: longer,
  };
}

async function routeFigures(pairsFile: string): Promise<Record<RouteFigureId, Figure>> {
  const inRepository = relative(ROOT, pairsFile);
  const file = inRepository.startsWith("..") ? pairsFile : inRepository;
  const figures = (values: Record<RouteFigureId, number> | null, note: string | null) => {
    const figure = (id: RouteFigureId): Figure => ({
      value: values ? values[id] : null,
      meaning: ROUTE_MEANINGS[id],
      source: `find_enroute_route (bundled airway graph) over the airport pairs in ${file}`,
      note,
    });
    return {
      routePairsTested: figure("routePairsTested"),
      routePairsWithoutAirwayRoute: figure("routePairsWithoutAirwayRoute"),
      routePairsOver25PercentLonger: figure("routePairsOver25PercentLonger"),
    };
  };
  if (!existsSync(pairsFile))
    return figures(null, `Not measured: ${file} does not exist, so there are no pairs to route.`);
  try {
    const pairs = routePairsSchema.safeParse(JSON.parse(readFileSync(pairsFile, "utf8")));
    if (!pairs.success)
      throw new Error('Expected a JSON array of pairs such as { "from": "EFHK", "to": "ESSA" }.');
    return figures(await countRoutes(pairs.data), null);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return figures(null, `Not measured: ${file} could not be routed in full. ${reason}`);
  }
}

/** Counts profiles, not names: C172 and C172S are one profile under two names. */
function weightBalanceFigures(): Pick<
  Record<FigureId, Figure>,
  "weightBalanceVerifiedProfiles" | "weightBalanceTypicalProfiles"
> {
  const nameOf = new Map<unknown, { name: string; isVerified: boolean }>();
  for (const model of BUILT_IN_MODELS) {
    const profile = BUILT_IN_PROFILES[model];
    if (!nameOf.has(profile))
      nameOf.set(profile, { name: model, isVerified: isVerifiedModel(model) });
  }
  const figure = (isVerified: boolean, meaning: string): Figure => {
    const names = [...nameOf.values()]
      .filter((p) => p.isVerified === isVerified)
      .map((p) => p.name);
    return {
      value: names.length,
      meaning,
      source:
        "src/tools/aircraft/calculate-weight-balance/profiles.ts (BUILT_IN_PROFILES, isVerifiedModel)",
      note: `Profiles: ${names.join(", ")}.`,
    };
  };
  return {
    weightBalanceVerifiedProfiles: figure(
      true,
      "Built-in weight and balance profiles whose figures come from a cited handbook or data sheet",
    ),
    weightBalanceTypicalProfiles: figure(
      false,
      "Built-in weight and balance profiles with typical figures, labelled as unverified",
    ),
  };
}

const AIRPORTS_MISSING: Figure = {
  value: null,
  meaning: "Airports that the bundled airport list (src/data/airports.ts) lacks",
  source: "None yet: no check in the repository compares the bundled list with a complete one",
  note:
    "Not measured: the count needs a complete airport list to compare with, such as OurAirports' " +
    "airports.csv (a download, so not available offline), and a rule for which of its entries count.",
};

/** Measures every figure. Nothing here reads the network or starts a model. */
export async function buildScoreboard(
  options: { now?: Date; pairsFile?: string } = {},
): Promise<Scoreboard> {
  const { now = new Date(), pairsFile = ROUTE_PAIRS_FILE } = options;
  const routes = await routeFigures(pairsFile);
  const weightBalance = weightBalanceFigures();
  return {
    generatedAtUtc: now.toISOString(),
    packageVersion,
    figures: {
      routePairsTested: routes.routePairsTested,
      routePairsWithoutAirwayRoute: routes.routePairsWithoutAirwayRoute,
      routePairsOver25PercentLonger: routes.routePairsOver25PercentLonger,
      airportsMissing: AIRPORTS_MISSING,
      weightBalanceVerifiedProfiles: weightBalance.weightBalanceVerifiedProfiles,
      weightBalanceTypicalProfiles: weightBalance.weightBalanceTypicalProfiles,
    },
  };
}

/** 0 when every figure has a value, EXIT_UNMEASURED when at least one is null. */
export function exitCodeFor(scoreboard: Scoreboard): number {
  return Object.values(scoreboard.figures).some((figure) => figure.value === null)
    ? EXIT_UNMEASURED
    : 0;
}

/** Writes the scoreboard and returns the exit code. */
export async function run(argv: readonly string[]): Promise<number> {
  const { values } = parseArgs({
    args: [...argv],
    options: { out: { type: "string" }, pairs: { type: "string" } },
  });
  setLogLevel("error");
  const scoreboard = await buildScoreboard({ pairsFile: values.pairs });
  const out = values.out ?? OUT_FILE;
  writeFileSync(out, `${JSON.stringify(scoreboard, null, 2)}\n`);
  for (const [id, { value, note }] of Object.entries(scoreboard.figures))
    console.log(`${id.padEnd(32)}${value === null ? `null  ${note ?? ""}` : String(value)}`);
  console.log(`Written to ${out}`);
  return exitCodeFor(scoreboard);
}

if (require.main === module)
  void run(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
