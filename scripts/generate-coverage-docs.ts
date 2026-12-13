// Writes docs/coverage.md: what the MCP covers (aircraft types, regions, airports by country, tools
// and datasets), generated from the data the tools read. `npm run docs:coverage` writes it;
// `npm run docs:coverage -- --check` fails if it is out of date.
// The model names come from scripts/coverage-aliases.ts (an FAA snapshot) and the per-tool scope from
// scripts/coverage-tool-scope.ts (hand-kept); nothing here fetches anything.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { format, resolveConfig } from "prettier";

import { TYPICAL_CRUISE_FUEL_FLOW_PPH } from "../src/data/aircraft-profiles";
import { CVFR_GRAPH_META } from "../src/data/cvfr-graph-il";
import { DATASETS } from "../src/data/data-meta";
import {
  loadAirports,
  loadAirwayGraph,
  loadRunwayLengths,
  loadWaypoints,
} from "../src/data/loaders";
import { EUROCONTROL_FUEL_FLOW_PPH } from "../src/data/typical-fuel-flow";
import { VFR_WAYPOINTS_IL } from "../src/data/vfr-waypoints-il";
import {
  BUILT_IN_MODELS,
  BUILT_IN_PROFILES,
} from "../src/tools/aircraft/calculate-weight-balance/profiles";
import type { AircraftProfile } from "../src/tools/aircraft/calculate-weight-balance/schema";
import { typicalCruiseFuelFlow } from "../src/tools/aircraft/typical-performance";
import { isDefinedTool } from "../src/tools/define-tool";
import { PUBLIC_TOOL_DOMAINS } from "../src/tools/index";
import { countryAt, countryName, loadCountries } from "../src/utils/countries";
import { FAA_MODEL_NAMES, FAA_ORDER } from "./coverage-aliases";
import { TOOL_SCOPE } from "./coverage-tool-scope";

const ROOT = join(__dirname, "..");
const OUTPUT = join(ROOT, "docs/coverage.md");
const FAA_DATABASE = join(ROOT, "src/data/faa-aircraft-database.json");
const FUEL_FLOW_SOURCE = join(ROOT, "src/data/typical-fuel-flow.ts");
const SUPPLEMENT = join(ROOT, "src/data/airway-supplement.json");
/** Built-in W&B model names that are not ICAO designators: they are shown under their designator. */
const WB_MODEL_NAMES = new Set(["C152-LR", "C172S", "C182T", "PA-28-181"]);

interface FaaRecord {
  manufacturer: string;
  model: string;
}

/** A Markdown table cell: no pipes, no line breaks. */
const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
const code = (text: string) => `\`${text.replace(/\|/g, "\\|")}\``;
/** A table Prettier leaves as written: its column padding would make every row as wide as the longest. */
const table = (header: string[], rows: string[][]) =>
  [
    "<!-- prettier-ignore -->",
    `| ${header.join(" | ")} |`,
    `|${header.map(() => "---").join("|")}|`,
    ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
  ].join("\n");
const count = (value: number) => value.toLocaleString("en-US");
const day = (iso: string) => iso.slice(0, 10);

// ---------------------------------------------------------------- aircraft types

/** "BAE-125-700, 2500 NM stage" for a EUROCONTROL jet: the comment after its figure in the source. */
function fuelFlowBases(): Map<string, string> {
  const bases = new Map<string, string>();
  for (const line of readFileSync(FUEL_FLOW_SOURCE, "utf8").split("\n")) {
    const match = /^\s+([A-Z0-9]+): \d+, \/\/ (.+)$/.exec(line);
    if (match?.[1] && match[2]) bases.set(match[1], match[2]);
  }
  return bases;
}

/** How a built-in W&B profile stands, read from the profile itself. */
function weightBalanceStatus(type: string): string {
  const profiles = BUILT_IN_PROFILES as Record<string, AircraftProfile | undefined>;
  const profile = profiles[type];
  if (!profile) return "none: pass your own profile";
  // Other names that give the same profile (C172 -> C172S) or a variant of it (C152 -> C152-LR).
  const names = BUILT_IN_MODELS.filter(
    (name) => name !== type && (profiles[name] === profile || name.startsWith(`${type}-`)),
  );
  const also = names.length > 0 ? ` (also ${names.join(", ")})` : "";
  if (!profile.cgEnvelope) return `weights only, no CG envelope${also}`;
  const isTypical = /not verified/i.test(profile.source ?? "");
  return `${isTypical ? "typical, unverified" : "verified (POH / TCDS)"}${also}`;
}

