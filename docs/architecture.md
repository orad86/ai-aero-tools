# Architecture

How the package is put together, for contributors. To use the tools, start with the [README](../README.md); to add one, read [CONTRIBUTING.md](../CONTRIBUTING.md) and [conventions.md](conventions.md).

```
            ┌─────────────── entry points ───────────────┐
            │ src/index.ts       tools, handlers, createTools, adapters, utilities
            │ src/domains/*.ts   one subpath per domain (ai-aero-tools/weather, ...)
            │ src/mcp-server.ts  CLI: stdio or --http (src/server/)
            └──────────────────────┬─────────────────────┘
                                   │
              src/tools/index.ts   PUBLIC_TOOL_DOMAINS (8 domains, 58 tools)
              src/tools/registry.ts  createToolRegistry, filterToolDomains
                                   │
              src/tools/<domain>/<tool-name>/   one folder per tool, built with defineTool
                 schema.ts  zod input        logic.ts  calculation / fetch        index.ts  defineTool
                                   │
        ┌──────────────────────────┼─────────────────────────────┐
  src/data/ (bundled, lazy)   src/utils/ (geodesy, WMM, weather    live services
  via src/data/loaders.ts     clients, safe-fetch, HTML/SVG, ...)  (aviationweather.gov, ...)
```

## A tool

Every public tool is built with `defineTool` (`src/tools/define-tool.ts`) from:

- a **zod input schema**. `defineTool` converts it to JSON Schema (draft-07) for the tool definition, and parses every call with it: defaults applied, unknown keys dropped, and every problem reported at once, with the tool's example, when the arguments are invalid;
- an **`example`** input, which must parse. The generated reference prints it, and the isolation test runs the tool on it;
- **metadata**: `requiresEnv` (keys it cannot work without), `optionalEnv` (keys it can use), `network` (the hosts it calls);
- a **`run`** function that returns data or throws. `defineTool` wraps the result as `{ success: true, data }`, or the error as `{ success: false, error }`. A tool never throws to its caller.

The result is an object with `definition` (OpenAI function-calling format), `execute` and `meta`.

The files follow one layout. `schema.ts` holds the zod schema and inferred types. `logic.ts` holds calculations and fetches, kept apart from formatting. `html.ts` or `draw.ts` build documents and images. `index.ts` calls `defineTool`. Code shared within a domain goes in `<domain>/shared/`.

## The registry

`PUBLIC_TOOL_DOMAINS` (`src/tools/index.ts`) lists the domains, each with an id, a label, a description and its tools. `createToolRegistry` turns that list into:

- `tools`: the definitions, in OpenAI format;
- `handlers`: tool name → function, each wrapped with structured logging (start, end, duration, success).

A duplicate tool name throws at load time. `createTools({ domains, exclude, hideUnconfigured })` builds a filtered registry; the MCP server gets the same filters from `AERO_TOOLS_*` (`src/mcp-options.ts`).

Each `src/domains/<domain>.ts` re-exports one domain's tools for the subpath imports. A test checks that each exports exactly its domain.

## Adapters

`src/adapters/` converts between formats without touching the tools:

- `toAnthropicTools(tools)` → `{ name, description, input_schema }`; `toAnthropicToolResult(id, result)` → a `tool_result` block, `is_error` on failure;
- `toMcpTools(tools)` → `{ name, description, inputSchema }`; `toMcpToolResult(result)` → MCP text content, `isError` on failure.

A tool that returns images puts them in `data.images` (`ToolImage`: `mimeType`, base64 `data`, `title`). Both result adapters send each as an image block (`splitImages`) and leave a descriptor in the JSON text, so the model sees the chart rather than its base64. The OpenAI format needs no adapter; function-calling results cannot carry images, so OpenAI callers get the base64 in the JSON, or pass `includeImage: false`.

## MCP server

`src/mcp-server.ts` is the `bin`. It calls `runCli` (`src/server/cli.ts`), which serves stdio by default or HTTP with `--http`.

