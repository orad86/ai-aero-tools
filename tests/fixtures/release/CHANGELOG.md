# Changelog

All notable changes to `ai-aero-tools` are documented here. The project follows [Semantic Versioning](https://semver.org).

## [3.1.38] - 2027-01-01

### Added

- `scripts/build-airports.ts` rebuilds the bundled airports from OurAirports' `airports.csv` (public domain) with one command: it downloads the file, keeps the open airports that have an ICAO code, sets the build date in `data-meta.ts`, and stops when the file is cut short or its layout changed. `docs/data-pipeline.md` describes the rules ([#116](https://github.com/orad86/ai-aero-tools/issues/116)).

### Changed

- The bundled airports are rebuilt from OurAirports as fetched on 2027-01-01: 10,892 airports, up from 9,390. The 1,525 new ones include Paris Charles de Gaulle (LFPG) and Honolulu (PHNL), which `find_nearby_airports` and the other tools that read the bundled list did not know. Names, types and positions follow OurAirports: 9 airports moved by more than 1 NM, and 231 changed type. The new airports have no runway length until `runway-lengths.ts` is rebuilt.
- 23 codes are no longer in the bundled list, so a closed airport is not offered as an open one: 14 that OurAirports marks closed (CYJT, ESSK, FBLO, FLEE, GAKO, GAKT, GVAN, HKNV, HSDL, MPVR, MYCS, OAZJ, OPBN, YWIT), 8 it no longer has under that code (EVDA, FAAP, KKYL, LEVS, LZDU, OPJI, OYMK, UKKA), and XXXX, which OurAirports gives to a "North Pole Santa Airport". The other 9,367 still resolve: 23 of them, whose ICAO code OurAirports has withdrawn or changed, stay under the old code with today's data.

## [3.1.36] - 2026-12-30

### Changed

- The MCP Registry entry is now `io.github.orad86/aviation-flight-planning` (it was `io.github.orad86/ai-aero-tools`), because the Registry's search matches names. The npm package, the Docker image and the install commands keep their names ([#113](https://github.com/orad86/ai-aero-tools/issues/113)).
- The npm, Registry and Docker descriptions and the npm keywords use the words pilots and dispatchers search for, and the README says who the package is for.

## [3.1.35] - 2026-12-30

### Changed

- The security policy links straight to the private form for reporting a vulnerability ([#111](https://github.com/orad86/ai-aero-tools/issues/111)).

## [3.1.34] - 2026-12-30

### Added

- Claude reviews a pull request when it opens or is marked ready, and comments on what it finds. The review is advice: it does not approve or block. Pull requests from forks are not reviewed automatically ([#109](https://github.com/orad86/ai-aero-tools/issues/109)).

## [3.1.33] - 2026-12-30

### Added

- The Docker image carries a signed attestation of how it was built. Check it with `gh attestation verify oci://ghcr.io/orad86/ai-aero-tools:3.1.33 --owner orad86` ([#107](https://github.com/orad86/ai-aero-tools/issues/107)).

### Changed

- A release publishes only from a commit of `main`, and only after every CI check has passed on it.
- npm publishing is ready for trusted publishing (OIDC), without a stored token.
- The commit of every GitHub Action is locked in `.github/workflows/actions.lock`, and the Docker base image is pinned by digest.
- Pull requests are also checked for vulnerable new dependencies and for mistakes in the workflows. CI installs the packed npm package in an empty project and runs it. OpenSSF Scorecard rates the repository each week.

## [3.1.32] - 2026-12-30

### Added

- The README shows a demo flight, Athens to Thessaloniki, with live NOTAMs, built from real tool output by `scripts/build-demo.ts`. The same script makes `docs/images/social-preview.png`, the image for shared links ([#105](https://github.com/orad86/ai-aero-tools/issues/105)).

- A second demo shows the skill's `challenge-plan` command questioning the same flight. [docs/challenge-plan-example.md](docs/challenge-plan-example.md) has the whole answer of that run.

### Changed

- The agent skill and its six commands have their own section near the top of the README.
- The safety warning in the README is shorter and comes after the demo.

## [3.1.31] - 2026-12-30

### Added

- The MCP server delivers the `aero-tools` skill ([Skills over MCP](https://claude.com/docs/connectors/building/skills.md)), so a client that supports it gets the whole skill on connecting, with nothing to copy. Other clients can read its files as resources under `skill://aero-tools/` ([#101](https://github.com/orad86/ai-aero-tools/issues/101)).
- The server speaks MCP protocol revision 2026-07-28. Clients on older revisions are served as before.

### Changed

- The server uses version 2 of the MCP SDK: `@modelcontextprotocol/server` and `@modelcontextprotocol/node` replace `@modelcontextprotocol/sdk`.
- With `AERO_MCP_CORS_ORIGINS` set, browsers may also send the `Mcp-Method` and `Mcp-Name` headers, which the new revision requires.