function fuelFlowCells(type: string, bases: Map<string, string>): [string, string] {
  const flow = typicalCruiseFuelFlow(type);
  if (!flow) return ["", ""];
  const isJet = type in EUROCONTROL_FUEL_FLOW_PPH;
  const basis = isJet
    ? `EUROCONTROL, ${bases.get(type) ?? "3000 NM stage"}`
    : "original ai-aero-tools reference table";
  return [count(flow.pph), basis];
}

/** Types with a W&B profile or a typical fuel flow: the full rows. */
function fullTypeRows(faa: Record<string, FaaRecord>) {
  const types = new Set<string>([
    ...BUILT_IN_MODELS.filter((name) => !WB_MODEL_NAMES.has(name)),
    ...Object.keys(EUROCONTROL_FUEL_FLOW_PPH),
    ...Object.keys(TYPICAL_CRUISE_FUEL_FLOW_PPH),
  ]);
  const bases = fuelFlowBases();
  const rows = [...types].sort().map((type) => {
    const record = faa[type];
    const names = FAA_MODEL_NAMES[type]?.join(", ") ?? "";
    const [flow, basis] = fuelFlowCells(type, bases);
    return [
      code(type),
      record ? `${record.manufacturer} ${record.model}` : "no FAA record",
      names,
      weightBalanceStatus(type),
      flow,
      basis,
    ];
  });
  return { types, rows };
}

function aircraftSection(): string {
  const faa = JSON.parse(readFileSync(FAA_DATABASE, "utf8")) as Record<string, FaaRecord>;
  const { types, rows } = fullTypeRows(faa);
  const faaOnly = Object.keys(faa)
    .filter((type) => !types.has(type))
    .sort();
  const header = [
    "ICAO type",
    "FAA record",
    `Also listed by the FAA (${FAA_ORDER.edition})`,
    "Built-in W&B profile",
    "Typical cruise fuel flow, pph",
    "Fuel-flow basis",
  ];
  return `## Aircraft types

**Looking for a type?** Search this page for its ICAO designator (\`H25B\`) or for a model name the FAA lists. Names are the FAA's own: a marketing name the order does not list (for example "800XP") is not here, and \`get_aircraft_performance\` will not find it either. Its name search needs every word of the query in the designator, manufacturer or model of an FAA record.

What the tools know about a type, and where it comes from:

- **FAA characteristics** (\`get_aircraft_performance\`): ${count(Object.keys(faa).length)} types in the bundled FAA Aircraft Characteristics Database: engines, approach category and speed, dimensions, maximum takeoff and landing weight, wake category. No cruise performance.
- **Weight and balance** (\`calculate_weight_balance\`): a built-in profile for the types below, or your own profile for any aircraft. **Verified** profiles come from the handbook or type-certificate data sheet cited in the profile. **Typical** profiles are the original ai-aero-tools values, not checked against the POH or AFM: the tool flags them and tells you to give the aircraft's own empty weight and arm.
- **Typical cruise fuel flow** (\`get_aircraft_performance\`, \`generate_flight_briefing\`): used when you give none. Jets come from EUROCONTROL's climb-cruise-descent fuel for a long stage (EMEP/EEA Guidebook 2023 aviation calculator, © EUROCONTROL 2023); the basis column names the aircraft and stage EUROCONTROL used, which is **not always your variant**. Propeller types and the G550 come from the original reference table. These are typical figures, not the AFM.
- **Takeoff and landing distances:** no tool calculates them. \`get_aircraft_performance\` passes on API Ninjas' takeoff and landing ground run, with cruise speed, range and ceiling, when \`API_NINJAS_KEY\` is set and API Ninjas lists the type. That is a live lookup, so it is not listed per type here.
- **Everything else** (speeds, climb and descent, reserves) is an input to the tool you call. The briefing uses the original climb and descent defaults when you give none, and says so.

### Types with a W&B profile or a typical fuel flow (${count(rows.length)})

${table(header, rows)}

### Types with FAA characteristics only (${count(faaOnly.length)})

\`get_aircraft_performance\` answers for these designators. They have no built-in W&B profile and no typical fuel flow, so a briefing for one of them asks you for the aircraft's own figures.

${faaOnly.map(code).join(" ")}
`;
}

// ---------------------------------------------------------------- regions and routing