- `create-server.ts`: `createMcpServer({ tools, handlers }, extensions)` builds the SDK's `McpServer` and sets its own handlers for tools and prompts, so the tools' JSON Schemas pass through unchanged and the tools check their own arguments. It also sends the instructions. `mcpServerFactory(toolSet)` loads the `skills/` folder once and returns a function that builds servers delivering it (the SDK's skills extension, SEP-2640).
- `instructions.ts`: the text a client puts in the model's context, at most 4,096 characters (Claude Code's limit). A line that names a tool the server doesn't offer is left out.
- `prompts.ts` and `recipes.ts`: the skill's recipes as MCP prompts, read from `skills/aero-tools/SKILL.md`, the only place they are written.
- `http.ts`: `node:http` in front of the SDK. Stateless: a fresh server per request. Requests of protocol revision 2026-07-28 go to `createMcpHandler`, older ones to a `NodeStreamableHTTPServerTransport`; both answer with plain JSON. Subscriptions are refused, since nothing the server lists changes while it runs. `POST /mcp` and `GET /health`.
- `http-guards.ts` and `rate-limit.ts`: the checks on `/mcp`, in this order: Host allowlist, CORS, per-IP rate limit, bearer token (timing-safe), method, 1 MB body cap.

Logs go to stderr so that stdout carries only the protocol. Settings and security: [deployment.md](deployment.md).

## Data

The large datasets (airway graph ~11 MB, waypoints ~5 MB, airports ~1.5 MB) are TypeScript modules loaded with a cached dynamic `import()` through `src/data/loaders.ts`, and the land polygons (~820 KB) the same way in `src/utils/land-mask.ts`. The small Israeli CVFR data is imported directly. Importing the package loads none of the large ones: the first tool that needs one pays a one-time load. Synchronous code that reads the airway graph calls `getAirwayGraph()`, which throws unless `loadAirwayGraph()` has resolved; each tool awaits the loader first.

`src/data/data-meta.ts` records each dataset's source, licence and build date. `dataProvenance()` turns that into the `metadata.sources` block the navigation tools return, with a staleness warning once AIRAC data is more than two cycles old. Details: [data-pipeline.md](data-pipeline.md).

## Routing

The navigation tools answer from bundled data alone, with no network.

- **Point resolution** (`navigation/shared/resolve-point.ts`). Coordinates (ICAO `55N020W`, `5530N02000W`; ARINC 424 `5520N`, `55N20`, `N5520`; `shared/coordinates.ts`) are read as positions. Otherwise an identifier is looked up in the airport database, then the waypoint index, then the graph positions. The waypoint index (`shared/waypoint-index.ts`) gives each entry a kind by ICAO naming rules (5 letters: fix; 2–3: navaid; 4 and an airport: airport), because the source's own labels are unreliable. An identifier that exists in several places resolves to the copy nearest its neighbour in the route. Nothing is cached between calls.
- **Airway search** (`navigation/search/airway-route.ts`). A\* over the airway graph: `g` is the airway distance flown and `h` the great-circle distance to the goal. Edge lengths agree with the fix positions, so `h` is admissible and the path is the shortest in the graph.
  - An endpoint that is not on an airway (most airports) joins a usable fix within 200 NM by a direct leg (`search/anchors.ts`). The graph is fragmented, so the eight nearest fixes and the eight that lead best toward the other end are candidates at each end; of the pairs in one connected component (`graph/components.ts`), the eight cheapest by lead-in + great circle + lead-out are searched and the shortest route wins. A North Atlantic point linked only by North American Routes is itself one candidate among its neighbours.
  - When no component holds both ends (an ocean between them), each side is flown on its own airways to the fix nearest the other end within 5 % of the great circle, and the gap between them is flown direct (`isDirectFallback`, with a note).
  - A route more than 25 % longer than the great circle gets a note: the snapshot is incomplete in places.
  - A cruise altitude (feet, or an Item 15 level such as `F350` or the China metric `S1130`, `shared/flight-levels.ts`) drops segments whose upper limit is lower, or whose minimum enroute altitude (US airways) is higher. If that leaves no path, the search runs again without the altitude limit and says so in a note.
  - A leg to or from a coordinate point, neither end an airport, is an oceanic segment and is flown direct. A leg with no airway near either end is flown direct too (`isDirectFallback`).
  - Free-route airspace (UK and Irish, built into `airway-supplement.json` by `scripts/free-route-airspace.ts`) is ordinary graph edges: one-way `DCT` edges of type `fra` between the published FRA points of each area, limited to its levels, so the search needs no special case. A route that uses one gets a note (no RAD check).
  - Graph keys are bare identifiers; a second place of a name the snapshot uses has the key `<name>~2` (`fixName`, `nodesNamed` in `src/data/loaders.ts`), and the output always shows the name.
  - Countries to avoid (`find-enroute-route/avoid.ts`, `src/utils/avoid-mask.ts`): their land plus a margin, rasterised once per set on a 0.1° grid. The search skips segments and join legs that touch it; a route that still crosses it (a direct leg) is refused, as is a point inside it.
  - `countriesCrossed` (`src/utils/countries.ts`) samples the legs every 5 NM against the Natural Earth country polygons.
