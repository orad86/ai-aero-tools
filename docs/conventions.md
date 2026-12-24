# Conventions

How public tools are named, shaped and written. `tests/tools/generic-contract.test.ts` checks the
machine-checkable parts for every reviewed tool; [the review checklist](tool-review-checklist.md)
covers the rest.

## Tool names

`snake_case`, shaped `<verb>_<noun>[_<qualifier>]`. Use full words, except the acronyms pilots use:
METAR, TAF, NOTAM, SIGWX, SID, STAR, CVFR, PET, PNR, E6B.

The verb is one of a closed list. It tells the model what kind of tool it is calling:

| Verb         | Meaning                                                                            | Example                  |
| ------------ | ---------------------------------------------------------------------------------- | ------------------------ |
| `get_`       | Looks up facts (live API or bundled database)                                      | `get_metar_taf`          |
| `find_`      | Searches for a route, or for candidates that match criteria                        | `find_enroute_route`     |
| `calculate_` | Deterministic computation from the inputs (may fetch reference data, e.g. terrain) | `calculate_e6b`          |
| `check_`     | Answers yes/no or pass/fail                                                        | `check_precipitation`    |
| `detect_`    | Scans for hazards                                                                  | `detect_icing_risk`      |
| `compare_`   | Scores or ranks options the caller provides                                        | `compare_speed_profiles` |
| `analyze_`   | Returns a chart for the calling model to read, with context such as SIGMETs        | `analyze_sigwx_charts`   |
| `generate_`  | Produces a document (`data.formattedHtml`)                                         | `generate_nav_log`       |
| `render_`    | Produces an image (`data.svg`, optional `data.html`)                               | `render_route_map`       |
| `search_`    | Free-text search                                                                   | `search_cfr_regulations` |

## Parameter and output names

These are the JSON property names the model sends and receives.

- **camelCase** for every property, input and output, at every nesting level.
- **Physical quantities carry a unit suffix:** `Ft`, `Nm`, `Kt`, `Fpm`, `Deg` (true; `MagDeg` if
  magnetic), `C`, `Hpa`, `InHg`, `Lbs`, `Kg`, `Gal`, `Pph`, `Gph`, `Sm` (statute miles, for
  visibility), `M` (metres, for ICAO visibility and RVR), `Mm` (millimetres, for precipitation), `Pct` (percent, 0–100), `Dbz` (radar reflectivity), `Min`, `Hr`, `Sec`, `In` (inches, for weight-and-balance arms and CG), `LbIn`
  (pound-inches, for moments). Examples: `groundSpeedKt`, `fuelOnboardLbs`, `windDirectionDeg`,
  `radiusNm`, `visibilitySm`, `emptyArmIn`, `totalMomentLbIn`. Booleans carry no unit (`hasFuel`).
- **One unit per quantity.** No `fuel` + `fuelUnit` pairs: pick `fuelGal` or `fuelLbs`.
- **One name per concept:**

| Concept        | Name                                                                    |
| -------------- | ----------------------------------------------------------------------- |
| Airport        | `icao`; in a pair `departureIcao` / `destinationIcao` / `alternateIcao` |
| Position       | `latitude`, `longitude` in decimal degrees (never `lat` / `lon`)        |
| Point          | `{ latitude, longitude, identifier? }`                                  |
| Route geometry | `routePoints` (array of points)                                         |
| Route string   | `routeString`                                                           |
| Altitude       | `altitudeFt` / `cruiseAltitudeFt`                                       |
| Flight level   | `flightLevel` (number, e.g. 350)                                        |
| Time           | ISO-8601 UTC strings named `...Utc` (`departureTimeUtc`)                |
| Date           | `...Date` (`YYYY-MM-DD`)                                                |
| Result limit   | `maxResults` (never `limit`)                                            |
| Search radius  | `radiusNm` (never `radiusKm`)                                           |

- **Booleans** start with `include`, `require`, `prefer`, `is` or `has`.
- **Arrays** are plural nouns.
- **Enum values** are `lower_snake_case`, except official codes (`ICAO`, `FAA`, `IFR`, `VFR`, runway
  identifiers).
- **Output** is always `{ success, data, error }`. Documents put HTML in `data.formattedHtml`; renders
  put the image in `data.svg`. Data provenance goes in `data.metadata` (`dataSource`, `dataBuiltAt`,
  `airacCycle`, `staleData`).

## Descriptions

One template for every tool:

1. **Purpose**: what it does, in one sentence.
2. **Key inputs**.
3. **Output shape**, including `formattedHtml` or `svg` when present.
4. Optional **"Pairs well with:"** naming other public tools, as a suggestion. The contract test
   checks every name listed there is a public tool (use today's name until a rename lands).

A description says what the tool does, never how the agent must work. No "you MUST call…", no
"pass it directly to…", and no names of tools outside the public package. Rules about the tool's
own parameters are fine (e.g. a required time window).

## Generic and standalone

- **No instance-bound inputs:** no `flightId`, `userId`, `sessionId`, `documentId` or "active"
  state. All data arrives as arguments.
- **Standalone:** each tool succeeds with only its own arguments. Output from another tool can be an
  optional enrichment input, never a prerequisite.
- **No app-specific defaults:** optional infrastructure (the DynamoDB cache, a tile proxy) turns on
  only through explicit environment variables.
- **No deployment code:** a tool imports nothing a single deployment provides (a flight store, user
  records). A deployment that needs one wraps the tool and passes the data in as arguments.

For a deployment's own material (a training library, an ops manual), see
[knowledge-base-tools.md](knowledge-base-tools.md): `search_knowledge_base` calls out to an endpoint
the deployment runs itself, so the material and its retrieval logic never need to live here.

## Declaring a tool

Build every tool with `defineTool` (`src/tools/define-tool.ts`):

```ts
import { z } from "zod";
import { defineTool } from "../define-tool";

const input = z.object({
  runwayHeadingDeg: z.number().min(0).max(360).describe("Runway heading, degrees true"),
  windDirectionDeg: z.number().min(0).max(360).describe("Wind direction, degrees true"),
  windSpeedKt: z.number().min(0).max(250).describe("Wind speed, knots"),
});

/** Crosswind = speed × sin(angle); headwind = speed × cos(angle) (FAA-H-8083-25, ch. 11). */
export const crosswindTool = defineTool({
  name: "calculate_crosswind",
  description:
    "Crosswind and headwind components for a runway. Inputs: runway heading, wind direction and speed. Returns crosswindKt and headwindKt.",
  input,
  example: { runwayHeadingDeg: 270, windDirectionDeg: 300, windSpeedKt: 20 },
  requiresEnv: [], // variables the tool cannot work without
  network: [], // hosts it calls
  run: ({ runwayHeadingDeg, windDirectionDeg, windSpeedKt }) => {
    const angle = ((windDirectionDeg - runwayHeadingDeg) * Math.PI) / 180;
    return {
      crosswindKt: windSpeedKt * Math.sin(angle),
      headwindKt: windSpeedKt * Math.cos(angle),
    };
  },
});
```

`defineTool`:

- builds the JSON Schema the model sees from the zod schema, so put bounds and `.describe()` on every
  field;
- validates arguments and returns every problem plus the example when they are wrong;
- drops unknown keys;
- turns an error thrown by `run` into `{ success: false, error }`. Throw errors with actionable
  messages: what is wrong, what is expected, an example;
- checks at startup that `example` matches the schema.

## TypeScript code

- **Layout:** files and folders in `kebab-case`. A tool's folder is named after the tool, e.g.
  `src/tools/navigation/find-enroute-route/`. It holds:
  - `schema.ts`: zod input and output schemas, and their inferred types;
  - `logic.ts`: calculations and fetchers, with no I/O mixed into the maths;
  - `html.ts`: documents and renders only;
  - `index.ts`: the `defineTool` call.
- **Tests** go in `tests/tools/<domain>/<tool-name>.test.ts`.
- **Names:**
  - tool exports are `<camelToolName>Tool`;
  - functions are verb-first camelCase; booleans use `is` / `has` / `should`;
  - constants are `UPPER_SNAKE` with units (`MAX_ANCHOR_RADIUS_NM`);
  - acronyms are cased as words (`icao`, `notamText`, `SigwxChart`);
  - no single-letter names outside loop indices.
- **Environment variables** the package owns start with `AERO_`. Vendor keys keep the vendor's name
  (`NOTAMIFY_API_KEY`, `API_NINJAS_KEY`); platform variables keep theirs (`HOST`, `PORT`).

## The reviewed scope

Code that has passed review is listed in `review-scope.json`, which holds it to a stricter standard:

- ESLint `typescript-eslint` strict and stylistic type-checked presets;
- `max-lines` 300, `max-lines-per-function` 50, `complexity` 10, `max-depth` 3, `max-params` 3;
- no `any`, no non-null assertions, the naming convention above;
- TypeScript `noUncheckedIndexedAccess` (`tsconfig.strict.json`, checked by `npm run typecheck:strict`).
  The strict lint rules type-check with the same config, so the index guards it requires do not read
  as unnecessary conditions.

Each domain review PR adds its folders to the scope and moves its tools from `PENDING_REVIEW` to
`REVIEWED_TOOLS` (`src/tools/review-status.ts`). Renaming a tool or one of its parameters breaks
every caller: list it under "Changed (breaking)" in `CHANGELOG.md`, for the next major version.

## Formatting

Prettier (`npm run format`, checked in CI) with `printWidth` 100, and `.editorconfig`.
