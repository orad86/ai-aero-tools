# Changelog

All notable changes to `ai-aero-tools` are documented here. The project follows [Semantic Versioning](https://semver.org).

## [3.1.43] - 2027-01-02

### Changed

- The Reviewer names its model, `claude-sonnet-5-6`, instead of running on the review action's default, which was an older model and could change with an update of the action.
- The Reviewer also reviews the pull requests the Claude GitHub App opens, which are the Developer's. Until now the action refused them, because their actor is a bot.

Version 3.1.42 is left for the Developer's first pull request, which was being built when this change was made.

## [3.1.41] - 2027-01-02

### Added

- The Developer's build job: started by hand, it has a model build the issue the gate chose and opens one pull request for it. The model works in a job that can only read the repository. Its commits leave that job as a file, a script with no model (`scripts/developer-guard.ts`) reads the diff, and only for a change it allows does a second job push the branch and open the pull request as the Claude GitHub App, so that CI runs on it. The guard refuses a change that touches `.github/`, `AGENTS.md`, `CLAUDE.md`, the agents' own scripts and the release scripts, the `Dockerfile`, `package.json` beyond its version, a generated data file, a file or line that looks like a secret, or more than 40 files or 3,000 changed lines. A run that ends without a pull request says why on the issue and labels it `needs-owner`. No run has been made yet: [docs/agents.md](docs/agents.md#the-first-run) says what the first one has to show ([#126](https://github.com/orad86/ai-aero-tools/issues/126)).

### Changed

- The Developer's gate passes over an issue labelled `needs-owner`, so a run that stopped on an issue is not started on it again until the maintainer removes the label.
- The Release Engineer no longer counts runs of the Developer's workflow among the checks of a commit. A Developer run on `main` is about an issue: it can take an hour and ends red when it opens no pull request, and a release would have waited for it or been held back by it.

## [3.1.40] - 2027-01-01

### Added

- A release is prepared for the maintainer to publish with one click. When `main` holds a version that npm does not have, `scripts/release/prepare.ts` checks it: the three manifests agree, no tag or release exists, npm does not have it, the changelog has its entry, every check on the commit has passed, and the commit is still the head of `main`. When all pass, `release-prepare.yml` writes a draft release with the changelog entries since the last published version and an issue `Release vX.Y.Z is ready to publish`. It never tags or publishes. After the Release workflow finishes, it confirms on the issue that npm has the version. [docs/agents.md](docs/agents.md#releases) describes the flow ([#123](https://github.com/orad86/ai-aero-tools/issues/123)).

## [3.1.39] - 2027-01-01

### Added

- The first parts of the Developer, an AI agent that will build issues the maintainer hands to it: its gate (`scripts/developer-gate.ts`), a script with no model that decides whether a run may start and on which issue; its standing instructions (`.github/agents/developer.md`); and a workflow that runs the gate. Nothing is built by the agent yet. `docs/agents.md` explains the pace switch, the `agent-ready` label and what the gate refuses ([#121](https://github.com/orad86/ai-aero-tools/issues/121)).

### Fixed

- Claude's review also runs when commits are pushed to an open pull request. It ran only when the pull request opened, so later commits were not reviewed ([#122](https://github.com/orad86/ai-aero-tools/issues/122)).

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

## [3.1.30] - 2026-12-30

### Added

- The MCP server tells the agent how to use it. Its instructions (sent when a client connects) say which tools to chain, how to report what wasn't checked, and which recipes exist. Six recipes are MCP prompts, which clients show as commands: `plan-flight`, `quick-weather`, `brief-assumptions`, `watch-flight`, `cross-check-ofp` and `challenge-plan`, each with an optional description of the flight. Both follow the `AERO_TOOLS_*` filters ([#99](https://github.com/orad86/ai-aero-tools/issues/99)).
- The `skills/aero-tools` folder ships in the npm package and the Docker image; the prompts are read from it.

## [3.1.29] - 2026-12-30

### Fixed

- `check_flight_compliance` left `alternateFuelLbs` out of the required fuel without saying so when the rule needs no alternate (VFR, or IFR with the 1-2-3 rule met). The legal minimum is unchanged; `notes` now says the alternate fuel is not in it, and `warnings` gives the shortfall when the fuel on board would not cover it ([#97](https://github.com/orad86/ai-aero-tools/issues/97)).

## [3.1.28] - 2026-12-29

### Added

- `skills/aero-tools`: an agent skill for using the tools together, with setup, a catalog of all 58 tools and recipes. Four recipes are new: watch a flight, brief the assumptions, cross-check an OFP, challenge the plan. None of them gives a go / no-go verdict. The skill is in the repository, not in the npm package ([#91](https://github.com/orad86/ai-aero-tools/issues/91)).

### Fixed

- `docs/mcp.md` and `docs/architecture.md` said 52 tools; there are 58.
- [ROADMAP.md](ROADMAP.md) lists the NOTAM filter, the briefing changes, the assumption check and the forecast accuracy as working.

## [3.1.27] - 2026-12-29

### Added

- `calculate_forecast_accuracy`: how the surface wind forecast one day ahead compared with the METARs at an airport over up to three years, overall and by season and 6-hour UTC block: speed bias, mean absolute error, direction error and the number of hours behind each figure. It scores a weather model (Open-Meteo), not the TAF, and compares wind only. Past METARs come from the Iowa Environmental Mesonet; nothing is stored ([#79](https://github.com/orad86/ai-aero-tools/issues/79)).

## [3.1.26] - 2026-12-29

### Added

- `check_plan_assumptions`: does what a flight plan depends on still hold? Up to 20 assumptions, each with the caller's limits and time: ceiling and visibility from the TAF (`weather_minima`), crosswind and tailwind on a runway (`runway_wind`), no NOTAM against a runway, ILS or navaid (`facility_available`), no SIGMET on a route at a level (`no_sigmet`). Each gets `holds`, `at_risk`, `broken` or `unknown`, the margin to its limit and the report it rests on. What can't be checked is `unknown`, never `holds`, and there is no go / no-go verdict ([#75](https://github.com/orad86/ai-aero-tools/issues/75)).

### Changed

- Tool schemas write a choice between kinds of object as `anyOf`, not `oneOf`, which OpenAI's strict function calling does not support.

## [3.1.25] - 2026-12-29

### Added

- `get_briefing_changes`: what changed since an earlier briefing. TAFs and SIGMETs are compared with those in force at `sinceUtc`, which aviationweather.gov still has for 30 days, so nothing is stored; NOTAMs are compared with the `notamIds` of an earlier answer. TAF differences are those that meet the ICAO Annex 3 criteria for amending a TAF. SIGMETs are `new`, `renewed`, `ended` or `expired`. Missing and overdue METARs and TAFs are in `reportIssues`, and what could not be compared makes `hasChanges` null, never false ([#73](https://github.com/orad86/ai-aero-tools/issues/73)).
- `get_metar_taf`: a BECMG period gives `changeCompleteUtc`, the time by which its change is complete.

### Fixed

- A TAF whose BECMG starts with its validity (`3006/3106 30006KT BECMG 3006/3009 01016KT`) had its opening forecast marked valid to the end, in `get_metar_taf` and `detect_weather_hazards`. It now ends when the change is complete ([#95](https://github.com/orad86/ai-aero-tools/issues/95)).
- US SIGMETs whose top is only in the source's second altitude field ("BLW 050") had `topFt` null.

## [3.1.24] - 2026-12-29

### Added

- `get_notams`: optional `flight` (airports, route, times, cruise altitude). NOTAMs whose time, position or level can't match the flight move to `dropped` with their `category` and the reason; the rest come most relevant first, each with its `relevance` and `reason`. What can't be read (a sunrise-to-sunset schedule, a missing position) is kept and marked `not_ruled_out`. The margins are the tool's own and can be changed. Without `flight` the answer is unchanged ([#71](https://github.com/orad86/ai-aero-tools/issues/71)).

### Fixed

- Notamify answers held only the first 30 NOTAMs of a location, without saying so. All pages are now read, up to 300 NOTAMs, and a longer list is flagged in `isPossiblyIncomplete` and `notes` ([#70](https://github.com/orad86/ai-aero-tools/issues/70)).
- A SkyLink request that ends in a connection error, a timeout or HTTP 502, 503 or 504 is made once more, as for the weather sources; before, one dropped connection cost the airport's NOTAMs ([#93](https://github.com/orad86/ai-aero-tools/issues/93)).
- An empty SkyLink answer is flagged in `isPossiblyIncomplete` and `notes`. SkyLink gives the same answer for a code it doesn't know, so LLHZ read as having no NOTAMs while its FIR had some ([#93](https://github.com/orad86/ai-aero-tools/issues/93)).
- A NOTAM written on one line, as SkyLink returns many military and US ones, lost its Q) line: no position, no levels and no NOTAM code. It is now read like the others, so `flight` can judge it and `render_notam_map` can draw it ([#96](https://github.com/orad86/ai-aero-tools/issues/96)).

## [3.1.23] - 2026-12-29

### Added

- `get_notams`: optional `categories` (`critical` / `operational` / `informational`, from the ICAO NOTAM code, as in the briefing and `render_notam_map`), `maxResults` (critical first, then by start time; `isTruncated`) and `compact` (no `geo`, `text` cut to 200 characters with `isTextTruncated`), so a busy airport or FIR (LHBP) fits in a chat client. Each NOTAM now carries its `category`, and the result its `totalCount` and `countsByCategory` over the whole set, filtered or not. Without the new inputs the NOTAMs returned are unchanged ([#41](https://github.com/orad86/ai-aero-tools/issues/41)).

## [3.1.22] - 2026-12-29

### Added

- [ROADMAP.md](ROADMAP.md): the steps of planning a flight, what works at each and what is missing, linked from the README and CONTRIBUTING ([#88](https://github.com/orad86/ai-aero-tools/issues/88)). The tools are unchanged.

## [3.1.21] - 2026-12-29

### Added

- README: a link to the [Glama listing](https://glama.ai/mcp/servers/orad86/ai-aero-tools), with its score badge, and `glama.json` naming the maintainer ([#77](https://github.com/orad86/ai-aero-tools/issues/77)). The tools are unchanged.

## [3.1.20] - 2026-12-29

### Fixed

- `get_notams` and the briefing include NOTAMs that have not started yet. SkyLink leaves them out unless asked, so an airport closure next month was missing without a word ([#66](https://github.com/orad86/ai-aero-tools/issues/66)). Each NOTAM now says whether it `isUpcoming` and gives its D) `schedule`; the briefing heads it "UPCOMING, from" and its start time.
- `get_notams` reports a stale or unavailable SkyLink feed in `isPossiblyIncomplete` and `notes`, and asks Notamify when that feed returned nothing. Before, it read as "no NOTAMs".
- `get_notams` says when the list comes from Notamify, which is asked for today and tomorrow only.
- The briefing says when its NOTAMs come from Notamify and so cover today and tomorrow only.

## [3.1.19] - 2026-12-29

### Fixed

- `analyze_sigwx_charts` and `detect_weather_hazards` no longer report a SIGMET from the far side of the world as being on the route. An area about 180 degrees of longitude away was measured as 0 NM: a SIGMET over China showed up on New York to Miami ([#68](https://github.com/orad86/ai-aero-tools/issues/68)).

## [3.1.18] - 2026-12-29

### Added

- Benchmark: complete preflight briefings for ten flights, with 12 or 13 items each from the FAA standard briefing, graded item by item and as a whole ([#62](https://github.com/orad86/ai-aero-tools/issues/62)). `npm run bench:briefing:check` checks the answer key against the tools for free. The package itself is unchanged.
- Benchmark: briefing results, and a table of when the tools help and when they do not, in [bench/README.md](bench/README.md#when-are-the-tools-useful).

## [3.1.17] - 2026-12-29

### Fixed

- One dropped request no longer costs a report. Requests to aviationweather.gov and Open-Meteo and chart downloads are tried a second time after a connection error, a timeout or HTTP 429, 502, 503 or 504 ([#64](https://github.com/orad86/ai-aero-tools/issues/64)). Before, only Open-Meteo requests were, and only after HTTP 429 or 503.

## [3.1.15] - 2026-12-25

### Fixed

- `get_waypoint` and route points find every fix the FAA publishes (70,170, AIRAC 2026-12-24): enroute, terminal, approach and VFR. It had fewer than 800 of them ([#57](https://github.com/orad86/ai-aero-tools/issues/57)). The new dataset `us-fixes.json` comes from the FAA NASR subscription, which is in the public domain, and adds about 0.8 MB to the package download.
- `get_waypoint` also finds the fixes on the bundled airways that the waypoint database lacks, so it no longer denies a point that `get_airway` returns.

## [3.1.14] - 2026-12-24

### Added

- Benchmark: 18 harder questions (62 in total) on airway routes, fixes, navaids and winds aloft, and tasks that take several lookups and a calculation. Answers come from the Federal Register, aviationweather.gov and Open-Meteo, read directly.
- Benchmark: a fourth arm, `web`, gives the model the provider's web search and code sandbox, with GitHub blocked and the search fee counted.
- Benchmark: first published results, in [bench/README.md](bench/README.md#results).

### Known issues

- `get_waypoint` does not find most US fixes, including ones that `get_airway` returns ([#57](https://github.com/orad86/ai-aero-tools/issues/57)).

## [3.1.13] - 2026-12-24

### Fixed

- `calculate_e6b`: `true_airspeed` and `calibrated_airspeed` use the subsonic compressible equations. They ignored compressibility, so TAS (and its Mach number) read about 5 % high at jet speeds: 280 kt CAS at FL310 and -38 °C gave 475 kt, now 452 kt. At light-aircraft speeds the change is 1 kt or less. An airspeed above Mach 1 now returns an error ([#54](https://github.com/orad86/ai-aero-tools/issues/54)).

## [3.1.12] - 2026-12-24

### Added

- Benchmark ([bench/](bench/README.md)): 44 aviation questions to one model (Claude or GPT) with no tools, with code execution, and with these tools, graded in code against answers from outside the package. `npm run bench:check` compares the answer key with the tools and runs offline in CI; `npm run bench` is the paid run, with a cost cap. Not part of the npm package.

### Known issues

- `calculate_e6b`: `true_airspeed` and `calibrated_airspeed` ignore compressibility, about 5 % at jet speeds ([#54](https://github.com/orad86/ai-aero-tools/issues/54)). Found by the answer key.

## [3.1.11] - 2026-12-24

### Added

- `calculate_rvr_conversion`: converts between reported meteorological visibility and RVR by ICAO Doc 9365 (Manual of All-Weather Operations) Appendix E, Table E-1: CMV = visibility × 1.0, 1.5 or 2.0 by lighting (`high_intensity`, `other`, `none`) and `period` (`day`, `night`). Give `visibilityM` for `cmvM`, `requiredRvrM` for `minimumVisibilityM` (rounded up), or both for `meetsMinimum`. Refused below 800 m RVR and with no lighting at night; take-off and reported-RVR conditions are listed on every result. Method and validation in [docs/rvr-conversion.md](docs/rvr-conversion.md). 55 public tools.

### Changed

- Conventions: `M` (metres) is a unit suffix, for ICAO visibility and RVR; the contract test treats `rvr` as a quantity word.

## [3.1.10] - 2026-12-24

### Added

- `calculate_cold_temperature_correction`: raises published minimum altitudes for a cold aerodrome with the ICAO PANS-OPS equation behind its cold temperature table (Doc 8168 Vol III 4.3.3, Table 2-4-1). Inputs: `aerodromeTemperatureC`, `aerodromeElevationFt`, `altitudes[]` (feet MSL, optional `label`). Returns the ISA deviation and, per altitude, `heightAboveAerodromeFt`, `correctionFt` (rounded up to the next 10 ft) and `correctedAltitudeFt`, with notes on the segments to correct, the 20 % of MOC guidance, baro-VNAV limits and accuracy. The equation reproduces all 84 cells of Table 2-4-1 b); method and validation in [docs/cold-temperature-correction.md](docs/cold-temperature-correction.md). 54 public tools.

## [3.1.9] - 2026-12-14

### Changed

- `search_knowledge_base`: optional `AERO_KNOWLEDGE_BASE_COLLECTIONS` (`id: what it covers; …`) is added to the tool description, so an agent knows which collection to call. On an error status the endpoint's `message` is passed through (e.g. the valid collections for an unknown one), and only a 5xx asks to try again.

## [3.1.8] - 2026-12-14

### Added

- `search_knowledge_base`: search a deployment's own knowledge base (a training library, an ops manual) over HTTP. Forwards `collection`, `query` and optional `maxResultsCount` to `AERO_KNOWLEDGE_BASE_URL` with `AERO_KNOWLEDGE_BASE_API_KEY` as a bearer token, and returns `passages[]` (`passageText`, `citationText`, `authorityLabel`, `isGeneralReference`, `relevanceScore`). Requires both variables; the endpoint contract is in [docs/knowledge-base-tools.md](docs/knowledge-base-tools.md). 53 public tools.

## [3.1.7] - 2026-12-13

### Added

- `calculate_flight_duty_period`: flightcrew limits of 14 CFR Part 117 for one flight duty period. Tables A, B and C, 13 / 17 hours of flight time with 3 / 4 pilots, 30 minutes less when not acclimated, at most 3 segments augmented, and the cumulative (117.23) and rest (117.25(b), (e)) limits checked against the history the caller gives. Each check cites its paragraph; figures not given are listed in `missingData`; extensions (117.19) are noted, never planned. 52 public tools.
- `generate_flight_briefing`: en-route alternates from the flight's Field 18 `RALT/` (up to 8) get METAR/TAF and NOTAMs; `metarTaf` and `notams` accept 12 airports (was 4). New optional `pet`, `oceanicTrack` and `countriesCrossed` render an "Oceanic and diversions" section, left out when none is given.
- `generate_nav_log`: an ETO past the departure's UTC date shows `+1` (or more).

### Fixed

- `formatTime` (nav log and briefing times) rounds before splitting hours and minutes: 59.6 minutes showed as `0:60`.
- `get_metar_taf`: the latest METAR of an hourly station (US stations report at :51) was missing for a few minutes each hour, once it was just over an hour old (the request asked for the last hour only). It now asks for one hour more and always returns the latest; `metarHistory` keeps the METARs within `metarHistoryHr` of it.
- SkyLink NOTAMs: the free plan allows 2 requests per second, so a briefing fetching several airports at once lost NOTAMs to HTTP 429. Requests now start at least 550 ms apart, and a 429 is tried once more.
- `calculate_pet`: when two alternates have no equal-time point, the error names the one that is nearer all along and the one to leave out.

### Not done

- `generate_flight_plan` does not compute `EET/` by FIR: no FIR dataset allows reuse, so `EET/` stays in `otherInformation`, written by the caller.

## [3.1.6] - 2026-12-13

### Added

- `find_nearby_airports`: `minRunwayLengthFt` keeps airports whose longest open runway is at least that long (an airport with none listed is left out), and each result has `longestRunwayFt`. Lengths come from OurAirports `runways.csv` (public domain), built by `scripts/build-runway-lengths.ts` into `src/data/runway-lengths.ts` (7,523 airports, loaded lazily); a note says they are not declared distances.
- `calculate_pet`: `alternates` (2–12, in route order) gives an equal-time point between each consecutive pair, diverting direct; `scenarios` (1–6: name, ground speeds onward and back, optional fuel flow) gives one per scenario, the fuel to divert, and `criticalScenario`. The result keeps its fields and adds `etps`. Ground speeds alone work as before.
- SIGWX for long-haul routes: `chartArea` in `analyze_sigwx_charts` and `get_weather_chart` takes `nat` (AWC North Atlantic, FL100–450), any WAFS area letter (`a` `b1` `c` `d` `e` `f` `g` `h` `i` `j` `m`: AWC's high-level chart, FL250 and up) and `auto` (the smallest high-level area holding every route point; the call fails when none does). The briefing uses the WAFS area of a flight outside Europe and the Middle East for both its SIGWX and wind charts (area H for EGLL–KJFK).

### Changed

- Briefing winds: a route whose points are more than 150 NM apart on average is sampled about every 150 NM (at most 59 positions plus the alternate), fetched 20 at a time; before, at most 19 route points were used, so an oceanic DCT had two.
- Open-Meteo (`get_winds_aloft`, `get_weather_forecast`, the briefing): a request answered HTTP 429 or 503 is retried once, after `Retry-After` (at most 5 s) or 1 s, before failing.

## [3.1.5] - 2026-12-13

### Added

- Typical cruise fuel flow for 172 jet types from EUROCONTROL's climb-cruise-descent table in the EMEP/EEA Guidebook 2023 aviation calculator (© EUROCONTROL 2023), as fuel per hour flown over a 3,000 NM stage (B744 21,130 pph, B748 23,860, A388 28,040, MD11 19,400, B77W 17,780, A320 5,110). `get_aircraft_performance` and the briefing use it for jets, credited and labelled typical; props keep the original table. Built by `scripts/build-typical-fuel-flow.ts` into `src/data/typical-fuel-flow.ts`.
- `calculate_weight_balance`: `B744` and `B748` profiles, weights only: limit weights, usable fuel and a specification empty weight from Boeing's Airplane Characteristics for Airport Planning (747-400 D6-58326-1 Rev F, 747-8 D6-58326-3 Rev E). A profile without a CG envelope checks the weights and not the CG: `isCgChecked` is false, CG values are `null`, and a note asks for the envelope and arms. A custom profile may leave them out too.
- Step climbs: `cruiseSegments` in `calculate_fuel_profile` (`fromNm`), `generate_nav_log` (`fromWaypoint`) and the briefing's `performance`. Each later segment cruises at its own altitude, TAS and fuel flow; the level change is taken as instant (noted) and the descent starts from the last level. The briefing fetches winds at the step levels, and notes a level change in the route string when no segments are given.
- `check_flight_compliance`: `operationType` `part121_flag` (14 CFR 121.645(b): 10 % of `enRouteTimeMin` at cruise flow, alternate, 30 minutes holding) and `icao` (ICAO Annex 6 Part I 4.3.6.3 / EASA CAT.OP.MPA.181 basic scheme: taxi, trip, contingency % with a 5-minute holding floor, alternate, 30 minutes final reserve). New optional inputs `holdingFuelFlowPph`, `taxiFuelLbs`, `enRouteTimeMin`, `contingencyPercent`; the result has `notes` and `fuel.taxiLbs`. The briefing's fuel section shows them when the compliance result is given.

### Changed

- `calculate_weight_balance`: `emptyWeightLbs` without `emptyArmIn` is accepted for a weights-only profile (B744, B748, or a custom one without `cgEnvelope`); a profile with an envelope still needs both. A new station in `profileOverrides` needs only a `name` (its `armIn` is needed only for a CG check).
- `generate_nav_log`: the per-piece flying moved to `fly.ts` (no change in results without `cruiseSegments`).

## [3.1.4] - 2026-12-13

### Added

- `get_oceanic_tracks`: the North Atlantic organised tracks in force and the next set, from the FAA NOTAM Management Service's copy of the Shanwick and Gander track messages (keyless, cached 10 minutes). Each track's waypoints go straight into `find_enroute_route` between the departure and the destination; levels, validity, entry/exit routes and remarks come with them. A note names any track point or North American Route the bundled data lacks.
- The airway graph gets every US airway from FAA NASR (J, V, Q, T, Atlantic, Pacific), with each segment's minimum enroute and maximum authorised altitude, and the North American Routes (NARs) from the NASR preferred-route files, one way as published. A westbound track's exit point now routes on its NAR and the US airways: JANJO to KJFK is `JANJO N708B MIILS DCT KAYCC DCT KYLOH DCT NELIE Q75 BIZEX Q133 JFK` (1,055 NM, was 2,655). US pairs route on airways close to the great circle (KJFK–KORD 679 NM, KJFK–KLAX 2,166 NM at FL350).
- UK and Irish free-route airspace (FRA): the areas of UK AIP ENR 2.2 (Scottish FRA FL255–FL660, FRA West FL245–FL660) and Irish AIP ENR 2.2 (Shannon FIR/UIR/UTA FL075 and up, NOTA, SOTA, LARLA/TAKAS), and the FRA role of each ENR 4.4 point (entry, exit, intermediate, arrival and departure connecting). The graph gets a one-way `DCT` leg, type `fra`, from each E, D or I point to each I, X or A point of the same area when the leg stays inside the area and crosses no UK Non-standard Planning Zone (about 70,000 legs), limited to the area's levels. Every Shanwick boundary point now routes to and from EGLL, EHAM, EDDF, LFPG, EIDW, EGPF and EKCH within 25 % of the great circle (NASBA to EGLL 526 NM, was 28 % long; DOGAL to EGLL 553 NM). A route that uses them carries a note: the Route Availability Document is not checked.
- `airwayTypes` knows the types `nar` (North American Route) and `fra` (free-route leg); `get_airway` knows `nar`.
- `src/data/oceanic.json` is now `src/data/airway-supplement.json`, built by `scripts/build-airway-supplement.ts` (free-route areas in `scripts/free-route-airspace.ts`) and loaded lazily (~1.4 MB); the dataset in `metadata.sources` is `airway_supplement`.

### Fixed

- `find_enroute_route`: a leg to or from a coordinate point (neither end an airport) is flown direct, as an oceanic segment, instead of through whichever fixes the joins happened to touch; it no longer sets `isDirectFallback`.
- `find_enroute_route`: a cruise altitude also leaves out US airway segments whose minimum enroute altitude is higher (Victor airways at FL350, jet routes below FL180).
- `find_enroute_route`: anchors are chosen by the real route: the candidates include the fixes that lead toward the other end, and the shortest of up to eight anchor pairs wins. A North Atlantic point linked only by NARs (DOVEY) may be joined direct from a nearby fix.
- A place whose name the bundled graph already uses elsewhere on its airways (BGR, WHALE …) gets its own node instead of being dropped.

## [3.1.3] - 2026-12-13

### Added

- `find_enroute_route`: `avoidCountries` (ISO 3166-1 alpha-2 codes, e.g. `["RU", "BY"]`) and `avoidBufferNm` (default 12 NM, the territorial sea). The airway search leaves out every segment and join leg within that margin of the countries' land; the call fails, naming the leg, when the route still crosses one, and when a given point lies inside one. A note names what was avoided and where to look up closures (EASA CZIBs, FAA NOTAMs and SFARs); none is assumed.
- `find_enroute_route`: `countriesCrossed`, each country whose land the route overflies, with its entry point and distance along the route.
- `src/data/countries.ts` (`scripts/build-countries.ts`): Natural Earth 1:50m admin-0 countries, public domain, loaded on first use. No public FIR boundary dataset allows reuse (VATSpy is CC BY-SA and made for simulation), so these are countries, not FIRs.

## [3.1.2] - 2026-12-13

3.1.1 was not published; its changes ship here.

### Added

- `find_enroute_route` and `get_waypoint` read coordinates: ICAO Item 15c (`55N020W`, `5530N02000W`) and ARINC 424 five-character names (`5520N`, `55N20`, `N5520`). An oceanic track is routed by passing its points as waypoints.
- `find_enroute_route`: optional `cruiseLevel` (`F350`, `A045`, `S1130`, `M0840`). China metric levels are flown at their published flight levels (AIP China ENR 1.7: `S1130` = FL371); the briefing uses the same table.
- `src/data/oceanic.json` (`scripts/build-oceanic.ts`, AIRAC 2026-11-26): 322 Pacific and Atlantic ATS route segments from FAA NASR (public domain), including the North Pacific routes R220, R580 and A590, and the North Atlantic entry, exit and landfall points of the UK and Irish AIP ENR 4.4 (DOGAL, MALOT, ERAKA …). The snapshot's build had dropped every edge over 200 NM.
- A note when an airway route is more than 25 % longer than the great circle.

### Changed

- `get_notams` and the briefing read NOTAMs from [SkyLink](https://skylinkapi.com) (`SKYLINK_NOTAM_API_KEY`), with Notamify (`NOTAMIFY_API_KEY`) as the optional second source. Only sources with a key are tried. SkyLink answers for airports and FIRs; an airport's answer also carries its FIR's NOTAMs, and a note names them.
- `get_notams` now needs one of the two keys. Without one it fails and names both, and `AERO_TOOLS_HIDE_UNCONFIGURED=1` hides it. A `requiresEnv` entry `A|B` is met by either variable.
- `preferredSource` takes `auto`, `skylink` or `notamify`; `notams_online` is gone.

### Fixed

- US and Canadian airport pairs were always flown direct (KJFK–KORD, KBOS–KIAD, CYQX–CYUL): the US graph is split into 965 pieces and each end was anchored at its nearest fix, often a fragment of a few fixes. Routing now tries the eight nearest fixes at each end and anchors in a piece both ends share.
- An oceanic leg was one direct leg from departure to destination. Each side is now flown on its airways toward the other, and only the gap is direct.
- Magnetic courses are `null`, with a note, in the WMM blackout zone near the magnetic poles.

### Removed

- The notams.online scraper. The site now protects its API from bots with a page token, and its terms forbid automated scraping.

## [3.1.0] - 2026-12-10

### Added

- `get_weather_chart`: official WAFS charts returned as images for the calling model to read, with a reading guide.
  - `sigwx`: the SIGWX chart FL100-450 for EUR or the Middle East.
  - `winds_aloft`: wind/temperature charts for 1-3 flight levels along a route. WAFC London's EUR/NAT chart (ippc.no) when every point is on it; otherwise the smallest NOAA AWC WAFS area holding them (11 ICAO areas, FL050-FL630, F06-F36 from the latest run). Israel and Cyprus are off the WAFC London chart and get AWC area C.
  - The run and valid time used are given; images stop at 3.5 MB per response; `includeImage: false` returns URLs only.
- Image results: a tool may return `data.images` (`ToolImage`). `toMcpToolResult` and `toAnthropicToolResult` send each as an image block and keep the base64 out of the JSON text.
- Chart images are cached for 10 minutes and capped at 4 MB each.
- HTTP server, one token per caller: `AERO_MCP_TOKEN_HASHES_FILE`, a JSON file of `{"<label>": "<sha256 of token>"}`. It is re-read when it changes, so adding or revoking a caller needs no restart; a broken edit keeps the last good list. `AERO_MCP_AUTH_TOKEN` keeps working, as caller `default`.
- HTTP server: every request logs `mcp.request` with the caller's label, method and tool. `AERO_MCP_TOKEN_RATE_LIMIT` limits each caller after the token check (off by default), next to the per-IP limit before it.

### Changed

- **`analyze_sigwx_charts` no longer calls OpenAI and needs no key.** It returns the chart as an image (`images`) with a `readingGuide` for the calling model, instead of `reading` and `method`, plus the SIGMETs near the route as before. New `includeImage` parameter.
- `OPENAI_API_KEY` is no longer used anywhere; no public tool needs a key.
- `get_winds_aloft`'s `chart` and the briefing's wind chart point to a chart that shows the route: NOAA AWC area C for routes off the WAFC London chart (the Middle East), instead of a chart that does not show them.

### Fixed

- `calculate_weight_balance` and `generate_flight_briefing` were refused by Claude clients ("items must be object,boolean") and dropped from the tool list: `armRangeIn` was a tuple, written as draft-07 `items: [a, b]`. It is now an array of two numbers, sent the same way. A test checks that no tool schema uses the tuple form.

## [3.0.1] - 2026-12-08

### Added

- `generate_flight_briefing` is complete by default and plans from the aircraft type, date/time and route alone, as the original tool did:
  - the nav log, from the route string expanded from the bundled airway data, with GFS winds and temperatures at standard levels up to cruise;
  - fuel and times;
  - weight and balance on the type's built-in profile;
  - SIGWX and wind/temperature charts;
  - crew notes, and the ICAO flight plan form in the paper layout.
- `missingData` on the briefing: each item the user could supply, with an `ask` phrase. Required items left a section incomplete; optional ones replaced a typical or default value.
- Briefing overrides:
  - `performance`: cruise power setting, climb, descent, airport elevations;
  - `fuelPlan`: fuel on board, contingency, final reserve, alternate level;
  - `loading`: the `calculate_weight_balance` input, its profile defaulting to the flight's aircraft type.
- `calculate_weight_balance`:
  - typical profiles for 22 more types (DA40 … E190, including the C650), labelled unverified;
  - the ICAO designators C172, C182, P28A and PA28 map to the verified profiles;
  - the empty weight is optional (a typical one stands in, flagged);
  - `profileOverrides` changes any station, limit, fuel figure or envelope of the profile in use;
  - `aircraft.isVerified` and `aircraft.overrides` in the result.
- `generate_nav_log`:
  - `descent.angleDeg` as an alternative to `descent.rateFpm`;
  - a `cruise.powerSetting` label, shown with the cruise figures;
  - wind levels may carry a position, and each leg uses the forecast nearest it;
  - `cruise` in the result.
- `get_aircraft_performance`: `typicalCruiseFuelFlowPph` per match.

### Fixed

- Route points with the same name in two places resolve to the copy on the airway graph nearest the neighbouring point (DIVLA, SISPI).

## [3.0.0] - 2026-12-08

Initial public release; earlier versions were private.