- **CVFR search** (`navigation/search/cvfr-route.ts`). A\* over the Israeli CVFR corridor graph. For airport endpoints it tries up to six nearby corridor points at each end and keeps the shortest overall route, so the published exit wins over the geometrically closest point when that makes the route shorter.
- **Legs** (`navigation/shared/route-legs.ts`): great-circle distance and initial true course (`src/utils/geodesy.ts`); magnetic variation from WMM2025 (`src/utils/magnetic/`), valid 2025–2030 and `null` in the WMM blackout zone near the magnetic poles; and the ICAO route string.

## Shared utilities

| Module                                           | Role                                                                                                                                                                                                 |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `utils/safe-fetch.ts`                            | Fetch that refuses private, loopback, link-local and reserved addresses (IPv4 and IPv6), re-checks every redirect, applies one timeout and caps the body. Used wherever a URL can come from a caller |
| `utils/quick-connect.ts`                         | HTTPS GET that opens its connection in short attempts, for a host that drops many of them (the METAR archive). Fixed hosts only                                                                      |
| `utils/escape-xml.ts`, `utils/html-sanitizer.ts` | Escape every interpolated value in HTML and SVG; sanitize HTML a caller hands back (the briefing embeds other documents)                                                                             |
| `utils/html-templates.ts`                        | Shared document layout, design tokens and the footer, which always says "Not for operational navigation."                                                                                            |
| `utils/geodesy.ts`, `utils/atmosphere.ts`        | Great-circle maths (Aviation Formulary), ISA, airspeeds, wind triangle                                                                                                                               |
| `utils/weather/`                                 | aviationweather.gov, Open-Meteo and SIGMET clients, validated with zod; past METAR winds (`metar-archive.ts`)                                                                                        |
| `utils/notam/`, `utils/notam-api.ts`             | NOTAM sources (SkyLink `notam/skylink.ts`, Notamify `notam-api.ts`; each needs its key), Q-line and geometry parsing, ICAO NOTAM code categories, relevance to a flight (`notam-relevance.ts`)       |
| `utils/adsb/`                                    | Live traffic: adsb.lol, then adsb.fi, then OpenSky                                                                                                                                                   |
| `utils/cache.ts`                                 | Optional DynamoDB response cache, off unless `AERO_CACHE_DYNAMODB_TABLE` is set; the AWS SDK loads only then                                                                                         |
| `utils/logger.ts`                                | JSON log lines with levels (`AERO_LOG_LEVEL`)                                                                                                                                                        |

## Tests and gates

- **Contract test** (`tests/tools/generic-contract.test.ts`): tool names follow `<verb>_<noun>` from the closed verb list, and parameters are camelCase with unit suffixes. Descriptions give no workflow commands, and any tool they name is a public tool.
- **Isolation test** (`tests/tools/isolation.test.ts`): each tool runs alone on its example, with the network failing. It must return the result envelope and call no other tool.
- **Offline suite:** a test that reaches the network through `fetch` or a socket fails, even when the tool handled the refusal (`tests/setup/offline-network.ts`). Child processes that a test starts are not watched.
- **Registration test:** the tool count, no instance-bound parameters (`flightId`, `userId`, `sessionId`, `documentId`), and the subpath exports.
- **Strict checks** on every reviewed folder (`review-scope.json`): strict ESLint (complexity, size and naming limits) and `noUncheckedIndexedAccess` (`npm run typecheck:strict`).
- **Generated docs:** `npm run docs:tools -- --check` fails CI when [tools-reference.md](tools-reference.md) or the README table is out of date.
