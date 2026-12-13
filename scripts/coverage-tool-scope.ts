// Where each public tool works, written by hand for docs/coverage.md (npm run docs:coverage).
// scripts/generate-coverage-docs.ts fails when a public tool has no entry here, or an entry names a
// tool that does not exist, so a new tool must say where it works before its docs can be generated.
// Keep each entry to what the tool's own description and data say: no region it does not state.

export const TOOL_SCOPE: Readonly<Record<string, string>> = {
  // Weather & Environment
  get_metar_taf:
    "Worldwide, for stations that publish a METAR or TAF (NOAA Aviation Weather Center).",
  get_weather_forecast: "Worldwide: Open-Meteo model forecast, up to 48 hours, no station needed.",
  check_precipitation:
    "Where RainViewer radar covers, last 2 hours only. `radarCoveragePct` 0 means no radar there, not dry.",
  calculate_cloud_base: "Worldwide: a calculation on the temperature and dew point you give.",
  get_winds_aloft:
    "Worldwide: NOAA GFS forecast via Open-Meteo at FL010-FL530, up to 16 days ahead.",
  analyze_sigwx_charts:
    "WAFS areas: EUR, Middle East, North Atlantic and the high-level areas A to M (FL250 and up); the chart must be under 30 h old.",
  get_weather_chart:
    "WAFS SIGWX and wind/temperature charts for the same areas; winds use WAFC London EUR/NAT where the route fits, else the smallest NOAA area.",
  detect_weather_hazards:
    "Worldwide, wherever NOAA has METARs, TAFs, SIGMETs or pilot reports for the airport (Aviation Weather Center).",
  generate_weather_charts:
    "Embeds chart images from ippc.no, vedur.is and aviationweather.gov only.",
  generate_flight_briefing:
    "Worldwide: from aircraft type, time and route, with GFS winds, the type's typical fuel flow and the original climb and descent defaults unless you give performance. NOTAMs need a key.",
  // Navigation & Routing
  find_enroute_route:
    "Airways worldwide in the frozen graph (best in Europe, Middle East, North Africa, Asia), plus the US, North American Routes, NAT points and UK/Irish free-route airspace. No SIDs or STARs.",
  get_oceanic_tracks:
    "North Atlantic only: the NAT organised tracks (Shanwick and Gander) in force.",
  find_cvfr_route: "Israel only: the IAA CVFR corridors inside the LLLL FIR. Fails outside it.",
  find_airway_exit_fixes:
    "Where the airway graph reaches the airport, same coverage as `find_enroute_route`. Not published SIDs.",
  find_airway_entry_fixes:
    "Where the airway graph reaches the airport, same coverage as `find_enroute_route`. Not published STARs.",
  generate_nav_log: "Worldwide: a calculation on the points, winds and performance you give.",
  calculate_minimum_safe_altitude:
    "Worldwide within the open terrain tiles (zoom 12 or lower, at most 16 tiles). Terrain only, no obstacles.",
  get_waypoint:
    "Bundled waypoint, airport and (with `includeCvfr`) Israeli CVFR data: frozen snapshot, worldwide but uneven.",
  get_navaid: "Bundled waypoint database: frozen snapshot, no frequencies.",
  get_airway: "Bundled airway graph and supplement: same coverage as `find_enroute_route`.",
  find_airways_by_waypoint:
    "Bundled airway graph and supplement: same coverage as `find_enroute_route`.",
  // Airspace & Airports
  get_airport:
    "Worldwide where aviationweather.gov has the airport; else the bundled OurAirports entry (position and type only).",
  find_nearby_airports: "The bundled airports (OurAirports, worldwide), no network.",
  get_notams:
    "Needs a SkyLink or Notamify key: worldwide where the FAA receives NOTAMs (SkyLink), strongest in the US.",
  get_airport_traffic: "Where community ADS-B receivers cover (adsb.lol, adsb.fi, OpenSky).",
  get_runway_in_use:
    "Airports with runway data at aviationweather.gov; the traffic part needs ADS-B coverage, else wind only.",
  get_airspace_density: "Where community ADS-B receivers cover; radius up to 250 NM.",
  // Aircraft
  get_aircraft_performance:
    "The 388 FAA types on this page (FAA characteristics); API Ninjas performance only with a key and only for types it lists.",
  get_aircraft_position:
    "Aircraft seen by community ADS-B / MLAT networks, or by OpenSky for an ICAO 24-bit address.",
  calculate_weight_balance:
    "Types with a built-in profile in the aircraft table above, or any aircraft with a profile you give.",
  // Flight Planning & Risk
  calculate_e6b: "Worldwide: a calculation.",
  calculate_pet: "Worldwide: a calculation.",
  calculate_pnr: "Worldwide: a calculation.",
  calculate_glide_range: "Worldwide: a calculation; candidate airports are the ones you give.",
  detect_overwater_segments:
    "Worldwide: bundled Natural Earth coastlines, about 1 km accuracy, no network.",
  check_flight_compliance:
    "US rules (14 CFR 91, 121, 135) and the ICAO Annex 6 / EASA basic fuel scheme.",
  detect_icing_risk: "Worldwide: a rule of thumb on the cloud layers and temperatures you give.",
  compare_diversions:
    "Worldwide: ranks the candidates, with their weather and runway data, that you give.",
  calculate_optimal_altitude: "Worldwide: compares the levels and winds you give.",
  calculate_fuel_profile: "Worldwide: a calculation on the route and performance you give.",
  find_weather_deviation: "Worldwide: geometry on the route and hazards you give.",
  compare_speed_profiles: "Worldwide: a calculation on the route and power settings you give.",
  calculate_flight_duty_period: "US only: 14 CFR Part 117 (Part 121 passenger operations).",
  generate_flight_plan: "ICAO flight plan (Doc 4444) from the flight you give; any region.",
  generate_general_declaration:
    "ICAO Annex 9 General Declaration from the flight you give; any region.",
  // Knowledge & Intelligence
  search_cfr_regulations: "US only: Title 14 of the eCFR, current text.",
  get_cfr_section: "US only: Title 14 of the eCFR, one section or appendix.",
  get_aviation_news:
    "English-language publisher feeds (AvWeb, AOPA, FAA, Flying, Simple Flying, AeroTime, The Aviationist, Flightradar24).",
  // Utilities
  get_sunrise_sunset: "Worldwide: NOAA solar algorithm, no network.",
  // Visualization
  render_route_map: "Worldwide: draws the route you give over OpenStreetMap tiles.",
  render_vertical_profile: "Worldwide: draws the profile, terrain and bands you give.",
  render_notam_map: "Worldwide: draws the NOTAMs you give over OpenStreetMap tiles.",
};
