# Flight planning tools

Fourteen calculators for flight planning, in-flight contingencies, crew duty and cold temperature altimetry, and one check of a plan against current reports (`check_plan_assumptions`, the only one that uses the network). The calculators are pure: they work only on the arguments they are given and make no network calls (overwater detection reads bundled coastline data). Gather the inputs with other tools (weather, airports, performance) and pass them in.

Every tool returns `{ success: true, data }` or `{ success: false, error }`. Invalid arguments fail with every problem listed and a valid example. Names follow [conventions.md](conventions.md): camelCase parameters with unit suffixes (`Ft`, `Nm`, `Kt`, `Fpm`, `Deg` true, `Lbs`, `Pph`, `Sm`, `Min`, `Hr`), points as `{ latitude, longitude, identifier? }`, routes as `routePoints`.

These are planning aids, NOT FOR OPERATIONAL NAVIGATION. The pilot in command decides.

1. [`calculate_e6b`](#calculate_e6b)
2. [`calculate_pet`](#calculate_pet)
3. [`calculate_pnr`](#calculate_pnr)
4. [`calculate_glide_range`](#calculate_glide_range)
5. [`detect_overwater_segments`](#detect_overwater_segments)
6. [`check_flight_compliance`](#check_flight_compliance)
7. [`detect_icing_risk`](#detect_icing_risk)
8. [`compare_diversions`](#compare_diversions)
9. [`calculate_optimal_altitude`](#calculate_optimal_altitude)
10. [`calculate_fuel_profile`](#calculate_fuel_profile)
11. [`find_weather_deviation`](#find_weather_deviation)
12. [`compare_speed_profiles`](#compare_speed_profiles)
13. [`calculate_flight_duty_period`](#calculate_flight_duty_period)
14. [`calculate_cold_temperature_correction`](#calculate_cold_temperature_correction)
15. [`check_plan_assumptions`](#check_plan_assumptions)

## calculate_e6b

E6B flight computer. Pick `calculation` and give its inputs: density_altitude (pressureAltitudeFt, oatC); pressure_altitude (fieldElevationFt, qnhHpa or qnhInHg); true_airspeed (casKt, pressureAltitudeFt, oatC); calibrated_airspeed (tasKt, pressureAltitudeFt, oatC); mach_number (tasKt, oatC); crosswind_component (runwayHeadingDeg, windDirectionDeg, windSpeedKt); wind_correction (trueCourseDeg, tasKt, windDirectionDeg, windSpeedKt); fuel_endurance (two of timeHr, distanceNm, groundSpeedKt; optional fuelFlowPerHr, fuelAvailable in any one unit); true_altitude (indicatedAltitudeFt, oatC, qnhHpa or qnhInHg); off_course_correction (distanceOffCourseNm, distanceFlownNm, distanceRemainingNm; 1-in-60 rule); climb_descent_planning (altitudeChangeFt and two of verticalRateFpm, distanceNm, groundSpeedKt); temperature_conversion (temperatureC or temperatureF). Returns the computed values in camelCase with units (e.g. densityAltitudeFt, groundSpeedKt) and a one-line explanation.

**Method and limits.** Twelve flight-computer calculations behind one `calculation` switch; each mode lists the inputs it needs in the tool description, and a missing one fails with the field name and an example. Altitudes use the usual rules of thumb on the ISA model (30 ft per hPa, 120 ft per °C), TAS uses the density ratio, the wind triangle follows FAA-H-8083-25C ch. 16, and off-course uses the 1-in-60 rule. Wind correction reports an error when no heading holds the course (crosswind ≥ TAS) or the headwind stops progress. See [e6b-tool.md](e6b-tool.md) for every mode.

| Parameter             | Type                                                                                                                                                                                                                                                                           | Required | Description                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ------------------------------------------------------------------------------- |
| `calculation`         | `density_altitude` \| `pressure_altitude` \| `true_airspeed` \| `calibrated_airspeed` \| `mach_number` \| `crosswind_component` \| `wind_correction` \| `fuel_endurance` \| `true_altitude` \| `off_course_correction` \| `climb_descent_planning` \| `temperature_conversion` | yes      | Which calculation to run. Each needs the inputs listed in the tool description. |
| `fieldElevationFt`    | number (-2000–60000)                                                                                                                                                                                                                                                           |          | Field elevation, feet MSL                                                       |
| `pressureAltitudeFt`  | number (-2000–60000)                                                                                                                                                                                                                                                           |          | Pressure altitude, feet                                                         |
| `indicatedAltitudeFt` | number (-2000–60000)                                                                                                                                                                                                                                                           |          | Indicated altitude (altimeter reading), feet                                    |
| `altitudeChangeFt`    | number (-60000–60000)                                                                                                                                                                                                                                                          |          | Altitude change, feet (positive climb, negative descent)                        |
| `oatC`                | number (-100–60)                                                                                                                                                                                                                                                               |          | Outside air temperature, °C                                                     |
| `qnhHpa`              | number (850–1100)                                                                                                                                                                                                                                                              |          | Altimeter setting (QNH), hPa                                                    |
| `qnhInHg`             | number (25–32.5)                                                                                                                                                                                                                                                               |          | Altimeter setting (QNH), inches of mercury                                      |
| `casKt`               | number (0–2000)                                                                                                                                                                                                                                                                |          | Calibrated airspeed, knots                                                      |
| `tasKt`               | number (0–2000)                                                                                                                                                                                                                                                                |          | True airspeed, knots                                                            |
| `groundSpeedKt`       | number (0–2000)                                                                                                                                                                                                                                                                |          | Ground speed, knots                                                             |
| `runwayHeadingDeg`    | number (0–360)                                                                                                                                                                                                                                                                 |          | Runway heading, degrees true                                                    |
| `trueCourseDeg`       | number (0–360)                                                                                                                                                                                                                                                                 |          | True course, degrees                                                            |
| `windDirectionDeg`    | number (0–360)                                                                                                                                                                                                                                                                 |          | Direction the wind blows from, degrees true                                     |
| `windSpeedKt`         | number (0–300)                                                                                                                                                                                                                                                                 |          | Wind speed, knots                                                               |
| `fuelFlowPerHr`       | number (>0–100000)                                                                                                                                                                                                                                                             |          | Fuel flow per hour, in any unit (gal, lb, L); results use the same unit         |
| `fuelAvailable`       | number (0–1000000)                                                                                                                                                                                                                                                             |          | Usable fuel, in the same unit as fuelFlowPerHr                                  |
| `timeHr`              | number (>0–48)                                                                                                                                                                                                                                                                 |          | Time, decimal hours (1.5 = 1 h 30 min)                                          |
| `distanceNm`          | number (0–20000)                                                                                                                                                                                                                                                               |          | Distance, nautical miles                                                        |
| `verticalRateFpm`     | number (>0–20000)                                                                                                                                                                                                                                                              |          | Climb or descent rate, feet per minute                                          |
| `distanceOffCourseNm` | number (0–20000)                                                                                                                                                                                                                                                               |          | Distance off the planned course, nautical miles                                 |
| `distanceFlownNm`     | number (>0–20000)                                                                                                                                                                                                                                                              |          | Distance flown so far, nautical miles                                           |
| `distanceRemainingNm` | number (>0–20000)                                                                                                                                                                                                                                                              |          | Distance remaining to the destination, nautical miles                           |
| `temperatureC`        | number (-100–150)                                                                                                                                                                                                                                                              |          | Temperature to convert, °C                                                      |
| `temperatureF`        | number (-150–300)                                                                                                                                                                                                                                                              |          | Temperature to convert, °F                                                      |

Example:

```json
{
  "calculation": "wind_correction",
  "trueCourseDeg": 90,
  "tasKt": 120,
  "windDirectionDeg": 360,
  "windSpeedKt": 20
}
```

Result (`data`):

```json
{
  "calculation": "wind_correction",
  "windCorrectionAngleDeg": -10,
  "groundSpeedKt": 118,
  "trueHeadingDeg": 80,
  "trueCourseDeg": 90,
  "tasKt": 120,
  "windDirectionDeg": 360,
  "windSpeedKt": 20,
  "explanation": "TC 90°, TAS 120 kt, wind 360°/20 kt: WCA -10°, TH 80°, GS 118 kt."
}
```

## calculate_pet

Point of equal time (PET): where continuing to the destination and returning to the departure take the same time. Inputs: routePoints (departure to destination) and the outbound and inbound ground speeds (wind-corrected), or scenarios (name, groundSpeedOnwardKt, groundSpeedBackKt, optional fuelFlowPph: e.g. engine out, depressurised); optional alternates (identifier, latitude, longitude, in route order) for an equal-time point (ETP) between each consecutive pair, diverting direct. Returns position, nearestIdentifier, distanceFromDepartureNm, distanceToDestinationNm, timeToDestinationMin, timeToDepartureMin, percentAlongRoute, totalDistanceNm, and etps (from, to, per scenario position, distances, timeMin and critical fuelLbs, and the criticalScenario). Pairs well with: calculate_pnr, calculate_e6b (ground speeds), find_nearby_airports (alternates by runway length).

**Method and limits.** PET distance from departure = D × GS_home / (GS_out + GS_home). The position is interpolated along the great circle of the leg it falls on. Ground speeds are taken as given: work them out with `calculate_e6b` (wind_correction) first.

**ETPs between alternates.** With `alternates`, each consecutive pair (back, onward) gets an ETP per scenario: the point along the route where the direct distance to the back airport at `groundSpeedBackKt` and to the onward airport at `groundSpeedOnwardKt` take the same time. It is found by stepping 400 times along the route for a change of sign in the time difference, then bisecting 40 times; when there is none (alternates out of route order, or one nearer everywhere), the call fails and says so. `fuelLbs` is the time × the scenario's `fuelFlowPph` (null without one). `criticalScenario` is the one needing the most fuel, or the most time when a flow is missing. Without `alternates`, `etps` has one entry: departure ↔ destination along the route. The top-level PET uses the given ground speeds, or the first scenario. No wind, fuel flow or reserve is assumed: diversion profiles, descent and approach fuel, and icing allowances are the caller's.

| Parameter                  | Type                                                                    | Required | Description                                                                                    |
| -------------------------- | ----------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------- |
| `routePoints`              | array of objects                                                        | yes      | Route from departure to destination, in order (at least 2 points)                              |
| `routePoints[].latitude`   | number (-90–90)                                                         | yes      | Latitude, decimal degrees (-90 to 90)                                                          |
| `routePoints[].longitude`  | number (-180–180)                                                       | yes      | Longitude, decimal degrees (-180 to 180)                                                       |
| `routePoints[].identifier` | string                                                                  |          | Waypoint or airport identifier, e.g. LLBG                                                      |
| `groundSpeedOutboundKt`    | number (>0–1000)                                                        | \*       | Ground speed toward the destination, knots (TAS corrected for wind)                            |
| `groundSpeedInboundKt`     | number (>0–1000)                                                        | \*       | Ground speed back toward the departure, knots (TAS corrected for wind)                         |
| `alternates`               | 2–12 of `{ identifier, latitude, longitude }`                           |          | Diversion airports in route order: an ETP between each consecutive pair                        |
| `scenarios`                | 1–6 of `{ name, groundSpeedOnwardKt, groundSpeedBackKt, fuelFlowPph? }` |          | Failure scenarios (all engines, engine out, depressurised): one ETP each, and the critical one |

\* Give both ground speeds, or `scenarios`.

Example:

```json
{
  "routePoints": [
    {
      "latitude": 32.0114,
      "longitude": 34.8867,
      "identifier": "LLBG"
    },
    {
      "latitude": 34.875,
      "longitude": 33.6249,
      "identifier": "LCLK"
    }
  ],
  "groundSpeedOutboundKt": 140,
  "groundSpeedInboundKt": 160
}
```

Result (`data`):

```json
{
  "position": {
    "latitude": 33.5402,
    "longitude": 34.2241
  },
  "nearestIdentifier": "LCLK",
  "distanceFromDepartureNm": 97.7,
  "distanceToDestinationNm": 85.5,
  "timeToDestinationMin": 37,
  "timeToDepartureMin": 37,
  "percentAlongRoute": 53.3,
  "totalDistanceNm": 183.2,
  "explanation": "PET is 97.7 NM from departure (53% along the route). From there: 37 min to the destination at 140 kt, 37 min back at 160 kt."
}
```

## calculate_pnr

Point of no return (PNR): the furthest point from which the aircraft can still return to the departure with its reserve intact. Inputs: routePoints, outbound and inbound ground speeds, fuel on board, outbound and inbound fuel flows, reserve (pounds). Returns position, distanceFromDepartureNm, fuelAtPnrLbs, fuelToReturnLbs, timeToPnrMin, marginLbs, and pnrBeyondDestination when the return is possible from anywhere on the route. Pairs well with: calculate_pet, calculate_fuel_profile.

**Method and limits.** PNR distance = (fuel − reserve) / (FF_out / GS_out + FF_in / GS_in). When the PNR lies beyond the destination, `pnrBeyondDestination` is true, `pnrDistanceNm` keeps the uncapped value and the position is the destination. Fuel on board must exceed the reserve.

| Parameter                  | Type               | Required | Description                                                       |
| -------------------------- | ------------------ | -------- | ----------------------------------------------------------------- |
| `routePoints`              | array of objects   | yes      | Route from departure to destination, in order (at least 2 points) |
| `routePoints[].latitude`   | number (-90–90)    | yes      | Latitude, decimal degrees (-90 to 90)                             |
| `routePoints[].longitude`  | number (-180–180)  | yes      | Longitude, decimal degrees (-180 to 180)                          |
| `routePoints[].identifier` | string             |          | Waypoint or airport identifier, e.g. LLBG                         |
| `groundSpeedOutboundKt`    | number (>0–1000)   | yes      | Ground speed toward the destination, knots                        |
| `groundSpeedInboundKt`     | number (>0–1000)   | yes      | Ground speed back toward the departure, knots                     |
| `fuelOnboardLbs`           | number (0–1000000) | yes      | Fuel on board at departure, pounds                                |
| `fuelFlowOutboundPph`      | number (>0–50000)  | yes      | Fuel flow outbound, pounds per hour                               |
| `fuelFlowInboundPph`       | number (>0–50000)  | yes      | Fuel flow on the way back, pounds per hour                        |
| `reserveFuelLbs`           | number (0–1000000) | yes      | Reserve that must remain on landing back at the departure, pounds |

Example:

```json
{
  "routePoints": [
    {
      "latitude": 32.0114,
      "longitude": 34.8867,
      "identifier": "LLBG"
    },
    {
      "latitude": 34.875,
      "longitude": 33.6249,
      "identifier": "LCLK"
    }
  ],
  "groundSpeedOutboundKt": 120,
  "groundSpeedInboundKt": 100,
  "fuelOnboardLbs": 120,
  "fuelFlowOutboundPph": 50,
  "fuelFlowInboundPph": 50,
  "reserveFuelLbs": 45
}
```

Result (`data`):

```json
{
  "position": {
    "latitude": 33.292,
    "longitude": 34.3334
  },
  "nearestIdentifier": "LLBG",
  "distanceFromDepartureNm": 81.8,
  "distanceToDestinationNm": 101.4,
  "fuelAtPnrLbs": 86,
  "fuelToReturnLbs": 86,
  "timeToPnrMin": 41,
  "percentAlongRoute": 44.7,
  "totalDistanceNm": 183.2,
  "marginLbs": 0,
  "pnrBeyondDestination": false,
  "pnrDistanceNm": 81.8,
  "explanation": "PNR is 81.8 NM from departure (45% along the route), with 86 lb on board and 86 lb needed to return with the reserve. Beyond it, the fuel no longer covers a return to the departure."
}
```

## calculate_glide_range

Engine-out glide range from a position and altitude, and which candidate airports are in reach. Inputs: latitude, longitude, altitudeFt (MSL), glideRatio, optional bestGlideSpeedKt (glide time) and wind (windDirectionDeg + windSpeedKt, needs bestGlideSpeedKt), airports with elevationFt. Returns stillAirRangeNm (from altitudeFt to sea level; overstates the range over high ground), rangeWithWindNm, glideTimeMin, reachableAirports / unreachableAirports (judged on height above each field; distanceNm, bearingDeg, marginNm, arrivalHeightFt, headwindKt) and nearestReachable. Pairs well with: find_nearby_airports, get_airport.

**Method and limits.** Still-air range = height × glide ratio (FAA-H-8083-3C, ch. 18). Toward each airport the height above that field is used, and the wind scales the range by GS / TAS from the wind triangle along the track (time aloft is fixed by height and sink rate, so the wind changes distance, not time). Wind needs `bestGlideSpeedKt`. Terrain is not modelled: `glideTimeMin` is the time to sea level.

| Parameter                    | Type                 | Required | Description                                                         |
| ---------------------------- | -------------------- | -------- | ------------------------------------------------------------------- |
| `latitude`                   | number (-90–90)      | yes      | Latitude, decimal degrees (-90 to 90)                               |
| `longitude`                  | number (-180–180)    | yes      | Longitude, decimal degrees (-180 to 180)                            |
| `altitudeFt`                 | number (0–60000)     | yes      | Current altitude, feet MSL                                          |
| `glideRatio`                 | number (>0–100)      | yes      | Glide ratio, e.g. 9 for 9:1                                         |
| `bestGlideSpeedKt`           | number (>0–400)      |          | Best-glide true airspeed, knots. Needed for glide time and for wind |
| `windDirectionDeg`           | number (0–360)       |          | Wind direction (from), degrees true                                 |
| `windSpeedKt`                | number (0–250)       |          | Wind speed, knots                                                   |
| `airports`                   | array of objects     |          | Candidate airports to test for reach Default `[]`.                  |
| `airports[].icao`            | string               | yes      | Airport identifier, e.g. LLHZ                                       |
| `airports[].name`            | string               |          | Airport name                                                        |
| `airports[].latitude`        | number (-90–90)      | yes      | Latitude, decimal degrees (-90 to 90)                               |
| `airports[].longitude`       | number (-180–180)    | yes      | Longitude, decimal degrees (-180 to 180)                            |
| `airports[].elevationFt`     | number (-2000–60000) | yes      | Field elevation, feet MSL                                           |
| `airports[].longestRunwayFt` | number (0–20000)     |          | Longest runway, feet                                                |

Example:

```json
{
  "latitude": 32.5,
  "longitude": 34.95,
  "altitudeFt": 14000,
  "glideRatio": 9,
  "bestGlideSpeedKt": 70,
  "windDirectionDeg": 270,
  "windSpeedKt": 15,
  "airports": [
    {
      "icao": "LLHZ",
      "latitude": 32.1803,
      "longitude": 34.8347,
      "elevationFt": 115
    },
    {
      "icao": "LLHA",
      "latitude": 32.8094,
      "longitude": 35.0431,
      "elevationFt": 28
    }
  ]
}
```

Result (`data`):

```json
{
  "stillAirRangeNm": 20.7,
  "rangeWithWindNm": {
    "intoWindNm": 16.3,
    "downwindNm": 25.2,
    "crosswindNm": 20.3
  },
  "glideTimeMin": 18,
  "reachableAirports": [
    {
      "icao": "LLHA",
      "distanceNm": 19.2,
      "bearingDeg": 14,
      "elevationFt": 28,
      "isReachable": true,
      "marginNm": 2.2,
      "arrivalHeightFt": 1420,
      "headwindKt": -4
    }
  ],
  "unreachableAirports": [
    {
      "icao": "LLHZ",
      "distanceNm": 20.1,
      "bearingDeg": 197,
      "elevationFt": 115,
      "isReachable": false,
      "marginNm": -1.2,
      "arrivalHeightFt": -901,
      "headwindKt": 4
    }
  ],
  "nearestReachable": {
    "icao": "LLHA",
    "distanceNm": 19.2,
    "bearingDeg": 14,
    "elevationFt": 28,
    "isReachable": true,
    "marginNm": 2.2,
    "arrivalHeightFt": 1420,
    "headwindKt": -4
  },
  "explanation": "From 14000 ft at 9:1 the still-air glide range is 20.7 NM. 1 of 2 airports are in reach. Nearest: LLHA at 19.2 NM."
}
```

## detect_overwater_segments

Finds where a route crosses open water, using bundled Natural Earth coastlines (~1 km accuracy, no network). Inputs: routePoints, optional minWaterDistanceNm (shortest crossing to report, default 50). Returns segments (start, end, distanceNm, waterBody, maxDistanceFromLandNm), totalOverwaterDistanceNm, percentOverwater, and simplified requiresLifeRaftCheck / requiresEtopsCheck flags. Planning aid, not a regulatory determination. Pairs well with: calculate_pet, calculate_pnr.

**Method and limits.** Samples each great-circle leg every 5 NM against bundled Natural Earth 1:50m land polygons (~1 km; no network) and joins consecutive water samples. Distance from land is searched up to 500 NM. `requiresLifeRaftCheck` (> 50 NM from land) and `requiresEtopsCheck` (> 180 NM) are prompts to check the rules, not determinations.

| Parameter                  | Type              | Required | Description                                                       |
| -------------------------- | ----------------- | -------- | ----------------------------------------------------------------- |
| `routePoints`              | array of objects  | yes      | Route from departure to destination, in order (at least 2 points) |
| `routePoints[].latitude`   | number (-90–90)   | yes      | Latitude, decimal degrees (-90 to 90)                             |
| `routePoints[].longitude`  | number (-180–180) | yes      | Longitude, decimal degrees (-180 to 180)                          |
| `routePoints[].identifier` | string            |          | Waypoint or airport identifier, e.g. LLBG                         |
| `minWaterDistanceNm`       | number (0–2000)   |          | Shortest water crossing to report, nautical miles Default `50`.   |

Example:

```json
{
  "routePoints": [
    {
      "latitude": 32.0114,
      "longitude": 34.8867,
      "identifier": "LLBG"
    },
    {
      "latitude": 34.875,
      "longitude": 33.6249,
      "identifier": "LCLK"
    }
  ]
}
```

Result (`data`):

```json
{
  "hasOverwaterSegments": true,
  "segments": [
    {
      "start": {
        "latitude": 32.244,
        "longitude": 34.787
      },
      "startIdentifier": "LLBG",
      "end": {
        "latitude": 34.875,
        "longitude": 33.625
      },
      "distanceNm": 168.3,
      "waterBody": "Mediterranean Sea",
      "maxDistanceFromLandNm": 63,
      "endIdentifier": "LCLK"
    }
  ],
  "totalOverwaterDistanceNm": 168.3,
  "totalDistanceNm": 183.2,
  "percentOverwater": 91.9,
  "maxDistanceFromLandNm": 63,
  "requiresLifeRaftCheck": true,
  "requiresEtopsCheck": false,
  "recommendations": [
    "Life rafts and survival equipment may be required this far from land.",
    "Work out the point of equal time and point of no return for the crossing.",
    "Carry life jackets and check long-range communication."
  ]
}
```

## check_flight_compliance

Checks a planned airplane flight against fuel and IFR-alternate rules: 14 CFR 91.151 / 91.167 (and 135.209 / 135.223 / 121.639) for fuel and 91.169 (1-2-3 rule, standard alternate minimums); operationType part121_flag applies 121.645(b) (10 % of en-route time, alternate, 30 min holding) and icao the ICAO Annex 6 / EASA CAT.OP.MPA.181 basic scheme (taxi, trip, contingency %, alternate, 30 min final reserve). Inputs: flightRules, operationType, destinationForecast (ceilingFt, visibilitySm), optional alternateIcao and alternateForecast, fuelOnboardLbs, tripFuelLbs, alternateFuelLbs, cruiseFuelFlowPph (sets the 30/45-minute reserve), optional holdingFuelFlowPph, taxiFuelLbs, enRouteTimeMin (part121_flag), contingencyPercent (icao). Returns isCompliant, checks (regulation, status pass/fail/warning/not_applicable, details), isAlternateRequired, fuel breakdown, fuelDeficitLbs and notes. Planning aid; the pilot in command decides. Pairs well with: get_metar_taf, calculate_fuel_profile.

**Method and limits.** Airplane rules, US: the 1-2-3 rule of 14 CFR 91.169(b) (ceiling ≥ 2000 ft above the airport and visibility ≥ 3 SM from 1 h before to 1 h after the ETA; always an alternate without a standard instrument approach); standard alternate minimums of 91.169(c) from the alternate's own approach (600-2 precision, 800-2 non-precision, unless the alternate publishes its own); reserve from cruise fuel flow: IFR 45 min (91.167, 135.223), VFR 30 min by day and 45 at night (91.151, 135.209), Part 121 domestic 45 min (121.639). Part 121 cites 121.619(a), which repeats the 1-2-3 rule. Part 135 cites 135.223, whose exception is stricter (ceiling 1500 ft above the lowest circling MDA or published minimum, at least 2000 ft above the airport; visibility 3 SM or minimum + 2 SM): the tool has no approach minimums, so a Part 135 flight that meets only the 1-2-3 rule gets a warning, not a pass. Alternate fuel counts only when an alternate is required. Unknown destination weather on an IFR flight means an alternate is required.

**Long-haul policies.** `part121_flag` (14 CFR 121.645(b), turbojet flag and supplemental operations outside the 48 states): trip, then 10 % of `enRouteTimeMin` (required) at the cruise fuel flow, then the alternate, then 30 minutes holding at 1,500 ft at `holdingFuelFlowPph`; 121.645(c) (no alternate available) is not checked, and the alternate check cites 121.621(a) with a warning that it also needs a flight of at most 6 hours and the Part 135-style ceiling. `icao` (ICAO Annex 6 Part I 4.3.6.3 / EASA CAT.OP.MPA.181, basic scheme, turbine aeroplanes): `taxiFuelLbs` + trip + contingency (`contingencyPercent` of trip, default 5, at least 5 minutes holding) + alternate + 30 minutes final reserve at `holdingFuelFlowPph`; additional and discretionary fuel are not included, and the alternate check warns that the State's and operator's rules apply. Under both, a larger `contingencyFuelLbs` wins, and without `holdingFuelFlowPph` the cruise flow stands in, with a note.

| Parameter                                   | Type                                                           | Required | Description                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------- | -------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flightRules`                               | `IFR` \| `VFR`                                                 | yes      | IFR or VFR                                                                                                                                                                                                                                                                                                                      |
| `operationType`                             | `part91` \| `part121` \| `part135` \| `part121_flag` \| `icao` |          | Operating rules: part91 (general aviation), part135 (commuter / on-demand), part121 (domestic airline), part121_flag (flag / supplemental turbojet outside the 48 states, 121.645(b): needs enRouteTimeMin), icao (ICAO Annex 6 Part I 4.3.6.3 / EASA CAT.OP.MPA.181 basic fuel scheme, turbine aeroplanes) Default `"part91"`. |
| `isNight`                                   | boolean                                                        |          | VFR at night (45-minute reserve instead of 30) Default `false`.                                                                                                                                                                                                                                                                 |
| `destinationForecast`                       | object                                                         |          | Destination forecast from 1 hour before to 1 hour after the ETA (IFR only) Default `{"hasInstrumentApproach":true}`.                                                                                                                                                                                                            |
| `destinationForecast.ceilingFt`             | number (0–60000)                                               |          | Forecast ceiling, feet above the airport                                                                                                                                                                                                                                                                                        |
| `destinationForecast.visibilitySm`          | number (0–100)                                                 |          | Forecast visibility, statute miles                                                                                                                                                                                                                                                                                              |
| `destinationForecast.hasInstrumentApproach` | boolean                                                        |          | The destination has a standard instrument approach Default `true`.                                                                                                                                                                                                                                                              |
| `alternateIcao`                             | string                                                         |          | Filed alternate, e.g. LLHA                                                                                                                                                                                                                                                                                                      |
| `alternateForecast`                         | object                                                         |          | Alternate forecast at the ETA there (IFR only)                                                                                                                                                                                                                                                                                  |
| `alternateForecast.ceilingFt`               | number (0–60000)                                               |          | Forecast ceiling, feet above the airport                                                                                                                                                                                                                                                                                        |
| `alternateForecast.visibilitySm`            | number (0–100)                                                 |          | Forecast visibility, statute miles                                                                                                                                                                                                                                                                                              |
| `alternateForecast.hasPrecisionApproach`    | boolean                                                        |          | The alternate has a precision approach (ILS) Default `false`.                                                                                                                                                                                                                                                                   |
| `fuelOnboardLbs`                            | number (0–1000000)                                             | yes      | Usable fuel on board at departure, pounds                                                                                                                                                                                                                                                                                       |
| `tripFuelLbs`                               | number (0–1000000)                                             | yes      | Fuel from departure to the destination, pounds                                                                                                                                                                                                                                                                                  |
| `alternateFuelLbs`                          | number (0–1000000)                                             |          | Fuel from the destination to the alternate, pounds Default `0`.                                                                                                                                                                                                                                                                 |
| `cruiseFuelFlowPph`                         | number (>0–50000)                                              | yes      | Fuel flow at normal cruise, pounds per hour (sets the reserve)                                                                                                                                                                                                                                                                  |
| `holdingFuelLbs`                            | number (0–1000000)                                             |          | Extra holding fuel the operator requires, pounds Default `0`.                                                                                                                                                                                                                                                                   |
| `contingencyFuelLbs`                        | number (0–1000000)                                             |          | Contingency fuel the operator requires, pounds (part121_flag and icao use it when it is more than the rule's) Default `0`.                                                                                                                                                                                                      |
| `holdingFuelFlowPph`                        | number (>0–50000)                                              |          | Fuel flow holding at 1,500 ft, pounds per hour: the 30-minute reserve under part121_flag and icao. Default: cruiseFuelFlowPph                                                                                                                                                                                                   |
| `taxiFuelLbs`                               | number (0–1000000)                                             |          | Taxi fuel, pounds, when fuelOnboardLbs is the fuel at engine start (icao counts it) Default `0`.                                                                                                                                                                                                                                |
| `enRouteTimeMin`                            | number (>0–1440)                                               |          | Time from departure to landing at the destination, minutes (part121_flag: 10 % of it at cruise fuel flow)                                                                                                                                                                                                                       |
| `contingencyPercent`                        | number (0–20)                                                  |          | icao contingency, percent of trip fuel (5; some operators are approved for 3 with an en-route alternate), at least 5 minutes holding Default `5`.                                                                                                                                                                               |

Example:

```json
{
  "flightRules": "IFR",
  "destinationForecast": {
    "ceilingFt": 1200,
    "visibilitySm": 4
  },
  "alternateIcao": "LLHA",
  "alternateForecast": {
    "ceilingFt": 2500,
    "visibilitySm": 6,
    "hasPrecisionApproach": true
  },
  "fuelOnboardLbs": 600,
  "tripFuelLbs": 300,
  "alternateFuelLbs": 80,
  "cruiseFuelFlowPph": 120
}
```

Result (`data`):

```json
{
  "isCompliant": true,
  "checks": [
    {
      "regulation": "91.169(a)-(b)",
      "description": "IFR alternate (1-2-3 rule)",
      "status": "pass",
      "details": "Alternate required (1-2-3 rule not met: ceiling 1200 ft, below 2000 ft); filed: LLHA.",
      "requiredValue": "An alternate airport",
      "actualValue": "LLHA"
    },
    {
      "regulation": "91.169(c)",
      "description": "Alternate weather minimums",
      "status": "pass",
      "details": "LLHA forecast meets the standard alternate minimums.",
      "requiredValue": "600 ft / 2 SM (unless the alternate publishes its own)",
      "actualValue": "2500 ft / 6 SM"
    },
    {
      "regulation": "91.167",
      "description": "IFR fuel",
      "status": "pass",
      "details": "Fuel on board covers trip + alternate + 45-minute reserve.",
      "requiredValue": "470 lbs",
      "actualValue": "600 lbs"
    }
  ],
  "isAlternateRequired": true,
  "alternateRequiredReason": "1-2-3 rule not met: ceiling 1200 ft, below 2000 ft",
  "isFuelCompliant": true,
  "fuelDeficitLbs": 0,
  "fuel": {
    "tripLbs": 300,
    "alternateLbs": 80,
    "reserveLbs": 90,
    "reserveMin": 45,
    "holdingLbs": 0,
    "contingencyLbs": 0,
    "totalLbs": 470
  },
  "recommendations": [],
  "warnings": []
}
```

## detect_icing_risk

Rule-of-thumb airframe icing assessment: grades each cloud layer in the 0 to -40 °C band by temperature, cloud type and precipitation, adds icing PIREPs, and compares the worst icing with the aircraft's ice protection. Inputs: freezingLevelFt, cloudLayers (baseFt, topFt MSL, coverage, cloudType), optional temperatureProfile, precipitationType, iceProtection (none/partial/fiki), cruiseAltitudeFt, pireps, airmets. Returns overallRisk, icingLayers (intensity, iceType, reason), isAircraftCapable, exitAltitudes, warnings. Planning aid, not a forecast. Pairs well with: get_winds_aloft, get_metar_taf.

**Method and limits.** Rule-of-thumb grading (AC 91-74B; FAA-H-8083-28 ch. 18): cloud between 0 and −40 °C ices; −2 to −10 °C is the peak band (moderate, clear); colder is lighter and rime. Freezing rain makes it severe with supercooled large drops (SLD), and freezing rain or drizzle with no sub-freezing cloud (a warm layer aloft) is reported as a band from the surface to the freezing level; drizzle in sub-freezing cloud is SLD; CB/TCU raise it to at least moderate. Without a temperature profile, temperatures follow 1.98 °C per 1000 ft from the freezing level. Moderate or light icing needs a FIKI aircraft; severe icing and SLD clear nobody. A planning aid, not a forecast.

| Parameter                           | Type                                                                                                   | Required | Description                                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `freezingLevelFt`                   | number (0–60000)                                                                                       | yes      | Freezing level, feet MSL (0 when it is at the surface)                                                                            |
| `cloudLayers`                       | array of objects                                                                                       | yes      | Cloud layers along the route                                                                                                      |
| `cloudLayers[].baseFt`              | number (0–60000)                                                                                       | yes      | Cloud base, feet MSL                                                                                                              |
| `cloudLayers[].topFt`               | number (0–60000)                                                                                       | yes      | Cloud top, feet MSL                                                                                                               |
| `cloudLayers[].coverage`            | `few` \| `sct` \| `bkn` \| `ovc`                                                                       | yes      | Coverage: few, sct, bkn or ovc                                                                                                    |
| `cloudLayers[].cloudType`           | string                                                                                                 |          | Cloud type code, e.g. CU, TCU, CB, ST                                                                                             |
| `temperatureProfile`                | array of objects                                                                                       |          | Temperatures aloft. Without them, temperatures follow 2 °C per 1000 ft from the freezing level Default `[]`.                      |
| `temperatureProfile[].altitudeFt`   | number (-2000–60000)                                                                                   | yes      | Altitude, feet MSL                                                                                                                |
| `temperatureProfile[].temperatureC` | number (-90–60)                                                                                        | yes      | Temperature, °C                                                                                                                   |
| `precipitationType`                 | `none` \| `rain` \| `snow` \| `drizzle` \| `freezing_drizzle` \| `freezing_rain` \| `sleet` \| `mixed` |          | Precipitation along the route Default `"none"`.                                                                                   |
| `iceProtection`                     | `none` \| `partial` \| `fiki`                                                                          |          | none; partial (de-ice or anti-ice, not certified for known icing); fiki (certified for flight into known icing) Default `"none"`. |
| `cruiseAltitudeFt`                  | number (0–60000)                                                                                       |          | Planned cruise altitude, feet MSL                                                                                                 |
| `pireps`                            | array of objects                                                                                       |          | Pilot reports of icing Default `[]`.                                                                                              |
| `pireps[].altitudeFt`               | number (0–60000)                                                                                       | yes      | Reported altitude, feet MSL                                                                                                       |
| `pireps[].intensity`                | `trace` \| `light` \| `moderate` \| `severe`                                                           | yes      |                                                                                                                                   |
| `pireps[].iceType`                  | `rime` \| `clear` \| `mixed`                                                                           |          | Default `"mixed"`.                                                                                                                |
| `pireps[].location`                 | string                                                                                                 |          |                                                                                                                                   |
| `airmets`                           | array of string                                                                                        |          | Icing AIRMET / SIGMET texts in force Default `[]`.                                                                                |

Example:

```json
{
  "freezingLevelFt": 6000,
  "cloudLayers": [
    {
      "baseFt": 5000,
      "topFt": 11000,
      "coverage": "bkn"
    }
  ],
  "iceProtection": "none",
  "cruiseAltitudeFt": 9000
}
```

Result (`data`):

```json
{
  "overallRisk": "moderate",
  "icingLayers": [
    {
      "baseFt": 5000,
      "topFt": 11000,
      "intensity": "moderate",
      "iceType": "clear",
      "reason": "Temperature in the peak icing range (-2 to -10 °C)"
    }
  ],
  "freezingLevelFt": 6000,
  "cruiseTemperatureC": -5.9,
  "isAircraftCapable": false,
  "exitAltitudes": {
    "belowFt": 5000,
    "aboveFt": 12000
  },
  "recommendations": [
    "Descend below 5000 ft (above freezing) if terrain allows.",
    "Climb above 12000 ft to get clear of the icing.",
    "Plan an escape route before entering cloud, and watch ice accumulation continuously."
  ],
  "warnings": [
    "moderate icing forecast: flight into known icing needs an aircraft certified for it (FIKI)."
  ]
}
```

## compare_diversions

Scores and ranks diversion airports from the current position: distance, weather against rough approach minimums, runway length, fuel on arrival and facilities, weighted by urgency (normal/urgent/emergency). Inputs: latitude, longitude, groundSpeedKt, fuelRemainingLbs, fuelFlowPph, reserveFuelLbs, minRunwayLengthFt, optional requireIls / requireAtc, candidates (icao, latitude, longitude, longestRunwayFt, hasIls, hasAtc, weather). Returns options (suitable first, with score, scoreBreakdown, eteMin, fuelOnArrivalLbs, warnings), recommended, maxRangeNm and isEmergencyAdvised. Pairs well with: find_nearby_airports, get_metar_taf.

**Method and limits.** Each candidate gets a 0–100 score from five parts (distance relative to the range, weather, runway margin, fuel on arrival, facilities); the urgency sets the weights (emergency puts 45 of the 100 points on distance). Suitable means reachable with the reserve, long enough runway, weather above rough approach minimums (ILS 200 ft / ½ SM, otherwise 500 ft / 1 SM: check the charts) and any `requireIls` / `requireAtc`. Suitable airports always rank first; an unreachable airport scores 0.

| Parameter                             | Type                                       | Required | Description                                                                                |
| ------------------------------------- | ------------------------------------------ | -------- | ------------------------------------------------------------------------------------------ |
| `latitude`                            | number (-90–90)                            | yes      | Latitude, decimal degrees (-90 to 90)                                                      |
| `longitude`                           | number (-180–180)                          | yes      | Longitude, decimal degrees (-180 to 180)                                                   |
| `groundSpeedKt`                       | number (>0–1000)                           | yes      | Ground speed, knots                                                                        |
| `fuelRemainingLbs`                    | number (0–1000000)                         | yes      | Usable fuel remaining, pounds                                                              |
| `fuelFlowPph`                         | number (>0–50000)                          | yes      | Fuel flow, pounds per hour                                                                 |
| `reserveFuelLbs`                      | number (0–1000000)                         |          | Fuel to keep on landing, pounds Default `0`.                                               |
| `minRunwayLengthFt`                   | number (0–20000)                           | yes      | Shortest usable runway, feet                                                               |
| `urgency`                             | `normal` \| `urgent` \| `emergency`        |          | normal, urgent or emergency: the more urgent, the more distance counts Default `"normal"`. |
| `requireIls`                          | boolean                                    |          | Only an airport with an ILS is suitable Default `false`.                                   |
| `requireAtc`                          | boolean                                    |          | Only an airport with a tower is suitable Default `false`.                                  |
| `candidates`                          | array of objects                           | yes      | Airports to compare                                                                        |
| `candidates[].icao`                   | string                                     | yes      | Airport identifier, e.g. LCPH                                                              |
| `candidates[].name`                   | string                                     |          |                                                                                            |
| `candidates[].latitude`               | number (-90–90)                            | yes      | Latitude, decimal degrees (-90 to 90)                                                      |
| `candidates[].longitude`              | number (-180–180)                          | yes      | Longitude, decimal degrees (-180 to 180)                                                   |
| `candidates[].longestRunwayFt`        | number (0–20000)                           | yes      | Longest runway, feet                                                                       |
| `candidates[].hasIls`                 | boolean                                    |          | Has an ILS (precision approach) Default `false`.                                           |
| `candidates[].hasAtc`                 | boolean                                    |          | Has a control tower Default `false`.                                                       |
| `candidates[].hasFuel`                | boolean                                    |          | Sells fuel Default `false`.                                                                |
| `candidates[].hasMaintenance`         | boolean                                    |          | Has maintenance Default `false`.                                                           |
| `candidates[].weather`                | object                                     |          | Current or forecast weather at the airport                                                 |
| `candidates[].weather.ceilingFt`      | number (0–60000)                           |          | Ceiling, feet above the airport                                                            |
| `candidates[].weather.visibilitySm`   | number (0–100)                             |          | Visibility, statute miles                                                                  |
| `candidates[].weather.flightCategory` | `VFR` \| `MVFR` \| `IFR` \| `LIFR`         |          |                                                                                            |
| `candidates[].weather.trend`          | `improving` \| `stable` \| `deteriorating` |          |                                                                                            |

Example:

```json
{
  "latitude": 33.4,
  "longitude": 34.2,
  "groundSpeedKt": 140,
  "fuelRemainingLbs": 250,
  "fuelFlowPph": 60,
  "reserveFuelLbs": 45,
  "minRunwayLengthFt": 3000,
  "candidates": [
    {
      "icao": "LCLK",
      "latitude": 34.875,
      "longitude": 33.6249,
      "longestRunwayFt": 9843,
      "hasIls": true,
      "hasAtc": true
    },
    {
      "icao": "LCPH",
      "latitude": 34.718,
      "longitude": 32.4857,
      "longestRunwayFt": 8858,
      "hasIls": true,
      "hasAtc": true
    }
  ]
}
```

Result (`data`):

```json
{
  "recommended": {
    "icao": "LCLK",
    "score": 80,
    "reasoning": "best score: ILS, tower"
  },
  "options": [
    {
      "icao": "LCLK",
      "distanceNm": 93.1,
      "bearingDeg": 342,
      "eteMin": 40,
      "fuelRequiredLbs": 40,
      "fuelOnArrivalLbs": 210,
      "longestRunwayFt": 9843,
      "hasIls": true,
      "hasAtc": true,
      "isReachable": true,
      "isRunwaySuitable": true,
      "isWeatherSuitable": true,
      "isSuitable": true,
      "score": 80,
      "scoreBreakdown": {
        "distance": 20.1,
        "weather": 15,
        "runway": 20,
        "fuel": 15,
        "facilities": 10
      },
      "warnings": []
    },
    {
      "icao": "LCPH",
      "distanceNm": 116.3,
      "bearingDeg": 313,
      "eteMin": 50,
      "fuelRequiredLbs": 50,
      "fuelOnArrivalLbs": 200,
      "longestRunwayFt": 8858,
      "hasIls": true,
      "hasAtc": true,
      "isReachable": true,
      "isRunwaySuitable": true,
      "isWeatherSuitable": true,
      "isSuitable": true,
      "score": 79,
      "scoreBreakdown": {
        "distance": 18.9,
        "weather": 15,
        "runway": 20,
        "fuel": 15,
        "facilities": 10
      },
      "warnings": []
    }
  ],
  "enduranceMin": 250,
  "maxRangeNm": 478,
  "hasSuitableOption": true,
  "isEmergencyAdvised": false,
  "explanation": "2 of 2 airports are suitable within 478 NM. Best: LCLK (score 80)."
}
```

## calculate_optimal_altitude

Compares candidate cruise levels by wind-corrected ground speed and, when fuel flows are given, by nautical miles per pound. Inputs: trueCourseDeg, tasKt, levels (flightLevel, windDirectionDeg, windSpeedKt, optional tasKt and fuelFlowPph per level), optional routeDistanceNm for trip time and fuel. Returns recommendedFlightLevel, bestForSpeedFlightLevel, bestForFuelFlightLevel and per-level headwindKt, crosswindKt, groundSpeedKt, nmPerLb, tripTimeMin, tripFuelLbs. Pairs well with: get_winds_aloft, calculate_fuel_profile.

**Method and limits.** Ground speed per level from the wind triangle (crosswind included). When every level gives a fuel flow, the recommendation is the best specific range (NM per pound); otherwise the best ground speed (`bestForFuelFlightLevel` still reports the best of the levels that have one). Give each level its own `tasKt` when TAS changes with altitude.

| Parameter                   | Type              | Required | Description                                              |
| --------------------------- | ----------------- | -------- | -------------------------------------------------------- |
| `trueCourseDeg`             | number (0–360)    | yes      | True course, degrees                                     |
| `tasKt`                     | number (>0–1000)  | yes      | Cruise true airspeed, knots, for levels that give none   |
| `levels`                    | array of objects  | yes      | Candidate cruise levels with their winds aloft           |
| `levels[].flightLevel`      | integer (0–600)   | yes      | Flight level, e.g. 90 for FL090                          |
| `levels[].windDirectionDeg` | number (0–360)    | yes      | Wind direction (from) at this level, degrees true        |
| `levels[].windSpeedKt`      | number (0–300)    | yes      | Wind speed at this level, knots                          |
| `levels[].tasKt`            | number (>0–1000)  |          | True airspeed at this level, knots (defaults to tasKt)   |
| `levels[].fuelFlowPph`      | number (>0–50000) |          | Cruise fuel flow at this level, pounds per hour          |
| `routeDistanceNm`           | number (0–20000)  |          | Route distance, nautical miles (adds trip time and fuel) |

Example:

```json
{
  "trueCourseDeg": 300,
  "tasKt": 140,
  "routeDistanceNm": 185,
  "levels": [
    {
      "flightLevel": 50,
      "windDirectionDeg": 270,
      "windSpeedKt": 10,
      "fuelFlowPph": 62
    },
    {
      "flightLevel": 90,
      "windDirectionDeg": 280,
      "windSpeedKt": 25,
      "tasKt": 145,
      "fuelFlowPph": 58
    }
  ]
}
```

Result (`data`):

```json
{
  "recommendedFlightLevel": 50,
  "bestForSpeedFlightLevel": 50,
  "bestForFuelFlightLevel": 50,
  "levels": [
    {
      "flightLevel": 50,
      "windDirectionDeg": 270,
      "windSpeedKt": 10,
      "headwindKt": 9,
      "crosswindKt": -5,
      "tasKt": 140,
      "groundSpeedKt": 131,
      "fuelFlowPph": 62,
      "nmPerLb": 2.117,
      "tripTimeMin": 85,
      "tripFuelLbs": 87
    },
    {
      "flightLevel": 90,
      "windDirectionDeg": 280,
      "windSpeedKt": 25,
      "headwindKt": 23,
      "crosswindKt": -9,
      "tasKt": 145,
      "groundSpeedKt": 121,
      "fuelFlowPph": 58,
      "nmPerLb": 2.091,
      "tripTimeMin": 92,
      "tripFuelLbs": 88
    }
  ],
  "explanation": "Fastest: FL050 at 131 kt ground speed. Most NM per pound: FL050 (2.117 NM/lb). Recommended: FL050."
}
```

## calculate_fuel_profile

Climb, cruise and descent fuel and time for a route, with top-of-climb and top-of-descent distances; on a short route it finds the highest altitude the distance allows. Inputs: routeDistanceNm, cruiseAltitudeFt, departureElevationFt, destinationElevationFt, performance (climb / cruise / descent rates in fpm, speeds in kt, fuel flows in pph), optional cruiseSegments for step climbs (fromNm, fuelFlowPph, speedKt, altitudeFt: each later segment at its own flow; level changes taken as instant). Speeds are used as ground speeds. Returns phases (distanceNm, timeMin, fuelLbs), totalFuelLbs, totalTimeMin, topOfClimbNm, topOfDescentNm, topAltitudeFt, isCruiseAltitudeReached. Pairs well with: calculate_optimal_altitude, check_flight_compliance.

**Method and limits.** Climb and descent distance from rate and speed (NM per foot = speed / (60 × rate)). On a route too short for the cruise altitude, it solves for the highest altitude where climb and descent distance add up to the route and reports `isCruiseAltitudeReached: false`. Speeds are used as ground speeds; there is no wind model. With `cruiseSegments`, the climb goes to `cruiseAltitudeFt`, each segment is a cruise phase from its `fromNm` at its own fuel flow (speed and altitude carried forward when left out), the descent starts from the last segment's altitude, and each level change is instant (its climb fuel is not planned; the explanation says so). A segment that starts in the climb or past top of descent is an error.

| Parameter                        | Type                 | Required | Description                                                        |
| -------------------------------- | -------------------- | -------- | ------------------------------------------------------------------ |
| `routeDistanceNm`                | number (>0–20000)    | yes      | Route distance, nautical miles                                     |
| `cruiseAltitudeFt`               | number (0–60000)     | yes      | Planned cruise altitude, feet MSL                                  |
| `departureElevationFt`           | number (-2000–60000) | yes      | Departure elevation, feet MSL                                      |
| `destinationElevationFt`         | number (-2000–60000) | yes      | Destination elevation, feet MSL                                    |
| `performance`                    | object               | yes      | Aircraft performance for each phase, from the POH or AFM           |
| `performance.climbRateFpm`       | number (>0–10000)    | yes      | Average climb rate, feet per minute                                |
| `performance.climbSpeedKt`       | number (>0–1000)     | yes      | Average ground speed in the climb, knots (TAS in still air)        |
| `performance.climbFuelFlowPph`   | number (>0–50000)    | yes      | Climb fuel flow, pounds per hour                                   |
| `performance.cruiseSpeedKt`      | number (>0–1000)     | yes      | Cruise ground speed, knots (TAS in still air)                      |
| `performance.cruiseFuelFlowPph`  | number (>0–50000)    | yes      | Cruise fuel flow, pounds per hour                                  |
| `performance.descentRateFpm`     | number (>0–10000)    | yes      | Average descent rate, feet per minute                              |
| `performance.descentSpeedKt`     | number (>0–1000)     | yes      | Average ground speed in the descent, knots (TAS in still air)      |
| `performance.descentFuelFlowPph` | number (>0–50000)    | yes      | Descent fuel flow, pounds per hour                                 |
| `cruiseSegments`                 | object[] (1–10)      |          | Step climbs and later cruise conditions, in route order            |
| `cruiseSegments[].fromNm`        | number (>0–20000)    | yes      | Where this segment starts, nautical miles from departure           |
| `cruiseSegments[].fuelFlowPph`   | number (>0–50000)    | yes      | Cruise fuel flow from here on, pounds per hour                     |
| `cruiseSegments[].speedKt`       | number (>0–1000)     |          | Cruise ground speed from here on, knots. Default: the previous one |
| `cruiseSegments[].altitudeFt`    | number (0–60000)     |          | Cruise altitude from here on, feet MSL. Default: the previous one  |

Example:

```json
{
  "routeDistanceNm": 185,
  "cruiseAltitudeFt": 9000,
  "departureElevationFt": 135,
  "destinationElevationFt": 8,
  "performance": {
    "climbRateFpm": 700,
    "climbSpeedKt": 90,
    "climbFuelFlowPph": 90,
    "cruiseSpeedKt": 140,
    "cruiseFuelFlowPph": 60,
    "descentRateFpm": 500,
    "descentSpeedKt": 150,
    "descentFuelFlowPph": 40
  }
}
```

Result (`data`):

```json
{
  "phases": [
    {
      "phase": "climb",
      "startAltitudeFt": 135,
      "endAltitudeFt": 9000,
      "distanceNm": 19,
      "timeMin": 13,
      "fuelLbs": 19,
      "speedKt": 90
    },
    {
      "phase": "cruise",
      "startAltitudeFt": 9000,
      "endAltitudeFt": 9000,
      "distanceNm": 121,
      "timeMin": 52,
      "fuelLbs": 52,
      "speedKt": 140
    },
    {
      "phase": "descent",
      "startAltitudeFt": 9000,
      "endAltitudeFt": 8,
      "distanceNm": 45,
      "timeMin": 18,
      "fuelLbs": 12,
      "speedKt": 150
    }
  ],
  "totalFuelLbs": 83,
  "totalTimeMin": 83,
  "topOfClimbNm": 19,
  "topOfDescentNm": 140,
  "cruiseDistanceNm": 121,
  "topAltitudeFt": 9000,
  "isCruiseAltitudeReached": true,
  "explanation": "Climb 19 NM, cruise 121 NM, descent 45 NM. Total 83 lbs, 83 min."
}
```

## find_weather_deviation

Finds lateral deviations around circular weather hazards on a route at the cruise level, keeping a clearance (at least 20 NM from severe thunderstorms, per AC 00-24C), and an altitude alternative when a band of usable levels is given. Inputs: routePoints, cruiseFlightLevel, hazards (latitude, longitude, radiusNm, hazardType, severity, optional min/maxFlightLevel), optional maxDeviationNm (default 50), clearanceNm (default 5), minFlightLevel / maxFlightLevel, groundSpeedKt. Returns suggestedRoute (deviation waypoints marked), lateralDeviationNm, additionalDistanceNm, additionalTimeMin, direction, altitudeOption, avoidedHazards and unavoidableHazards. Planning sketch; check against airspace. Pairs well with: render_route_map, detect_weather_hazards.

**Method and limits.** Hazards are circles. A hazard counts when the cruise level is inside its level band and a leg passes within radius + clearance (great-circle cross-track distance). The detour is two waypoints parallel to the leg, abeam the hazard ± (radius + clearance), offset away from the centre, so no part of it comes closer than radius + clearance. Severe or extreme convection gets at least 20 NM (AC 00-24C). A hazard that needs more than `maxDeviationNm`, or that covers a route point (a turn point or an end, where a parallel offset cannot help), is reported in `unavoidableHazards` with a `reason`. With `minFlightLevel` / `maxFlightLevel`, `altitudeOption` is the nearest level clear of every crossing hazard. A planning sketch: check it against airspace and ATC.

| Parameter                  | Type                                                                 | Required | Description                                                       |
| -------------------------- | -------------------------------------------------------------------- | -------- | ----------------------------------------------------------------- |
| `routePoints`              | array of objects                                                     | yes      | Route from departure to destination, in order (at least 2 points) |
| `routePoints[].latitude`   | number (-90–90)                                                      | yes      | Latitude, decimal degrees (-90 to 90)                             |
| `routePoints[].longitude`  | number (-180–180)                                                    | yes      | Longitude, decimal degrees (-180 to 180)                          |
| `routePoints[].identifier` | string                                                               |          | Waypoint or airport identifier, e.g. LLBG                         |
| `cruiseFlightLevel`        | integer (0–600)                                                      | yes      | Planned cruise flight level, e.g. 120                             |
| `hazards`                  | array of objects                                                     | yes      | Hazard areas as circles                                           |
| `hazards[].latitude`       | number (-90–90)                                                      | yes      | Latitude, decimal degrees (-90 to 90)                             |
| `hazards[].longitude`      | number (-180–180)                                                    | yes      | Longitude, decimal degrees (-180 to 180)                          |
| `hazards[].radiusNm`       | number (>0–500)                                                      | yes      | Hazard radius, nautical miles                                     |
| `hazards[].hazardType`     | `convection` \| `turbulence` \| `icing` \| `volcanic_ash` \| `other` | yes      |                                                                   |
| `hazards[].severity`       | `light` \| `moderate` \| `severe` \| `extreme`                       | yes      |                                                                   |
| `hazards[].minFlightLevel` | integer (0–600)                                                      |          | Lowest level affected (omit for surface)                          |
| `hazards[].maxFlightLevel` | integer (0–600)                                                      |          | Highest level affected (omit for no top)                          |
| `hazards[].description`    | string                                                               |          |                                                                   |
| `maxDeviationNm`           | number (0–500)                                                       |          | Largest lateral deviation allowed, nautical miles Default `50`.   |
| `clearanceNm`              | number (0–100)                                                       |          | Margin to keep outside each hazard, nautical miles Default `5`.   |
| `minFlightLevel`           | integer (0–600)                                                      |          | Lowest level you may use, for an altitude alternative             |
| `maxFlightLevel`           | integer (0–600)                                                      |          | Highest level you may use, for an altitude alternative            |
| `groundSpeedKt`            | number (>0–1000)                                                     |          | Ground speed, knots (adds the extra time)                         |

Example:

```json
{
  "routePoints": [
    {
      "latitude": 32.0114,
      "longitude": 34.8867,
      "identifier": "LLBG"
    },
    {
      "latitude": 34.875,
      "longitude": 33.6249,
      "identifier": "LCLK"
    }
  ],
  "cruiseFlightLevel": 100,
  "hazards": [
    {
      "latitude": 33.45,
      "longitude": 34.25,
      "radiusNm": 15,
      "hazardType": "convection",
      "severity": "moderate"
    }
  ],
  "groundSpeedKt": 140
}
```

Result (`data`):

```json
{
  "isDeviationRequired": true,
  "suggestedRoute": [
    {
      "latitude": 32.0114,
      "longitude": 34.8867,
      "identifier": "LLBG",
      "isDeviation": false
    },
    {
      "latitude": 33.25125661198504,
      "longitude": 34.761312685024336,
      "identifier": "DEV1A",
      "isDeviation": true,
      "deviationSide": "right"
    },
    {
      "latitude": 33.87736639307395,
      "longitude": 34.48812413310998,
      "identifier": "DEV1B",
      "isDeviation": true,
      "deviationSide": "right"
    },
    {
      "latitude": 34.875,
      "longitude": 33.6249,
      "identifier": "LCLK",
      "isDeviation": false
    }
  ],
  "lateralDeviationNm": 19,
  "additionalDistanceNm": 5.1,
  "additionalTimeMin": 2,
  "direction": "right",
  "altitudeOption": null,
  "avoidedHazards": [
    {
      "hazardType": "convection",
      "severity": "moderate",
      "deviationSide": "right",
      "offsetNm": 19
    }
  ],
  "unavoidableHazards": [],
  "explanation": "1 of 1 hazards avoided laterally, +5.1 NM."
}
```

## compare_speed_profiles

Compares cruise power settings over a route: wind-corrected ground speed, trip time, trip fuel and fuel on landing for each, the time-for-fuel trade-off, and a recommendation (fastest option that lands with the reserve plus 10%). Inputs: routeDistanceNm, trueCourseDeg, speedOptions (name, tasKt, fuelFlowPph), optional windDirectionDeg + windSpeedKt, fuelOnboardLbs, reserveFuelLbs. Returns options (groundSpeedKt, tripTimeMin, tripFuelLbs, fuelOnLandingLbs, nmPerLb, hasReserve), minTime, minFuel, recommended, tradeoff. Pairs well with: calculate_optimal_altitude, get_aircraft_performance.

**Method and limits.** Trip time and fuel per power setting over a fixed distance, wind-corrected. Recommends the fastest option that lands with the reserve plus 10%; if none, the least-fuel option that still lands with the reserve; if none, no recommendation.

| Parameter                    | Type               | Required | Description                                       |
| ---------------------------- | ------------------ | -------- | ------------------------------------------------- |
| `routeDistanceNm`            | number (>0–20000)  | yes      | Route distance, nautical miles                    |
| `trueCourseDeg`              | number (0–360)     | yes      | True course, degrees                              |
| `speedOptions`               | array of objects   | yes      | Cruise options to compare                         |
| `speedOptions[].name`        | string             | yes      | Power setting name, e.g. 75% or long-range cruise |
| `speedOptions[].tasKt`       | number (>0–1000)   | yes      | True airspeed, knots                              |
| `speedOptions[].fuelFlowPph` | number (>0–50000)  | yes      | Fuel flow, pounds per hour                        |
| `windDirectionDeg`           | number (0–360)     |          | Wind direction (from), degrees true               |
| `windSpeedKt`                | number (0–300)     |          | Wind speed, knots                                 |
| `fuelOnboardLbs`             | number (0–1000000) | yes      | Fuel on board, pounds                             |
| `reserveFuelLbs`             | number (0–1000000) | yes      | Fuel that must remain on landing, pounds          |

Example:

```json
{
  "routeDistanceNm": 185,
  "trueCourseDeg": 320,
  "speedOptions": [
    {
      "name": "75%",
      "tasKt": 140,
      "fuelFlowPph": 60
    },
    {
      "name": "55%",
      "tasKt": 118,
      "fuelFlowPph": 42
    }
  ],
  "windDirectionDeg": 290,
  "windSpeedKt": 20,
  "fuelOnboardLbs": 240,
  "reserveFuelLbs": 45
}
```

Result (`data`):

```json
{
  "options": [
    {
      "name": "75%",
      "tasKt": 140,
      "groundSpeedKt": 122,
      "tripTimeMin": 91,
      "tripFuelLbs": 91,
      "fuelOnLandingLbs": 149,
      "nmPerLb": 2.039,
      "hasReserve": true
    },
    {
      "name": "55%",
      "tasKt": 118,
      "groundSpeedKt": 100,
      "tripTimeMin": 111,
      "tripFuelLbs": 78,
      "fuelOnLandingLbs": 162,
      "nmPerLb": 2.387,
      "hasReserve": true
    }
  ],
  "minTime": "75%",
  "minFuel": "55%",
  "recommended": "75%",
  "recommendationReason": "Fastest option that lands with the reserve plus 10%.",
  "tradeoff": {
    "timeSavedMin": 20,
    "extraFuelLbs": 13,
    "minutesPerLb": 1.54
  },
  "explanation": "Fastest: 75% (91 min, 91 lbs). Least fuel: 55% (111 min, 78 lbs). Going fast saves 20 min for 13 lbs."
}
```

## calculate_flight_duty_period

Flightcrew duty limits under 14 CFR Part 117 (US Part 121 passenger operations) for one flight duty period (FDP). Inputs: reportTimeLocal (acclimated), flightSegments, pilots (2 unaugmented, 3 or 4 augmented with restFacilityClass), isAcclimated, optional plannedFlightTimeHr, plannedFdpHr and history. Returns maxFlightTimeHr, maxFdpHr, checks (rule, citation, limit, value, unit, status pass / fail / not_checked), isWithinLimits, missingData and notes. Pairs well with: generate_nav_log, get_cfr_section.

**Method and limits.** Table A, B and C cells and the limits of 117.11, 117.13(b), 117.17(b) and (d), 117.23 and 117.25 are transcribed from eCFR (Title 14, read 2026-12-13); each check cites its paragraph. The row of a table is the last whose start is not after the report time. Cumulative totals are checked as the history given plus this FDP, so give the totals of the windows ending at the report time. Nothing is assumed: a figure not given leaves its check `not_checked` and is listed in `missingData`, and `isWithinLimits` is `null` until no check is missing. Extensions (117.19) are for unforeseen circumstances and are never planned. Not covered: split duty (117.15), reserve (117.21), deadhead rest (117.25(g)), the 56-hour rest after travel across more than 60° of longitude (117.25(d)), and the in-flight rest of 117.17(c) (noted for augmented crews). Planning aid; the certificate holder's approved schedule and the regulation decide.

| Parameter                           | Type           | Required | Description                                                                               |
| ----------------------------------- | -------------- | -------- | ----------------------------------------------------------------------------------------- |
| `reportTimeLocal`                   | string (HH:MM) | yes      | Scheduled start of the FDP, acclimated local time (not acclimated: where last acclimated) |
| `flightSegments`                    | integer (1–20) | yes      | Flight segments in the FDP (Table B column; 7 and more share one)                         |
| `pilots`                            | 2, 3 or 4      |          | Default 2 (unaugmented, Table B); 3 or 4 use Table C                                      |
| `restFacilityClass`                 | 1, 2 or 3      | \*       | In-flight rest facility class of 117.3; required for 3 or 4 pilots                        |
| `isAcclimated`                      | boolean        |          | Default true; false takes 30 minutes off the FDP                                          |
| `plannedFlightTimeHr`               | number (0–24)  |          | Scheduled flight time of this FDP, hours                                                  |
| `plannedFdpHr`                      | number (0–30)  |          | Scheduled FDP, from report until the aircraft is parked after the last flight, hours      |
| `history.flightTimeLast672HoursHr`  | number         |          | Flight time in the 672 hours before this FDP (117.23(b)(1), limit 100)                    |
| `history.flightTimeLast365DaysHr`   | number         |          | Flight time in the 365 days before this FDP (117.23(b)(2), limit 1,000)                   |
| `history.fdpLast168HoursHr`         | number         |          | FDP hours in the 168 hours before this FDP (117.23(c)(1), limit 60)                       |
| `history.fdpLast672HoursHr`         | number         |          | FDP hours in the 672 hours before this FDP (117.23(c)(2), limit 190)                      |
| `history.restBeforeFdpHr`           | number         |          | Rest immediately before this FDP (117.25(e), at least 10)                                 |
| `history.longestRestLast168HoursHr` | number         |          | Longest time free from all duty in the 168 hours before this FDP (117.25(b), at least 30) |

Example: 07:30 report, one segment, 3 pilots with a class 1 rest facility, 12.5 h flight time, 14 h FDP: flight time at most 13 h (117.11(a)(2)), FDP at most 17 h (117.17(a), Table C), both pass.

## calculate_cold_temperature_correction

Correct published minimum altitudes for low temperature with the ICAO PANS-OPS equation behind its cold temperature table (Doc 8168 Vol III 4.3.3, Table 2-4-1). Inputs: aerodromeTemperatureC (at the altimeter setting source), aerodromeElevationFt, altitudes. Returns isaTemperatureC, isaDeviationC, isCorrectionRequired, altitudes (heightAboveAerodromeFt, correctionFt, correctedAltitudeFt), method and notes. Pairs well with: get_metar_taf, get_airport.

**Method and limits.** `Correction = H × (15 − t0) / (273 + t0 − 0.5 × L0 × (H + Hss))`, with H the height above the aerodrome, t0 the aerodrome temperature adjusted to sea level and L0 = 0.00198 °C/ft, rounded up to the next 10 ft (Table 2-4-1 Note 1). For a sea-level aerodrome it reproduces every cell of Table 2-4-1 b); higher aerodromes get the smaller, specific correction. Zero at or above ISA (cold only) and for altitudes not above the aerodrome. Within 5 % for setting sources up to 10,000 ft and heights up to 5,000 ft above them (4.3.3), with a note outside that range; it assumes a standard lapse rate (4.3.5). The notes repeat which altitudes to correct (Vol I 1.7.1), the 20 % of MOC guidance (4.3.6) and the baro-VNAV limits (Vol I 5.4.3.7). Full derivation, worked example and validation: [cold-temperature-correction.md](cold-temperature-correction.md).

| Parameter               | Type                 | Required | Description                                                                         |
| ----------------------- | -------------------- | -------- | ----------------------------------------------------------------------------------- |
| `aerodromeTemperatureC` | number (−70–50)      | yes      | Temperature at the altimeter setting source (normally the aerodrome), °C            |
| `aerodromeElevationFt`  | number (−1500–15000) | yes      | Elevation of the altimeter setting source and temperature reporting point, feet MSL |
| `altitudes`             | array (1–20)         | yes      | Published minimum altitudes: `{ label?, altitudeFt }`, feet MSL                     |

Example: aerodrome 2,000 ft at −20 °C (ISA−31): IF 5,000 → 5,370, FAF 3,500 → 3,690, MDA 2,460 → 2,520, missed approach 6,000 → 6,500 ft.

## check_plan_assumptions

Check whether the assumptions behind a plan still hold. Input: up to 20 `assumptions`, each with a `type`, its own limits and, except `other`, a time window (`fromUtc`, `toUtc`, at most 48 hours). Returns one result per assumption, in the order given: `status`, `summary`, `limits` (the worst forecast value and its margin), `evidence` (the reports, as issued) and `notes`.

| `type`               | Checks                                                                  | Against                                         | Limits                                                                                      |
| -------------------- | ----------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `weather_minima`     | Ceiling and visibility at `icao`                                        | TAF                                             | `minCeilingFt`, `minVisibilityM` (at least one)                                             |
| `runway_wind`        | Crosswind and tailwind on `runway` at `icao`                            | TAF                                             | `maxCrosswindKt`, `maxTailwindKt` (at least one); `includeGusts` (true), `runwayHeadingDeg` |
| `facility_available` | A `facility` (`runway`, `ils`, `navaid`) named by `identifier`          | NOTAMs of `icao` (needs a key, as `get_notams`) | none                                                                                        |
| `no_sigmet`          | None along `routePoints` at `altitudeFt`                                | SIGMETs (international and US)                  | `corridorNm` (25), `verticalMarginFt` (2,000)                                               |
| `other`              | Nothing: kept in the list so that it is not forgotten; always `unknown` | –                                               | `label` required                                                                            |

| `status`  | Meaning                                                                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `broken`  | The prevailing forecast is beyond a limit, a NOTAM puts the facility out of use, or a SIGMET is on the route at the level                               |
| `at_risk` | Only a TEMPO or PROB group, a variable wind, a restriction or an unclear NOTAM, or a SIGMET without levels is against it                                |
| `unknown` | It could not be checked: no TAF or not for all of the window, a source that failed or is stale, a runway the airport doesn't have, a window in the past |
| `holds`   | Checked for the whole window, with nothing against it                                                                                                   |

**Method and limits.**

- **TAF.** A change (BECMG) may happen at any time in its period, so worsening counts from the start of the period and improvement from its end. No ceiling, and visibility of 6 SM (10 km) or more, meet any limit (`value` null).
- **Wind.** The runway heading is the designator × 10 plus the magnetic variation, up to 5° off, unless `runwayHeadingDeg` gives the exact one. A variable wind counts with its full speed, but only as a possibility.
- **NOTAMs.** Out of use is read from the ICAO NOTAM Code only (closed, unserviceable, withdrawn). Other conditions, and plain language without a code that reads like an outage, give `at_risk`. A runway is found by its designator in the E) text; a closed aerodrome counts for all its runways. An ILS is out of use with its localizer, glide path or runway; its DME, markers and category II / III parts, or an approach not authorized, give `at_risk`. NOTAMs that only name the facility (a taxiway light, an obstacle) are listed by number in `notes`.
- **SIGMETs.** They are issued at most 4 hours ahead (ICAO Annex 3, 7.1.6), so a window that ends later is `unknown` unless one is already there. One that ends before the window is quoted, because it may be renewed. The whole route is checked for the whole window; check climb and descent, at their own levels, as separate assumptions.

`holds` means that nothing issued so far is against the assumption. It is not a forecast of its own, and there is no go / no-go verdict.

Example (2026-12-29, for 02:30Z to 05:30Z the next day): LLBG runway 26 with `maxCrosswindKt` 20 is `at_risk`, because "PROB40 TEMPO 2919/3008 21016G26KT" gives a possible 21.3 kt while the prevailing wind gives 8 kt.
