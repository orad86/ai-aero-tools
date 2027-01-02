# Contributing

Pull requests are welcome: bug fixes, new tools, better data, clearer docs. For anything larger than a fix, open an issue first so we can agree on the shape before you write it.

By contributing you agree that your contribution is licensed under the project's MIT License (inbound = outbound). There is no CLA.

New here? The [roadmap](ROADMAP.md) shows where the project is going, and the [good first issues](https://github.com/orad86/ai-aero-tools/labels/good%20first%20issue) are small, self-contained places to start. No code needed: [plan a flight you know and compare the briefing](https://github.com/orad86/ai-aero-tools/issues/80).

## Setup

```bash
git clone https://github.com/orad86/ai-aero-tools.git
cd ai-aero-tools
npm ci
npm test
```

Node 22 or later. No keys and no network are needed for the tests: every call to a live service is mocked, or answered with a response captured from it. A test that reaches the network fails and names what it asked for (`tests/setup/offline-network.ts`).

## Before you open a pull request

```bash
npm run format:check      # Prettier (npm run format fixes it)
npm run lint              # ESLint, strict rules on the folders in review-scope.json
npx tsc --noEmit          # types
npm run typecheck:strict  # noUncheckedIndexedAccess on the reviewed folders
npm test                  # vitest
npm run docs:tools        # regenerate the tool reference if a tool changed
npm run examples          # type-check the examples, run the keyless ones
npm run bench:check       # the benchmark answer key against the tools (needs the network; add -- --offline to skip it)
```

CI runs the same commands and fails if `docs/tools-reference.md` or the README tool table is out of date. It also builds and starts the Docker image, installs the packed npm package, and looks for secrets and for new dependencies with a known high or critical vulnerability.

Pull requests from a branch of this repository also get a review by Claude, as comments, when they open and after each push. It can be wrong: answer or ignore a comment you disagree with. It does not run on pull requests from forks, which a maintainer reviews.

Some issues are built by an AI agent, the Developer: only those the maintainer labels `agent-ready`, and never a `good first issue` or `help wanted` one or an issue assigned to a person. Its pull requests say so, and a maintainer reviews and merges them like any other. [docs/agents.md](docs/agents.md) has the rules.

### Changing a workflow

`.github/workflows/actions.lock` holds the exact commit of every GitHub Action. Never edit it by hand. After adding or changing a `uses:` line, update it with GitHub's `gh` extension and commit both files:

```bash
gh extension install github/gh-actions-lock
gh actions-lock
```

The `Workflow checks` job fails if the lockfile is out of date, or if zizmor (security) or actionlint (syntax) finds a problem.

## Adding or changing a tool

Every tool is built with `defineTool` (`src/tools/define-tool.ts`): a zod input schema, an `example`, the environment variables it needs (`requiresEnv`) or can use (`optionalEnv`), the hosts it calls (`network`), and a `run` function that returns data or throws. `defineTool` turns the schema into JSON Schema, validates arguments and wraps errors, so a tool has no try/catch or hand-written validation.

1. Read [docs/conventions.md](docs/conventions.md): tool names are `<verb>_<noun>` from a closed verb list, parameters are camelCase with a unit suffix (`radiusNm`, `altitudeFt`), and descriptions follow one template.
2. Put the tool in its own folder, `src/tools/<domain>/<tool-name>/`, with `schema.ts`, `logic.ts` and `index.ts` (plus `html.ts` for documents). Keep calculations apart from network calls and HTML.
3. Register it in its domain's `index.ts` and in `PUBLIC_TOOL_DOMAINS` (`src/tools/index.ts`), and add it to `REVIEWED_TOOLS` (`src/tools/review-status.ts`).
4. Write tests in `tests/tools/<domain>/`: the normal case, an invalid argument, an upstream failure, and one aviation edge case. The contract test (names, parameters, descriptions) and the isolation test (the tool alone, on its example, with the network failing) cover it automatically.
5. Check it against [docs/tool-review-checklist.md](docs/tool-review-checklist.md).
6. Run `npm run docs:tools` and add a line to `CHANGELOG.md`.

### Rules that matter

- **Never invent data.** Every figure a tool returns comes from its input, a cited document (cite the page in the code), or a live source. If the data is not available, say so in the output rather than guessing.
- **Network calls** go through `safeFetch` (`src/utils/safe-fetch.ts`) or `fetch` with `AbortSignal.timeout`. A URL that comes from a caller must be checked against an allowlist.
- **HTML and SVG output** escapes every value that is not our own markup (`escapeHtml`, `escapeXml`).
- **Pure tools stay pure.** Calculators and renderers take all their data as arguments and call nothing.
- **No instance-bound parameters** (`flightId`, `userId`, `sessionId`, `documentId`). A public tool works the same for anyone.
- **Large datasets** are loaded through `src/data/loaders.ts`, never imported directly.

## Data

The bundled datasets and their terms are listed in [DATA-SOURCES.md](DATA-SOURCES.md), and their build dates in `src/data/data-meta.ts`. When you rebuild one, update both.

- **Israeli CVFR:** put the IAA catalogue and the KML routes in `src/data/.tmp/`, then run `npx tsx scripts/build-vfr-waypoints.ts` and `npm run build:cvfr-graph`. Fix corridor topology in `src/data/cvfr-edge-corrections.json`, not in the generated file.
- **Land polygons:** `npx tsx scripts/build-land-polygons.ts ne_50m_land.geojson`.
- **Airway graph and waypoints:** frozen. Their source (airac.net) is discontinued and cannot be rebuilt. A replacement navigation data source with clear terms is the most useful data contribution you could make: open an issue first.

Generated data files say so in their header. Do not edit them by hand.

## Commits and pull requests

- One topic per pull request. Reference the issue (`Closes #N`).
- Fill in the pull request checklist.
- Keep unrelated formatting changes out of the diff.

## Releasing (maintainers)

When `main` holds a version that npm does not have and every check on its commit has passed, [release-prepare.yml](.github/workflows/release-prepare.yml) writes a draft release `vX.Y.Z` and an issue `Release vX.Y.Z is ready to publish`. Open the draft, read it and press "Publish release": that creates the tag. [docs/agents.md](docs/agents.md#releases) has the checks and what to do when one fails.

The tag `vX.Y.Z` on a commit of `main`, with the version in `package.json` and `server.json`, is what publishes: [release.yml](.github/workflows/release.yml) runs the CI checks again, then publishes to npm, GHCR and the MCP Registry. A version with a hyphen (`4.0.0-rc.1`) goes to npm's `next` tag.

## Conduct

This project follows the [code of conduct](CODE_OF_CONDUCT.md). Report security problems privately, as described in [SECURITY.md](SECURITY.md).
