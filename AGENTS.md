# AGENTS.md

`ai-aero-tools`: aviation tools for AI agents, in OpenAI function-calling format, plus an MCP server. TypeScript, CommonJS, ES2020 lib, zod 4, vitest. The commands are in `package.json`. Run the CI set before calling a change done: `format:check`, `lint`, `tsc --noEmit`, `typecheck:strict`, `test`, `docs:tools -- --check`, `examples`, `bench:check -- --offline`. The benchmark (`bench/README.md`) has two paid runs, `npm run bench` and `npm run bench:briefing`: never start one without the user's approval.

## Rules no config enforces

- **Every figure has a source.** A value a tool returns comes from its arguments, a live service, or a document cited in the code (handbook page, AIP, standard). When the data is missing, the output says so: a null field and a note. This is an aviation tool and a guessed number looks exactly like a real one.
- **Each tool stands alone.** It works from its own arguments, keeps no state between calls, and takes no instance-bound parameters (`flightId`, `userId`, `sessionId`, `documentId`). Descriptions say what the tool does, never how an agent must sequence calls. "Pairs well with:" may name public tools only.
- **Pure tools stay pure.** Calculators, `generate_nav_log`, `generate_flight_plan`, `generate_general_declaration` and the `render_*` tools take all their data as arguments and call nothing.
- **Outputs are usable by an agent.** Return content, not a link the agent cannot open (eCFR reader pages, for example, redirect bots to a check page). Errors are actionable: what was wrong, what is expected, an example.
- **Untrusted text is escaped.** Every value interpolated into HTML or SVG goes through `escapeHtml` / `escapeXml`. A URL that comes from a caller goes through `safeFetch` with an allowlist.
- **The version follows the package.** `package.json`, `package-lock.json` and `server.json` get a new patch version, and `CHANGELOG.md` an entry, only when a pull request changes what ships to users: `src/` and `skills/` (the package's `dist/` and `skills/`), `README.md` or `DATA-SOURCES.md`. A change to workflows, the agents' scripts and rules, tests, fixtures or internal documents takes neither, and its pull request says so.
- **Large datasets load lazily**, through `src/data/loaders.ts`. A rebuilt dataset updates its record in `src/data/data-meta.ts` in the same change. Generated data files are rebuilt by their script, never edited.

## Adding or changing a tool

Build it with `defineTool` (zod input, `example`, `requiresEnv` / `optionalEnv`, `network`, `run`) in `src/tools/<domain>/<tool-name>/` as `schema.ts`, `logic.ts`, `index.ts`. Register it in `PUBLIC_TOOL_DOMAINS` and `REVIEWED_TOOLS`. The bar it must clear, in order:

1. [docs/conventions.md](docs/conventions.md): the `<verb>_<noun>` name from the closed verb list, camelCase parameters with unit suffixes (`radiusNm`, `altitudeFt`), the description template.
2. [docs/tool-review-checklist.md](docs/tool-review-checklist.md): every box.
3. Tests in `tests/tools/<domain>/`: normal case, invalid argument, upstream failure (mocked), one aviation edge case. The contract and isolation tests then cover it automatically.
4. `npm run docs:tools`, a line in `skills/aero-tools/references/tool-catalog.md`, and a `CHANGELOG.md` entry.

Done means: the tool passes all four with no new lint warnings in its folder.

## Where things are explained

- [docs/architecture.md](docs/architecture.md): registry, `defineTool`, adapters, MCP server, routing (A\*, point resolution, WMM).
- [docs/data-pipeline.md](docs/data-pipeline.md): datasets, loaders, provenance and staleness, rebuilding.
- [docs/tools-reference.md](docs/tools-reference.md) is generated; [docs/tools-guide.md](docs/tools-guide.md) holds each tool's method and limits.
- [DATA-SOURCES.md](DATA-SOURCES.md): licence and terms of every dataset and service. Check it before adding a source.
- [docs/agents.md](docs/agents.md): the AI agents that work on the repository in GitHub Actions, the pace switch (`AGENT_PACE`), the `agent-ready` label and the gate (`scripts/developer-gate.ts`). The Developer's standing instructions are [.github/agents/developer.md](.github/agents/developer.md).
- [docs/agents.md, "Releases"](docs/agents.md#releases): how a release is prepared (`scripts/release/`, `release-prepare.yml`) and what the owner does. Agents never tag, publish a release or run `npm publish`.

## Known traps

- The airway graph and waypoint database are **frozen** (their source, airac.net, is discontinued). Routes are only as current as the snapshot, and the tools say so in `metadata` and `notes`.
- The graph is keyed by bare identifier, and many identifiers exist in several places. `resolvePoint(id, { near })` picks the nearest copy, and `resolveRoute` uses each point's neighbour.
- The graph is fragmented. Routing anchors both ends in one connected piece (`navigation/search/anchors.ts`, `graph/components.ts`, which links edges either way because the North American Routes run one way) and compares the real routes of several anchor pairs; never anchor at "the nearest fix" alone.
- `src/data/airway-supplement.json` (US airways with altitude limits, North American Routes, oceanic routes, North Atlantic entry points and UK/Irish free-route links) is merged into the graph and the waypoint list by the loaders, lazily. Rebuild it with `scripts/build-airway-supplement.ts`; never edit it by hand.
- `src/data/us-fixes.json` (every fix the FAA publishes) is merged into the waypoint list by `loadWaypoints()`. Rebuild it each AIRAC cycle with `scripts/build-us-fixes.ts`; never edit it by hand.
- A graph key `<name>~2` is a second place with a name the snapshot already uses. Show names with `fixName(key)` and look names up with `nodesNamed(name)` (`src/data/loaders.ts`); never print a graph key.
- `get_oceanic_tracks` reads an undocumented FAA feed (`nms.aim.faa.gov/datanat/nat.json`). If its shape changes, update `get-oceanic-tracks/feed.ts` and `parse.ts` and replace `tests/fixtures/nat-tracks-*.json` with a real copy of the new feed; never write a fixture by hand.
- `avoidCountries` and `countriesCrossed` work on countries (Natural Earth, de facto boundaries, `src/data/countries.ts`, built by `scripts/build-countries.ts`), not FIRs: no FIR dataset allows reuse. Never bundle a list of closed airspace; the caller supplies the countries.
- `getAirwayGraph()` throws until `loadAirwayGraph()` has resolved: await the loader at the tool boundary.
- ES2020 lib: `Array.prototype.at`, `String.prototype.replaceAll` and `Object.hasOwn` are unavailable.
- The MCP prompts are the recipes in `skills/aero-tools/SKILL.md`, found by their bold name (`src/server/prompts.ts`): rename a recipe in both places.
- The MCP server delivers everything under `skills/` to its clients: keep symlinks and private files out of it.
- `.github/workflows/actions.lock` is generated: run `gh actions-lock` after changing a `uses:` line, never edit it by hand. The names of the CI jobs are required checks on `main`: renaming a job blocks every pull request until the branch protection is changed too.
- MCP stdio uses stdout for the protocol, so logs go through `src/utils/logger.ts` (stderr in the server), never `console.log`.
