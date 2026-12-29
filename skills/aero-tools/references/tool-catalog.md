# Tool catalog

One line per tool, by domain. Parameters, bounds and examples: [docs/tools-reference.md](https://github.com/orad86/ai-aero-tools/blob/main/docs/tools-reference.md); returns, method and limits: [docs/tools-guide.md](https://github.com/orad86/ai-aero-tools/blob/main/docs/tools-guide.md) (look up only the tool you need).

## Weather & Environment

- `get_metar_taf`: Latest METAR and current TAF for an airport from NOAA's Aviation Weather Center, raw and decoded
- `get_weather_forecast`: Hourly model forecast (Open-Meteo) for up to 10 airports or points over a window of up to 48 hours
- `check_precipitation`: Checks the latest weather radar composite (RainViewer) for precipitation within a radius of a point
- `calculate_cloud_base`: Estimate the base of convective (cumuliform) cloud from the surface temperature–dew point spread: 400 ft per °C (FAA Pilot's Handbook of Aeronautical Knowledge)
- `get_winds_aloft`: Forecast wind and temperature at a flight level for up to 20 points, from NOAA GFS (via Open-Meteo), interpolated between pressure levels at the flight level's standard pressure
- `analyze_sigwx_charts`: Returns the WAFS significant weather (SIGWX) chart for a route as an image for you to read, with a reading guide naming the route, plus the official SIGMETs in force near it
- `get_weather_chart`: Fetches official WAFS charts and returns them as images for you to read, with a reading guide
- `detect_weather_hazards`: Lists weather hazards at and around an airport from official reports (NOAA Aviation Weather Center): thunderstorms, freezing precipitation, hail, squalls, volcanic ash, dust or sand storms, IFR / LIFR conditions, wind shear and gusts in the METAR and TAF; an observation worse than the TAF forecast; SIGMETs within radiusNm; and pilot reports of moderate or greater turbulence or icing
- `calculate_rvr_conversion`: Convert between reported visibility and RVR (CMV, ICAO Doc 9365 Table E-1) by lighting and day or night, and check an RVR minimum. Not for take-off, nor when RVR is reported
- `get_briefing_changes`: Compares the current TAFs, SIGMETs and NOTAMs with those of an earlier briefing (`sinceUtc`, and `previousNotams` from an earlier answer), and lists missing or overdue reports _(server key, for NOTAMs only: `SKYLINK_NOTAM_API_KEY` or `NOTAMIFY_API_KEY`)_
- `calculate_forecast_accuracy`: How the surface wind forecast one day ahead by a weather model (Open-Meteo, not the TAF) compared with the METARs at an airport over past months or years, by season and time of day. Wind only
- `generate_weather_charts`: Lays out weather chart images (e.g. SIGWX and wind charts) as an HTML fragment with titles, validity, captions and sources, the images embedded as data URLs
- `generate_flight_briefing`: Generate a complete flight briefing document for a flight given inline _(server key: `SKYLINK_NOTAM_API_KEY` (optional), `NOTAMIFY_API_KEY` (optional))_

## Navigation & Routing

- `find_enroute_route`: Find the shortest airway route through two or more points (A* over the bundled airway graph, most complete for Europe, the Middle East, North Africa, Asia and the US with the North American Routes; Canada's domestic airways and others can be missing, and a note says when a route is much longer than the great circle)
- `get_oceanic_tracks`: Get the North Atlantic organised tracks (NAT OTS) currently in force and the next set, from the FAA's copy of the Shanwick (westbound, day) and Gander (eastbound, night) track messages
- `find_cvfr_route`: Find the shortest Israeli domestic VFR route through the published CVFR corridors (IAA AIP reporting points and VFR routes)
- `find_airway_exit_fixes`: Find airway fixes near a departure airport where a route can join the airway network, from the bundled airway graph (most complete for Europe, the Middle East, North Africa and the US)
- `find_airway_entry_fixes`: Find airway fixes near a destination airport where a route can leave the airway network, from the bundled airway graph (most complete for Europe, the Middle East, North Africa and the US)
- `generate_nav_log`: Navigation log (OFP style) for a route given as points, with the aircraft's own performance
- `calculate_minimum_safe_altitude`: Calculate a terrain clearance altitude around a point: the highest terrain within radiusNm (read from open elevation tiles: SRTM and other public DEMs) plus clearanceFt (1000, or 2000 in mountainous areas), rounded up to 100 ft
- `get_waypoint`: Look up a waypoint, fix, navaid or airport by exact identifier, or list the points within a radius of a position, from bundled data (waypoint database, airport database, and the Israeli CVFR reporting points when includeCvfr is set)
- `get_navaid`: Look up a radio navigation aid by identifier in the bundled waypoint database
- `get_airway`: Get an airway's fixes in order from the bundled airway graph (most complete for Europe, the Middle East, North Africa and the US)
- `find_airways_by_waypoint`: List the airways that pass a fix or navaid, from the bundled airway graph (most complete for Europe, the Middle East, North Africa and the US)

## Airspace & Airports

- `get_airport`: Look up one airport by ICAO code
- `find_nearby_airports`: Find airports within a radius of an airport (icao) or a point (latitude + longitude), from the bundled OurAirports data, with no network
- `get_notams`: Get the NOTAMs in force and upcoming for an airport or FIR/UIR by ICAO code (e.g. LLBG, LLLL), by category; `flight` moves those that can't match one flight to `dropped` with the reason, and `categories`, `maxResults` and `compact` shrink a long answer _(server key: `SKYLINK_NOTAM_API_KEY` or `NOTAMIFY_API_KEY`)_
- `get_airport_traffic`: Live aircraft within a radius of an airport (default 20 NM) from community ADS-B data (adsb.lol, then adsb.fi, then OpenSky)
- `get_runway_in_use`: Work out which runway directions are in use at an airport: aircraft seen landing and taking off in live ADS-B data (within 10 NM, lined up with a runway), next to the direction the surface wind favours
- `get_airspace_density`: Count live aircraft in a circle (latitude, longitude, radiusNm default 50) from community ADS-B data (adsb.lol, then adsb.fi, then OpenSky), optionally between minAltitudeFt and maxAltitudeFt (pressure altitude)

## Aircraft Performance & Weight

- `get_aircraft_performance`: Aircraft type characteristics from the bundled FAA Aircraft Characteristics Database (388 types: approach speed and category, wake category, MTOW / MLW, dimensions, engines), plus cruise speed, range, ceiling and field lengths from API Ninjas when API_NINJAS_KEY is set _(server key: `API_NINJAS_KEY` (optional))_
- `get_aircraft_position`: Live position and state of one aircraft from community ADS-B / MLAT networks (adsb.lol, adsb.fi; OpenSky for icao24)
- `calculate_weight_balance`: Weight and balance for one loading: ramp, takeoff, landing and zero-fuel weights and CG, checked against the CG envelope, maximum weights, station and baggage limits and usable fuel

## Flight Planning & Risk

- `calculate_e6b`: E6B flight computer
- `calculate_pet`: Point of equal time (PET): where continuing to the destination and returning to the departure take the same time
- `calculate_pnr`: Point of no return (PNR): the furthest point from which the aircraft can still return to the departure with its reserve intact
- `calculate_glide_range`: Engine-out glide range from a position and altitude, and which candidate airports are in reach
- `detect_overwater_segments`: Finds where a route crosses open water, using bundled Natural Earth coastlines (~1 km accuracy, no network)
- `check_flight_compliance`: Checks a planned airplane flight against fuel and IFR-alternate rules: 14 CFR 91.151 / 91.167 (and 135.209 / 135.223 / 121.639) for fuel and 91.169 (1-2-3 rule, standard alternate minimums); operationType part121_flag applies 121.645(b) (10 % of en-route time, alternate, 30 min holding) and icao the ICAO Annex 6 / EASA CAT.OP.MPA.181 basic scheme (taxi, trip, contingency %, alternate, 30 min final reserve)
- `detect_icing_risk`: Rule-of-thumb airframe icing assessment: grades each cloud layer in the 0 to -40 °C band by temperature, cloud type and precipitation, adds icing PIREPs, and compares the worst icing with the aircraft's ice protection
- `compare_diversions`: Scores and ranks diversion airports from the current position: distance, weather against rough approach minimums, runway length, fuel on arrival and facilities, weighted by urgency (normal/urgent/emergency)
- `calculate_optimal_altitude`: Compares candidate cruise levels by wind-corrected ground speed and, when fuel flows are given, by nautical miles per pound
- `calculate_fuel_profile`: Climb, cruise and descent fuel and time for a route, with top-of-climb and top-of-descent distances; on a short route it finds the highest altitude the distance allows
- `find_weather_deviation`: Finds lateral deviations around circular weather hazards on a route at the cruise level, keeping a clearance (at least 20 NM from severe thunderstorms, per AC 00-24C), and an altitude alternative when a band of usable levels is given
- `compare_speed_profiles`: Compares cruise power settings over a route: wind-corrected ground speed, trip time, trip fuel and fuel on landing for each, the time-for-fuel trade-off, and a recommendation (fastest option that lands with the reserve plus 10%)
- `calculate_flight_duty_period`: Flightcrew duty limits under 14 CFR Part 117 (US Part 121 passenger operations) for one flight duty period (FDP)
- `calculate_cold_temperature_correction`: Correct published minimum altitudes for low temperature with the ICAO PANS-OPS equation (Doc 8168)
- `check_plan_assumptions`: Checks whether what a plan depends on still holds, each item with the caller's own limits and time: TAF ceiling and visibility, runway wind, no NOTAM against a runway, ILS or navaid, no SIGMET on the route. Answers `holds`, `at_risk`, `broken` or `unknown` _(server key, for NOTAMs only: `SKYLINK_NOTAM_API_KEY` or `NOTAMIFY_API_KEY`)_
- `generate_flight_plan`: Generate an ICAO flight plan (ICAO Doc 4444) from a flight given inline: aircraft, rules, aerodromes, off-block time, speed, level, route, EET, alternates, Field 18 and Field 19
- `generate_general_declaration`: Generate an ICAO Annex 9 General Declaration (Gen Dec) for a flight given inline, with the direction (outward or inward), operator name and address, crew (exactly one PIC), passenger counts (checked against the direction), optional manifest, cargo and health declaration

## Knowledge & Intelligence

- `search_cfr_regulations`: Search the current text of 14 CFR (U.S. FAA regulations, Title 14) on the eCFR. Inputs: query, optional part (e.g. 91) and maxResults
- `get_cfr_section`: Full current text of one 14 CFR section or appendix (U.S. FAA regulations) from the eCFR. Inputs: section (e.g. 91.151), or part with appendix as search_cfr_regulations names it (e.g. part 91, 'Appendix D to Part 91'); optional maxChars (default 20000)
- `get_aviation_news`: Recent aviation news from publishers' RSS feeds (AvWeb, AOPA, FAA press releases, Flying, Simple Flying, AeroTime, The Aviationist, Flightradar24 blog), newest first
- `search_knowledge_base`: Search a deployment's own knowledge base (a training library, an ops manual, a product's documentation) over HTTP. Inputs: collection (the deployment's own vocabulary for which part to search, e.g. a course id), query, optional maxResultsCount _(server key: `AERO_KNOWLEDGE_BASE_URL`, `AERO_KNOWLEDGE_BASE_API_KEY`)_ The textbook collections: use them after the user's notes to deepen answers and cite references. Pick a collection from the list in the tool's own description. The tool appears only on servers configured with a knowledge base.

## Utilities

- `get_sunrise_sunset`: Sunrise, sunset, start and end of civil twilight and solar noon (ISO 8601 UTC) for a latitude, longitude and day, plus dayLengthMin

## Visualization

- `render_route_map`: Draw a route on a Web Mercator map: legs as great circles, departure, destination, the points between and optional alternates, over OpenStreetMap tiles (includeBasemap)
- `render_vertical_profile`: Draw the side view of a flight: the planned profile (profilePoints: distanceNm, altitudeFt, identifier) over optional terrain (distanceNm, elevationFt), weatherZones, airspaceZones (distance and floorFt/ceilingFt bands) and winds (WMO barbs)
- `render_notam_map`: Draw NOTAMs on a map: Q-line circles, E) polygons and extra circles, numbered and coloured by category (critical / operational / informational, from the ICAO NOTAM code) or by location, over OpenStreetMap tiles (includeBasemap)
