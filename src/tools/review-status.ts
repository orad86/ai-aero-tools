// Review status of each public tool. A tool moves from PENDING_REVIEW to REVIEWED_TOOLS in its
// domain's review PR, once it is built with defineTool and passes docs/tool-review-checklist.md.
// The contract and isolation tests run over REVIEWED_TOOLS. The public release needs PENDING_REVIEW empty.

/** Tools that passed the strict review. */
export const REVIEWED_TOOLS: readonly string[] = [
  // flight planning (R1)
  "calculate_e6b",
  "calculate_pet",
  "calculate_pnr",
  "calculate_glide_range",
  "detect_overwater_segments",
  "check_flight_compliance",
  "detect_icing_risk",
  "compare_diversions",
  "calculate_optimal_altitude",
  "calculate_fuel_profile",
  "find_weather_deviation",
  "compare_speed_profiles",
  "calculate_flight_duty_period",
  // cold temperature correction (#50)
  "calculate_cold_temperature_correction",
  "check_plan_assumptions",
  // aircraft (R2)
  "get_aircraft_performance",
  "get_aircraft_position",
  "calculate_weight_balance",
  // weather (R3)
  "get_metar_taf",
  "get_weather_forecast",
  "calculate_forecast_accuracy",
  "check_precipitation",
  "calculate_cloud_base",
  // RVR conversion (#51)
  "calculate_rvr_conversion",
  "get_winds_aloft",
  "analyze_sigwx_charts",
  "get_weather_chart",
  "detect_weather_hazards",
  "get_briefing_changes",
  "generate_weather_charts",
  // navigation (R4)
  "get_waypoint",
  "get_navaid",
  "get_airway",
  "find_airways_by_waypoint",
  "get_oceanic_tracks",
  "find_enroute_route",
  "find_cvfr_route",
  "find_airway_exit_fixes",
  "find_airway_entry_fixes",
  "calculate_minimum_safe_altitude",
  "generate_nav_log", // R4b
  // airspace (R5)
  "get_airport",
  "find_nearby_airports",
  "get_notams",
  "get_airport_traffic",
  "get_runway_in_use",
  "get_airspace_density",
  // documents (R6)
  "generate_flight_plan",
  "generate_general_declaration",
  "generate_flight_briefing",
  // reference and utilities (R7)
  "search_cfr_regulations",
  "get_cfr_section",
  "get_aviation_news",
  "get_sunrise_sunset",
  // knowledge base (#37)
  "search_knowledge_base",
  // visualization (R8)
  "render_route_map",
  "render_vertical_profile",
  "render_notam_map",
];

/** Public tools not yet reviewed. Each review PR removes its tools from here. */
export const PENDING_REVIEW: readonly string[] = [];