async function routingSection(): Promise<string> {
  const [graph, waypoints, airports, runways] = await Promise.all([
    loadAirwayGraph(),
    loadWaypoints(),
    loadAirports(),
    loadRunwayLengths(),
  ]);
  const supplement = JSON.parse(readFileSync(SUPPLEMENT, "utf8")) as {
    meta: { cycle: string };
    points: Record<string, unknown>;
    segments: unknown[];
  };
  const rows = [
    [
      "Airway graph",
      "Fixes worldwide; most complete for ICAO regions L (Europe), O (Middle East) and H (North Africa); also Asia",
      `${count(Object.keys(graph.coords).length)} fixes, snapshot ${day(DATASETS.airwayGraph.builtAt)}, **frozen** (airac.net is discontinued)`,
    ],
    [
      "Airway supplement",
      "US airways with altitude limits and North American Routes; North Atlantic entry, exit and landfall points; UK and Irish free-route airspace",
      `${count(supplement.segments.length)} airway segments, ${count(Object.keys(supplement.points).length)} points, AIRAC ${supplement.meta.cycle}, rebuilt each cycle`,
    ],
    [
      "Israeli CVFR",
      "Israel only, inside the LLLL FIR",
      `${count(VFR_WAYPOINTS_IL.length)} reporting points, ${count(CVFR_GRAPH_META.nodes)} graph nodes, ${count(CVFR_GRAPH_META.edges)} corridors, IAA AIP edition 02-Oct-2025`,
    ],
    [
      "Waypoints and navaids",
      "Worldwide, uneven; no frequencies",
      `${count(waypoints.length)} points, snapshot ${day(DATASETS.waypoints.builtAt)}, **frozen**`,
    ],
    [
      "Airports",
      "Worldwide (OurAirports); see the country table below",
      `${count(airports.length)} airports, ${count(Object.keys(runways).length)} with a runway length`,
    ],
  ];
  return `## Regions and routing

${table(["Data", "Where it reaches", "Size and age"], rows)}

**Not covered anywhere:** published SIDs and STARs, navaid frequencies, lower airway limits and minimum enroute altitudes outside the US supplement, and Canada's domestic airways (incomplete: a route there can be longer than ATC would give, and a note says so). Where no airway connects two points (an ocean, a gap in the data), the route flies that leg direct and marks it \`isDirectFallback\`. Tool results carry \`metadata.sources\` with the build date and a staleness warning once aeronautical data is more than 2 AIRAC cycles old.
`;
}

// ---------------------------------------------------------------- airports by country

interface CountryCount {
  name: string;
  total: number;
  withRunway: number;
  large: number;
  medium: number;
  small: number;
  other: number;
}

const NO_COUNTRY = "No country (offshore, or outside the 1:50m land borders)";

async function airportsSection(): Promise<string> {
  const [airports, runways] = await Promise.all([
    loadAirports(),
    loadRunwayLengths(),
    loadCountries(),
  ]);
  const counts = new Map<string, CountryCount>();
  for (const airport of airports) {
    const code2 = countryAt({ latitude: airport.lat, longitude: airport.lon });
    const name = code2 ? (countryName(code2) ?? code2) : NO_COUNTRY;
    const entry = counts.get(name) ?? {
      name,
      total: 0,
      withRunway: 0,
      large: 0,
      medium: 0,
      small: 0,
      other: 0,
    };
    entry.total += 1;
    if (airport.icao in runways) entry.withRunway += 1;
    if (airport.type === "large_airport") entry.large += 1;
    else if (airport.type === "medium_airport") entry.medium += 1;
    else if (airport.type === "small_airport") entry.small += 1;
    else entry.other += 1;
    counts.set(name, entry);
  }
  const sorted = [...counts.values()].sort(
    (a, b) =>
      Number(a.name === NO_COUNTRY) - Number(b.name === NO_COUNTRY) ||
      b.total - a.total ||
      a.name.localeCompare(b.name),
  );
  const rows = sorted.map((entry) => [
    entry.name,
    count(entry.total),
    count(entry.withRunway),
    count(entry.large),
    count(entry.medium),
    count(entry.small),
    count(entry.other),
  ]);
  return `## Airports by country

The ${count(airports.length)} bundled airports (OurAirports, built ${day(DATASETS.airports.builtAt)}) that \`find_nearby_airports\` searches and \`get_airport\` falls back to, grouped by the country whose land holds each one (Natural Earth 1:50m borders, about 1 km). *With runway length* is the number the bundle has a longest-runway figure for (OurAirports, built ${day(DATASETS.runwayLengths.builtAt)}): compare it with the total to see where \`compare_diversions\` inputs and runway filters will lack data. *Other* is heliports and seaplane bases. \`get_airport\` itself reads aviationweather.gov first, so its detail (runways, frequencies) is not limited to this list.

${table(["Country", "Airports", "With runway length", "Large", "Medium", "Small", "Other"], rows)}
`;
}

// ---------------------------------------------------------------- tools and datasets

