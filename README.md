# ai-aero-tools

Aviation tools for AI agents: 58 tools for weather, NOTAMs, routing, airports, aircraft performance, flight-planning calculations, flight documents, regulations and maps. Each tool takes one JSON object and returns `{ success, data }` or `{ success: false, error }`, so any model that can call functions can use it alone or chain it with the others.

**Who it's for:** pilots and flight schools, general and business aviation, dispatchers at airlines and other air operators, and developers building for them. It covers preflight planning, aviation weather (METAR, TAF, SIGMET), and the questions behind good aeronautical decision making.

![A pilot asks for an IFR flight from Athens to Thessaloniki in a Cessna 172S. Five tools return the airway route, a map, the weather, a full briefing and the NOTAMs. The summary gives time, fuel and weight, warns that a runway at Thessaloniki is closed on arrival, and lists what still has to be checked.](docs/images/demo.gif)

_Real tool output from 30 December 2026, replayed. The request and tool calls are scripted by [scripts/build-demo.ts](scripts/build-demo.ts), with no AI model. NOTAMs need a key._

> [!WARNING]
> **For planning and study, not operational navigation.** Live data can be late, incomplete or wrong, and the airway data is a frozen snapshot, already out of date. Verify everything against official sources. The pilot in command decides.

- **Agent skill** that teaches your assistant to use the tools like a careful dispatcher: plan a flight, watch it for changes, or challenge the plan. See [below](#the-skill-more-than-a-toolbox).
- **MCP server** for Claude Desktop, Claude Code, Cursor or any MCP client: stdio by default, or Streamable HTTP with Docker.
- **Library** with the tools in OpenAI function-calling format, adapters for the Anthropic Messages API and MCP, and a handler for each tool.
- **No key needed** for any tool but `get_notams`, which needs a SkyLink or Notamify key (without one, the briefing leaves its NOTAM section out with a note). The chart tools return the chart images for your model to read; an API Ninjas key is an optional upgrade.

## The skill: more than a toolbox

Tools give an assistant facts. The [`aero-tools` skill](skills/aero-tools/SKILL.md) teaches it how to work with them: which source answers which question, which tools to chain, and to say what it couldn't check. Six of its recipes are ready-made commands:

| Command             | What your assistant does                                                               |
| ------------------- | -------------------------------------------------------------------------------------- |
| `challenge-plan`    | Questions you on every weak point of your plan, in rounds, with figures from the tools |
| `watch-flight`      | Checks again until departure, and speaks up only when something changes                |
| `brief-assumptions` | Lists what has to stay true for the plan to work, and checks whether it does now       |
| `cross-check-ofp`   | Compares an operational flight plan with current weather, NOTAMs and its own sums      |
| `plan-flight`       | Plans a VFR or IFR flight: route, winds, fuel, NOTAMs and documents                    |
| `quick-weather`     | Gives flight category, wind, trend and hazards at one or more airports                 |

In Claude Code, for example:

```text
/aero:challenge-plan LLBG to LCLK tomorrow 0800Z, C172, VFR
```

None of them ends in "go": that decision stays with the pilot. `watch-flight` repeats its checks through your client's own scheduler, if it has one.

![The challenge-plan command is given the same flight. The assistant makes 33 tool calls, then asks about the airport slot, the closed runway at Thessaloniki and an engine failure over water, each with a recommended answer.](docs/images/skill-demo.gif)

_Excerpt of a real run with Claude Opus 5.6, shortened in time. [Read the whole first round](docs/challenge-plan-example.md)._

**Nothing extra to install.** The MCP server delivers the whole skill to clients that load skills from servers, and the six commands to clients that support MCP prompts ([which clients](docs/mcp.md#the-agent-skill)). To copy it into Claude Code by hand instead:

```bash
git clone --depth 1 https://github.com/orad86/ai-aero-tools.git
mkdir -p ~/.claude/skills && cp -R ai-aero-tools/skills/aero-tools ~/.claude/skills/
```

## When it helps

Measured with one model (`gpt-6.2-sol`) on ten complete preflight briefings of 12 or 13 items each:

|                      | No tools  | Web search and code | ai-aero-tools |
| -------------------- | --------- | ------------------- | ------------- |
| Whole briefing right | 0 of 10   | 0 of 10             | 10 of 10      |
| Items right          | 26 of 123 | 84 of 123           | 123 of 123    |
| Cost per briefing    | $0.007    | $0.37               | $0.08         |

- **Use it** when an agent needs several current facts at once, or a forecast wind to calculate time and fuel with.
- **You may not need it** for a single weather report, where web search does about as well, or for formulas and US rules, which the model got right with no tools.

One run on flights chosen by the author. Method, limits and what was corrected: [bench/README.md](bench/README.md#when-are-the-tools-useful).

## Quick start

### MCP: Claude Desktop, Cursor and other clients

```json
{
  "mcpServers": {
    "aero": {
      "command": "npx",
      "args": ["-y", "ai-aero-tools"]
    }
  }
}
```

Claude Desktop reads this from `claude_desktop_config.json` (Settings → Developer → Edit Config); Cursor from `.cursor/mcp.json`. Optional keys go in an `"env"` block (see [Configuration](#configuration)).

### MCP: Claude Code

```bash
claude mcp add aero -- npx -y ai-aero-tools
```

Then ask, for example: _"What are the METAR and TAF for LLBG, and what is the crosswind on runway 12?"_

More clients, the tool filters, keys and troubleshooting: [docs/mcp.md](docs/mcp.md). Ready-made configs: [examples/mcp/](examples/mcp/).

### Try it on Glama

[![ai-aero-tools MCP server](https://glama.ai/mcp/servers/orad86/ai-aero-tools/badges/score.svg)](https://glama.ai/mcp/servers/orad86/ai-aero-tools)

See every tool and its quality score on the [ai-aero-tools page on Glama](https://glama.ai/mcp/servers/orad86/ai-aero-tools), or test the server online with [MCP Inspector](https://glama.ai/mcp/inspector) before you install it.

### Library

```bash
npm install ai-aero-tools
```

```ts
import { handlers } from "ai-aero-tools";

const metar = await handlers.get_metar_taf({ icao: "LLBG" });
const route = await handlers.find_enroute_route({
  waypoints: ["LCLK", "LGAV"],
  cruiseAltitudeFt: 38000,
});
if (route.success) console.log(route.data.routeString, route.data.totalDistanceNm);
```

With the **Anthropic** Messages API:

```ts
import Anthropic from "@anthropic-ai/sdk";
import { handlers, tools, toAnthropicTools, toAnthropicToolResult } from "ai-aero-tools";

const client = new Anthropic();
const messages: Anthropic.MessageParam[] = [
  { role: "user", content: "Plan an airway route from LCLK to LGAV at FL380." },
];

for (;;) {
  const response = await client.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    tools: toAnthropicTools(tools),
    messages,
  });
  messages.push({ role: "assistant", content: response.content });
  if (response.stop_reason !== "tool_use") break;

  // Run every tool call of the turn and answer them all in one user message.
  const results = await Promise.all(
    response.content
      .filter((block) => block.type === "tool_use")
      .map(async (block) =>
        toAnthropicToolResult(block.id, await handlers[block.name](block.input)),
      ),
  );
  messages.push({ role: "user", content: results });
}
```

A complete version, with error handling, a turn limit and server-side fallback on a declined request, is in [examples/anthropic-tool-use.ts](examples/anthropic-tool-use.ts).

With the **OpenAI** Chat Completions API, `tools` is already in the right format:

```ts
import OpenAI from "openai";
import { handlers, tools } from "ai-aero-tools";

const openai = new OpenAI();
const messages: OpenAI.ChatCompletionMessageParam[] = [
  { role: "user", content: "Sunrise and sunset at LLBG tomorrow?" },
];
const response = await openai.chat.completions.create({ model: "gpt-4.1", messages, tools });
for (const call of response.choices[0].message.tool_calls ?? []) {
  const result = await handlers[call.function.name](JSON.parse(call.function.arguments));
  // send back as { role: "tool", tool_call_id: call.id, content: JSON.stringify(result) }
}
```

### Choosing tools

```ts
import { createTools } from "ai-aero-tools";

// Some domains, without some tools, and without tools whose required key is missing
const { tools, handlers } = createTools({
  domains: ["weather", "airspace"],
  exclude: ["get_aviation_news"],
  hideUnconfigured: true,
});

// One domain, imported on its own
import { calculateE6bTool } from "ai-aero-tools/flight-planning";
```

Domains: `weather`, `navigation`, `airspace`, `aircraft`, `flight_planning`, `intelligence`, `utilities`, `visualization` (the subpath entry points use dashes: `ai-aero-tools/flight-planning`). The bundled datasets load on first use, so importing one domain stays light. The MCP server takes the same filters from `AERO_TOOLS_DOMAINS`, `AERO_TOOLS_EXCLUDE` and `AERO_TOOLS_HIDE_UNCONFIGURED=1`.

### Run as a server

```bash
export AERO_MCP_AUTH_TOKEN=$(openssl rand -hex 32)
npx -y ai-aero-tools --http          # http://127.0.0.1:3000/mcp, health at /health

# or with Docker
docker run -d -e AERO_MCP_AUTH_TOKEN -p 127.0.0.1:3000:3000 ghcr.io/orad86/ai-aero-tools

claude mcp add --transport http aero http://localhost:3000/mcp \
  --header "Authorization: Bearer $AERO_MCP_AUTH_TOKEN"
```

The HTTP server refuses to start without a token (unless `--no-auth`), binds to loopback unless `HOST` is set, checks the Host header, rate-limits each client (60 requests a minute by default), caps request bodies at 1 MB and keeps CORS off unless `AERO_MCP_CORS_ORIGINS` is set. Options, security notes and platform recipes: [docs/deployment.md](docs/deployment.md).

## Tools

The parameters, keys and hosts of every tool are in [docs/tools-reference.md](docs/tools-reference.md), generated from the definitions. What each tool returns, its method, sources and limits: [docs/tools-guide.md](docs/tools-guide.md). The flight-planning calculators, `calculate_e6b` and the map renderers have their own guides: [flight-planning-tools.md](docs/flight-planning-tools.md), [e6b-tool.md](docs/e6b-tool.md), [visualization-tools.md](docs/visualization-tools.md).

<!-- prettier-ignore-start -->
<!-- tools:start (generated by npm run docs:tools) -->
| Domain | Tool | What it does | Keys |
|---|---|---|---|
| Weather & Environment | [`get_metar_taf`](docs/tools-reference.md#get_metar_taf) | Latest METAR and current TAF for an airport from NOAA's Aviation Weather Center, raw and decoded | — |
| Weather & Environment | [`get_weather_forecast`](docs/tools-reference.md#get_weather_forecast) | Hourly model forecast (Open-Meteo) for up to 10 airports or points over a window of up to 48 hours | — |
| Weather & Environment | [`calculate_forecast_accuracy`](docs/tools-reference.md#calculate_forecast_accuracy) | How the surface wind forecast one day ahead by a weather model (Open-Meteo, not the TAF) compared with the METARs at an airport over past months or years | — |
| Weather & Environment | [`check_precipitation`](docs/tools-reference.md#check_precipitation) | Checks the latest weather radar composite (RainViewer) for precipitation within a radius of a point | — |
| Weather & Environment | [`calculate_cloud_base`](docs/tools-reference.md#calculate_cloud_base) | Estimate the base of convective (cumuliform) cloud from the surface temperature–dew point spread: 400 ft per °C (FAA Pilot's Handbook of Aeronautical Knowledge) | — |
| Weather & Environment | [`calculate_rvr_conversion`](docs/tools-reference.md#calculate_rvr_conversion) | Convert between reported meteorological visibility and RVR by ICAO Doc 9365 (Manual of All-Weather Operations) Appendix E, Table E-1: CMV (converted meteorological visibility, equivalent to an RVR) = visibility × 1.0, 1.5 or 2.0 by lighting and day or night | — |
| Weather & Environment | [`get_winds_aloft`](docs/tools-reference.md#get_winds_aloft) | Forecast wind and temperature at a flight level for up to 20 points, from NOAA GFS (via Open-Meteo), interpolated between pressure levels at the flight level's standard pressure | — |
| Weather & Environment | [`analyze_sigwx_charts`](docs/tools-reference.md#analyze_sigwx_charts) | Returns the WAFS significant weather (SIGWX) chart for a route as an image for you to read, with a reading guide naming the route, plus the official SIGMETs in force near it | — |
| Weather & Environment | [`get_weather_chart`](docs/tools-reference.md#get_weather_chart) | Fetches official WAFS charts and returns them as images for you to read, with a reading guide | — |
| Weather & Environment | [`detect_weather_hazards`](docs/tools-reference.md#detect_weather_hazards) | Lists weather hazards at and around an airport from official reports (NOAA Aviation Weather Center): thunderstorms, freezing precipitation, hail, squalls, volcanic ash, dust or sand storms, IFR / LIFR conditions, wind shear and gusts in the METAR and TAF; an observation worse than the TAF forecast; SIGMETs within radiusNm; and pilot reports of moderate or greater turbulence or icing | — |
| Weather & Environment | [`get_briefing_changes`](docs/tools-reference.md#get_briefing_changes) | Compares the current TAFs, SIGMETs and NOTAMs with those of an earlier briefing | `SKYLINK_NOTAM_API_KEY` (optional), `NOTAMIFY_API_KEY` (optional) |
| Weather & Environment | [`generate_weather_charts`](docs/tools-reference.md#generate_weather_charts) | Lays out weather chart images (e.g. SIGWX and wind charts) as an HTML fragment with titles, validity, captions and sources, the images embedded as data URLs | — |
| Weather & Environment | [`generate_flight_briefing`](docs/tools-reference.md#generate_flight_briefing) | Generate a complete flight briefing document for a flight given inline | `SKYLINK_NOTAM_API_KEY` (optional), `NOTAMIFY_API_KEY` (optional) |
| Navigation & Routing | [`find_enroute_route`](docs/tools-reference.md#find_enroute_route) | Find the shortest airway route through two or more points (A* over the bundled airway graph, most complete for Europe, the Middle East, North Africa, Asia and the US with the North American Routes; Canada's domestic airways and others can be missing, and a note says when a route is much longer than the great circle) | — |
| Navigation & Routing | [`get_oceanic_tracks`](docs/tools-reference.md#get_oceanic_tracks) | Get the North Atlantic organised tracks (NAT OTS) currently in force and the next set, from the FAA's copy of the Shanwick (westbound, day) and Gander (eastbound, night) track messages | — |
| Navigation & Routing | [`find_cvfr_route`](docs/tools-reference.md#find_cvfr_route) | Find the shortest Israeli domestic VFR route through the published CVFR corridors (IAA AIP reporting points and VFR routes) | — |
| Navigation & Routing | [`find_airway_exit_fixes`](docs/tools-reference.md#find_airway_exit_fixes) | Find airway fixes near a departure airport where a route can join the airway network, from the bundled airway graph (most complete for Europe, the Middle East, North Africa and the US) | — |
| Navigation & Routing | [`find_airway_entry_fixes`](docs/tools-reference.md#find_airway_entry_fixes) | Find airway fixes near a destination airport where a route can leave the airway network, from the bundled airway graph (most complete for Europe, the Middle East, North Africa and the US) | — |
| Navigation & Routing | [`generate_nav_log`](docs/tools-reference.md#generate_nav_log) | Navigation log (OFP style) for a route given as points, with the aircraft's own performance | — |
| Navigation & Routing | [`calculate_minimum_safe_altitude`](docs/tools-reference.md#calculate_minimum_safe_altitude) | Calculate a terrain clearance altitude around a point: the highest terrain within radiusNm (read from open elevation tiles: SRTM and other public DEMs) plus clearanceFt (1000, or 2000 in mountainous areas), rounded up to 100 ft | — |
| Navigation & Routing | [`get_waypoint`](docs/tools-reference.md#get_waypoint) | Look up a waypoint, fix, navaid or airport by exact identifier, or list the points within a radius of a position, from bundled data (waypoint database, every fix the FAA publishes, airway points, airport database, and the Israeli CVFR reporting points when includeCvfr is set) | — |
| Navigation & Routing | [`get_navaid`](docs/tools-reference.md#get_navaid) | Look up a radio navigation aid by identifier in the bundled waypoint database | — |
| Navigation & Routing | [`get_airway`](docs/tools-reference.md#get_airway) | Get an airway's fixes in order from the bundled airway graph (most complete for Europe, the Middle East, North Africa and the US) | — |
| Navigation & Routing | [`find_airways_by_waypoint`](docs/tools-reference.md#find_airways_by_waypoint) | List the airways that pass a fix or navaid, from the bundled airway graph (most complete for Europe, the Middle East, North Africa and the US) | — |
| Airspace & Airports | [`get_airport`](docs/tools-reference.md#get_airport) | Look up one airport by ICAO code | — |
| Airspace & Airports | [`find_nearby_airports`](docs/tools-reference.md#find_nearby_airports) | Find airports within a radius of an airport (icao) or a point (latitude + longitude), from the bundled OurAirports data, with no network | — |
| Airspace & Airports | [`get_notams`](docs/tools-reference.md#get_notams) | Get the NOTAMs in force and upcoming for an airport or FIR/UIR by ICAO code (e.g. LLBG, LLLL) | `SKYLINK_NOTAM_API_KEY` or `NOTAMIFY_API_KEY` |
| Airspace & Airports | [`get_airport_traffic`](docs/tools-reference.md#get_airport_traffic) | Live aircraft within a radius of an airport (default 20 NM) from community ADS-B data (adsb.lol, then adsb.fi, then OpenSky) | — |
| Airspace & Airports | [`get_runway_in_use`](docs/tools-reference.md#get_runway_in_use) | Work out which runway directions are in use at an airport: aircraft seen landing and taking off in live ADS-B data (within 10 NM, lined up with a runway), next to the direction the surface wind favours | — |
| Airspace & Airports | [`get_airspace_density`](docs/tools-reference.md#get_airspace_density) | Count live aircraft in a circle (latitude, longitude, radiusNm default 50) from community ADS-B data (adsb.lol, then adsb.fi, then OpenSky), optionally between minAltitudeFt and maxAltitudeFt (pressure altitude) | — |
| Aircraft Performance & Weight | [`get_aircraft_performance`](docs/tools-reference.md#get_aircraft_performance) | Aircraft type characteristics from the bundled FAA Aircraft Characteristics Database (388 types: approach speed and category, wake category, MTOW / MLW, dimensions, engines), plus cruise speed, range, ceiling and field lengths from API Ninjas when API_NINJAS_KEY is set | `API_NINJAS_KEY` (optional) |
| Aircraft Performance & Weight | [`get_aircraft_position`](docs/tools-reference.md#get_aircraft_position) | Live position and state of one aircraft from community ADS-B / MLAT networks (adsb.lol, adsb.fi; OpenSky for icao24) | — |
| Aircraft Performance & Weight | [`calculate_weight_balance`](docs/tools-reference.md#calculate_weight_balance) | Weight and balance for one loading: ramp, takeoff, landing and zero-fuel weights and CG, checked against the CG envelope, maximum weights, station and baggage limits and usable fuel | — |
| Flight Planning & Risk | [`calculate_e6b`](docs/tools-reference.md#calculate_e6b) | E6B flight computer | — |
| Flight Planning & Risk | [`calculate_pet`](docs/tools-reference.md#calculate_pet) | Point of equal time (PET): where continuing to the destination and returning to the departure take the same time | — |
| Flight Planning & Risk | [`calculate_pnr`](docs/tools-reference.md#calculate_pnr) | Point of no return (PNR): the furthest point from which the aircraft can still return to the departure with its reserve intact | — |
| Flight Planning & Risk | [`calculate_glide_range`](docs/tools-reference.md#calculate_glide_range) | Engine-out glide range from a position and altitude, and which candidate airports are in reach | — |
| Flight Planning & Risk | [`detect_overwater_segments`](docs/tools-reference.md#detect_overwater_segments) | Finds where a route crosses open water, using bundled Natural Earth coastlines (~1 km accuracy, no network) | — |
| Flight Planning & Risk | [`check_flight_compliance`](docs/tools-reference.md#check_flight_compliance) | Checks a planned airplane flight against fuel and IFR-alternate rules: 14 CFR 91.151 / 91.167 (and 135.209 / 135.223 / 121.639) for fuel and 91.169 (1-2-3 rule, standard alternate minimums); operationType part121_flag applies 121.645(b) (10 % of en-route time, alternate, 30 min holding) and icao the ICAO Annex 6 / EASA CAT.OP.MPA.181 basic scheme (taxi, trip, contingency %, alternate, 30 min final reserve) | — |
| Flight Planning & Risk | [`detect_icing_risk`](docs/tools-reference.md#detect_icing_risk) | Rule-of-thumb airframe icing assessment: grades each cloud layer in the 0 to -40 °C band by temperature, cloud type and precipitation, adds icing PIREPs, and compares the worst icing with the aircraft's ice protection | — |
| Flight Planning & Risk | [`compare_diversions`](docs/tools-reference.md#compare_diversions) | Scores and ranks diversion airports from the current position: distance, weather against rough approach minimums, runway length, fuel on arrival and facilities, weighted by urgency (normal/urgent/emergency) | — |
| Flight Planning & Risk | [`calculate_optimal_altitude`](docs/tools-reference.md#calculate_optimal_altitude) | Compares candidate cruise levels by wind-corrected ground speed and, when fuel flows are given, by nautical miles per pound | — |
| Flight Planning & Risk | [`calculate_fuel_profile`](docs/tools-reference.md#calculate_fuel_profile) | Climb, cruise and descent fuel and time for a route, with top-of-climb and top-of-descent distances; on a short route it finds the highest altitude the distance allows | — |
| Flight Planning & Risk | [`find_weather_deviation`](docs/tools-reference.md#find_weather_deviation) | Finds lateral deviations around circular weather hazards on a route at the cruise level, keeping a clearance (at least 20 NM from severe thunderstorms, per AC 00-24C), and an altitude alternative when a band of usable levels is given | — |
| Flight Planning & Risk | [`compare_speed_profiles`](docs/tools-reference.md#compare_speed_profiles) | Compares cruise power settings over a route: wind-corrected ground speed, trip time, trip fuel and fuel on landing for each, the time-for-fuel trade-off, and a recommendation (fastest option that lands with the reserve plus 10%) | — |
| Flight Planning & Risk | [`calculate_flight_duty_period`](docs/tools-reference.md#calculate_flight_duty_period) | Flightcrew duty limits under 14 CFR Part 117 (US Part 121 passenger operations) for one flight duty period (FDP) | — |
| Flight Planning & Risk | [`calculate_cold_temperature_correction`](docs/tools-reference.md#calculate_cold_temperature_correction) | Correct published minimum altitudes for low temperature with the ICAO PANS-OPS equation behind its cold temperature table (Doc 8168 Vol III 4.3.3, Table 2-4-1) | — |
| Flight Planning & Risk | [`check_plan_assumptions`](docs/tools-reference.md#check_plan_assumptions) | Checks whether the assumptions behind a flight plan still hold, each with the caller's own limits and time window | `SKYLINK_NOTAM_API_KEY` (optional), `NOTAMIFY_API_KEY` (optional) |
| Flight Planning & Risk | [`generate_flight_plan`](docs/tools-reference.md#generate_flight_plan) | Generate an ICAO flight plan (ICAO Doc 4444) from a flight given inline: aircraft, rules, aerodromes, off-block time, speed, level, route, EET, alternates, Field 18 and Field 19 | — |
| Flight Planning & Risk | [`generate_general_declaration`](docs/tools-reference.md#generate_general_declaration) | Generate an ICAO Annex 9 General Declaration (Gen Dec) for a flight given inline, with the direction (outward or inward), operator name and address, crew (exactly one PIC), passenger counts (checked against the direction), optional manifest, cargo and health declaration | — |
| Knowledge & Intelligence | [`search_cfr_regulations`](docs/tools-reference.md#search_cfr_regulations) | Search the current text of 14 CFR (U.S. FAA regulations, Title 14) on the eCFR. Inputs: query, optional part (e.g. 91) and maxResults | — |
| Knowledge & Intelligence | [`get_cfr_section`](docs/tools-reference.md#get_cfr_section) | Full current text of one 14 CFR section or appendix (U.S. FAA regulations) from the eCFR. Inputs: section (e.g. 91.151), or part with appendix as search_cfr_regulations names it (e.g. part 91, 'Appendix D to Part 91'); optional maxChars (default 20000) | — |
| Knowledge & Intelligence | [`get_aviation_news`](docs/tools-reference.md#get_aviation_news) | Recent aviation news from publishers' RSS feeds (AvWeb, AOPA, FAA press releases, Flying, Simple Flying, AeroTime, The Aviationist, Flightradar24 blog), newest first | — |
| Knowledge & Intelligence | [`search_knowledge_base`](docs/tools-reference.md#search_knowledge_base) | Search a deployment's own knowledge base (a training library, an ops manual, a product's documentation) over HTTP. Inputs: collection (the deployment's own vocabulary for which part to search, e.g. a course id), query, optional maxResultsCount | `AERO_KNOWLEDGE_BASE_URL`, `AERO_KNOWLEDGE_BASE_API_KEY` |
| Utilities | [`get_sunrise_sunset`](docs/tools-reference.md#get_sunrise_sunset) | Sunrise, sunset, start and end of civil twilight and solar noon (ISO 8601 UTC) for a latitude, longitude and day, plus dayLengthMin | — |
| Visualization | [`render_route_map`](docs/tools-reference.md#render_route_map) | Draw a route on a Web Mercator map: legs as great circles, departure, destination, the points between and optional alternates, over OpenStreetMap tiles (includeBasemap) | — |
| Visualization | [`render_vertical_profile`](docs/tools-reference.md#render_vertical_profile) | Draw the side view of a flight: the planned profile (profilePoints: distanceNm, altitudeFt, identifier) over optional terrain (distanceNm, elevationFt), weatherZones, airspaceZones (distance and floorFt/ceilingFt bands) and winds (WMO barbs) | — |
| Visualization | [`render_notam_map`](docs/tools-reference.md#render_notam_map) | Draw NOTAMs on a map: Q-line circles, E) polygons and extra circles, numbered and coloured by category (critical / operational / informational, from the ICAO NOTAM code) or by location, over OpenStreetMap tiles (includeBasemap) | — |
<!-- tools:end -->
<!-- prettier-ignore-end -->

Tools that write a document (`generate_*`, `calculate_weight_balance`) return a complete HTML page in `data.formattedHtml`; the `render_*` tools return `data.svg` and `data.html`. The flight-planning calculators (all but `check_plan_assumptions`), `generate_nav_log`, `generate_flight_plan`, `generate_general_declaration` and the `render_*` tools make no network calls (the maps only link their tiles): give them the data, from other tools or your own.

## Configuration

Nothing is required. Every variable is optional; `get_notams` needs one of the two NOTAM keys:

| Variable                                                                                                                                                                                           | Effect                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SKYLINK_NOTAM_API_KEY`                                                                                                                                                                            | NOTAMs for `get_notams` and the briefing from [SkyLink](https://skylinkapi.com) (FAA SWIM feed; airports and FIRs worldwide where the FAA receives them, strongest in the US) |
| `NOTAMIFY_API_KEY`                                                                                                                                                                                 | NOTAMs from [Notamify](https://notamify.com); with both keys, the fallback of SkyLink (or the first source with `preferredSource: "notamify"`)                                |
| `API_NINJAS_KEY`                                                                                                                                                                                   | `get_aircraft_performance` adds API Ninjas figures to the FAA aircraft data                                                                                                   |
| `AERO_MAP_TILE_URL`                                                                                                                                                                                | Tile server for the maps, serving `{z}/{x}/{y}.png` (default `https://tile.openstreetmap.org`); may be a same-origin path such as `/api/tiles`                                |
| `AERO_MAP_EMBED_TILES=true`                                                                                                                                                                        | Fetch the map tiles and embed them in the SVG (for PDFs and offline viewing) instead of linking them                                                                          |
| `AERO_CACHE_DYNAMODB_TABLE`                                                                                                                                                                        | Cache NOTAM responses in this DynamoDB table (with the AWS SDK's usual credentials); off when unset. `AERO_CACHE_DISABLED=true` turns it off                                  |
| `AERO_TOOLS_DOMAINS`, `AERO_TOOLS_EXCLUDE`, `AERO_TOOLS_HIDE_UNCONFIGURED`                                                                                                                         | Which tools the MCP server lists (see [Choosing tools](#choosing-tools))                                                                                                      |
| `AERO_MCP_AUTH_TOKEN`, `AERO_MCP_TOKEN_HASHES_FILE`, `AERO_MCP_ALLOWED_HOSTS`, `AERO_MCP_RATE_LIMIT`, `AERO_MCP_TOKEN_RATE_LIMIT`, `AERO_MCP_CORS_ORIGINS`, `AERO_MCP_TRUST_PROXY`, `HOST`, `PORT` | HTTP server settings ([docs/deployment.md](docs/deployment.md))                                                                                                               |
| `AERO_LOG_LEVEL`                                                                                                                                                                                   | `debug`, `info` (default), `warn` or `error`. Logs are JSON lines; the MCP server writes them to stderr                                                                       |

A server that holds `SKYLINK_NOTAM_API_KEY`, `NOTAMIFY_API_KEY` or `API_NINJAS_KEY` pays for every caller's requests: keep the HTTP server private or behind your own auth. [.env.example](.env.example) lists every variable.

## Data and its limits

- **The navigation data is frozen.** The airway graph, waypoints and navaids are a snapshot built on 2026-05-03 from airac.net, which has since shut down. It goes out of date with every AIRAC cycle; results carry `metadata.sources` with the build date and a staleness warning. Coverage is best in Europe, the Middle East, North Africa and Asia. The US airways (with their minimum enroute and maximum altitudes), the North American Routes, the oceanic routes, the North Atlantic entry points and the UK and Irish free-route airspace are added from FAA NASR and the UK and Irish AIPs, AIRAC 2026-11-26 (`src/data/airway-supplement.json`, rebuilt each cycle). Every fix the FAA publishes is added too, AIRAC 2026-12-24 (`src/data/us-fixes.json`). Canada's domestic airways are incomplete, so routes there can be longer than ATC would give (a note says so). There are no SIDs, STARs or navaid frequencies.
- **Live sources** (aviationweather.gov, Open-Meteo, RainViewer, SkyLink / Notamify, the FAA North Atlantic track feed, adsb.lol / adsb.fi / OpenSky, eCFR, publisher RSS feeds) answer when they answer: a tool says which source it used, and fails with the reason when none did.
- **Defaults are labelled.** Where a source has no value, the field is null with a note. Weight and balance uses built-in profiles verified against the aircraft's POH or TCDS (C152, C152 long-range, C172S, C182T, PA-28-181), typical profiles for 22 more types (labelled unverified), or the profile you give. Where the briefing uses a typical or default value, it says so and lists the data to ask the user for.

The bundled datasets and live sources, with their licences and attribution, are listed in [DATA-SOURCES.md](DATA-SOURCES.md). Some sources limit commercial use (adsb.fi, OpenSky Network, RainViewer, the free Open-Meteo API): check their terms before you build a commercial service on them.

## Roadmap and contributing

The goal: ask any AI assistant to plan a flight, anywhere in the world, and get a complete briefing you can check. [ROADMAP.md](ROADMAP.md) shows what works at each step of a flight and what is missing.

- **Pilots and dispatchers, no code needed:** [plan a flight you know and compare the briefing](https://github.com/orad86/ai-aero-tools/issues/80).
- **Developers:** pick a [good first issue](https://github.com/orad86/ai-aero-tools/labels/good%20first%20issue).

## Development

```bash
npm ci
npm run build          # TypeScript and data files to dist/
npm test               # vitest
npm run lint           # ESLint (strict rules on the reviewed tools and utilities)
npm run docs:tools     # regenerate docs/tools-reference.md and the table above
npm run examples       # type-check the examples and run the keyless ones
npm run bench:check    # check the benchmark answer key against the tools
```

How it fits together: [docs/architecture.md](docs/architecture.md). Where the bundled data comes from and how to rebuild it: [docs/data-pipeline.md](docs/data-pipeline.md). Runnable examples: [examples/](examples/). Whether the tools improve a model's answers: [bench/](bench/).

New tools are declared with `defineTool` and a zod schema: read [CONTRIBUTING.md](CONTRIBUTING.md), [docs/conventions.md](docs/conventions.md) and [docs/tool-review-checklist.md](docs/tool-review-checklist.md). To report a security issue, see [SECURITY.md](SECURITY.md).

## License

Code: [MIT](LICENSE). Bundled data keeps its sources' licences; see [NOTICE](NOTICE) and [DATA-SOURCES.md](DATA-SOURCES.md). Map tiles © OpenStreetMap contributors.
