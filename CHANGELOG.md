# Changelog

All notable changes to `ai-aero-tools` are documented here. The project follows [Semantic Versioning](https://semver.org).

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