function scopeSection(): string {
  const names: string[] = [];
  const rows = PUBLIC_TOOL_DOMAINS.flatMap((domain) =>
    domain.tools.map(({ tool }) => {
      if (!isDefinedTool(tool))
        throw new Error(`${tool.definition.function.name} is not built with defineTool`);
      const name = tool.definition.function.name;
      names.push(name);
      const scope = TOOL_SCOPE[name];
      if (!scope)
        throw new Error(
          `${name} has no entry in scripts/coverage-tool-scope.ts: say where it works.`,
        );
      const keys = [...tool.meta.requiresEnv, ...tool.meta.optionalEnv].map((key) =>
        key.split("|").map(code).join(" or "),
      );
      return [domain.label, code(name), scope, keys.join(", "), tool.meta.network.join(", ")];
    }),
  );
  const unknown = Object.keys(TOOL_SCOPE).filter((name) => !names.includes(name));
  if (unknown.length > 0)
    throw new Error(
      `scripts/coverage-tool-scope.ts names tools that do not exist: ${unknown.join(", ")}`,
    );
  return `## Where each tool works

${table(["Domain", "Tool", "Where it works", "Keys", "Calls"], rows)}

Keys listed are optional unless the tool's own description says it needs one (\`get_notams\`). A live source answers when it answers: the tool says which source it used, and fails with the reason when none did.
`;
}

function datasetsSection(): string {
  const rows = Object.values(DATASETS).map((dataset) => [
    code(dataset.dataSource),
    dataset.source,
    dataset.license,
    day(dataset.builtAt),
    dataset.frozen ? "frozen" : dataset.followsAirac ? "AIRAC" : "",
  ]);
  return `## Datasets

${table(["Dataset", "Source", "Licence", "Built", "Updates"], rows)}

*Frozen* data cannot be rebuilt (its source is gone); *AIRAC* data goes out of date every 28 days unless rebuilt. Full licences and terms, including the live services: [DATA-SOURCES.md](../DATA-SOURCES.md). How to rebuild: [data-pipeline.md](data-pipeline.md).
`;
}

const CONTRIBUTING = `## Adding what is missing

- **A W&B profile:** add the type to \`src/data/aircraft-profiles.ts\` (typical values) or give it a verified profile in \`src/tools/aircraft/calculate-weight-balance/profiles.ts\` with the document it comes from in \`source\`. Verified data wins over typical data for the same type.
- **A fuel flow:** jets come from EUROCONTROL's table (\`npx tsx scripts/build-typical-fuel-flow.ts\`); props and others go in \`TYPICAL_CRUISE_FUEL_FLOW_PPH\` in \`src/data/aircraft-profiles.ts\`. Say in the comment which aircraft the figure is for.
- **Model names:** \`scripts/coverage-aliases.ts\` is a snapshot of FAA Order JO 7360.1 Appendix C. Refresh it from a newer edition of that order only: ICAO Doc 8643 may not be redistributed.
- **A new tool:** add its entry to \`scripts/coverage-tool-scope.ts\`; the generator fails until you do.
- Then run \`npm run docs:coverage\` and commit \`docs/coverage.md\`.
`;

// ---------------------------------------------------------------- the page

async function page(): Promise<string> {
  const sections = [
    `<!-- Generated by npm run docs:coverage from the bundled data: do not edit by hand. -->

# Coverage

What the MCP's tools cover: aircraft types, regions, airports, and the age of the data. Written for pilots and evaluators deciding whether it fits their aircraft and region, and for contributors looking for gaps. Generated from the data the tools read, so it matches the build. The tools' parameters are in the [tool reference](tools-reference.md); their methods and limits are in the [tools guide](tools-guide.md).

**In short:** the calculators and the sun and map tools work anywhere, and the weather tools work wherever their source has data (radar and WAFS charts cover limited areas). Routing is strongest in Europe, the Middle East, North Africa, Asia and the US, weak in Canada, and has no SIDs or STARs. CVFR is Israel only; regulations and duty-time limits are US only. For aircraft, every type in the FAA database has characteristics, a subset has a W&B profile and a typical fuel flow, and the rest need the aircraft's own figures. Navigation data is a frozen snapshot, so check its age below.
`,
    aircraftSection(),
    await routingSection(),
    await airportsSection(),
    scopeSection(),
    datasetsSection(),
    CONTRIBUTING,
  ];
  const text = `${sections.join("\n")}`;
  const config = await resolveConfig(OUTPUT);
  return format(text, { ...config, parser: "markdown", filepath: OUTPUT });
}

async function main(): Promise<void> {
  const next = await page();
  let current = "";
  try {
    current = readFileSync(OUTPUT, "utf8");
  } catch {
    // not written yet
  }
  if (process.argv.includes("--check")) {
    if (current !== next) {
      console.error("docs/coverage.md is out of date. Run npm run docs:coverage.");
      process.exit(1);
    }
    console.log("Coverage doc is up to date.");
    return;
  }
  if (current === next) console.log("Coverage doc already up to date.");
  else {
    writeFileSync(OUTPUT, next);
    console.log("Wrote docs/coverage.md.");
  }
}

void main();
