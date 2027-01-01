# Reference flights

A reference flight is one flight in one JSON file: what a plan needs, and the figures a pilot or dispatcher got for it. The test suite plans every file with the pure tools and compares. A change that moves a figure out of its tolerance fails the tests and says which figure.

The files are in `tests/reference-flights/flights/`. The format is `tests/reference-flights/format.ts`, the runner `tests/reference-flights/runner.ts`, and the tests `tests/reference-flights/reference-flights.test.ts`.

```bash
npx vitest run tests/reference-flights
```

The runner reads no live service and needs no key. Data a live service would have given, such as winds, is written into the file.

**Not for operational navigation.** A reference flight shows that the tools still reproduce a known plan. It says nothing about today's airways, weather or NOTAMs.

## What is compared

| Figure                | Planned by                                                           | Needs                                           |
| --------------------- | -------------------------------------------------------------------- | ----------------------------------------------- |
| `routeDistanceNm`     | `render_route_map` (no basemap): `totalDistanceNm` of `route.points` | the route                                       |
| `directDistanceNm`    | `render_route_map`: the first route point direct to the last         | the route                                       |
| `flightTimeMin`       | `generate_nav_log`: `totals.eteMin`                                  | `performance.cruise.tasKt`                      |
| `tripFuelLbs`         | `generate_nav_log`: `fuel.tripLbs`                                   | a fuel flow for cruise and for each phase given |
| `contingencyFuelLbs`  | `generate_nav_log`: `fuel.contingencyLbs`                            | a fuel flow and `reserves.contingencyPercent`   |
| `finalReserveFuelLbs` | `generate_nav_log`: `fuel.finalReserveLbs`                           | a fuel flow and `reserves.finalReserveMin`      |

Each figure ends in one of four ways:

- **pass**: the planned value is within the tolerance of the expected one.
- **fail**: it is not. The test fails with the figure, the expected value, the tolerance and the value found:
  `routeDistanceNm is out of tolerance: expected 170, tolerance ± 0.5, found 162.1 (off by 7.9)`
- **not measured**: the file has an expected value, but not the inputs the figure needs. The runner says which input is missing and estimates nothing. This does not fail the test.
- **no expectation**: the file's expected value is `null`. Nothing is compared.

A file must have at least one figure that passes, so a flight cannot pass by comparing nothing.

Not planned yet: the route itself (the route is an input, so a shorter route from `find_enroute_route` does not change a reference flight), the alternate, step climbs, taxi fuel, weight and balance, and takeoff and landing.

## The file

`tests/reference-flights/flights/da40-lgav-lgts.json` is a complete example. Every key below is required; a key the format does not have is an error.

| Key                             | Contents                                                                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `formatVersion`                 | `1`                                                                                                                                          |
| `id`                            | Lower case with hyphens, e.g. `da40-lgav-lgts`. The file is `<id>.json`                                                                      |
| `title`                         | One line: aircraft, from, to, level                                                                                                          |
| `source`                        | Where the flight comes from: whose plan, made with what                                                                                      |
| `notes`                         | What is missing from the inputs and why, and where the elevations come from                                                                  |
| `inputs.departureIcao`          | ICAO code. The first route point                                                                                                             |
| `inputs.destinationIcao`        | ICAO code. The last route point                                                                                                              |
| `inputs.aircraftType`           | ICAO type designator, e.g. `DA40`, `B738`                                                                                                    |
| `inputs.cruiseAltitudeFt`       | Feet (flight level × 100)                                                                                                                    |
| `inputs.month`                  | Year and month, `2026-12`. Never a day                                                                                                       |
| `inputs.departureTimeOfDayUtc`  | `08:00`, or `null`                                                                                                                           |
| `inputs.departureElevationFt`   | Feet MSL, or `null`. Needed with `performance.climb`                                                                                         |
| `inputs.destinationElevationFt` | Feet MSL, or `null`. Needed with `performance.descent`                                                                                       |
| `inputs.route`                  | `source`, and `points`: each `identifier`, `latitude`, `longitude` and, after the first, `via` (an airway or `DCT`)                          |
| `inputs.performance`            | `null`, or `source`, `cruise` (`tasKt`, `fuelFlowPph`) and optional `climb` and `descent` (`tasKt`, `rateFpm`, `fuelFlowPph`)                |
| `inputs.winds`                  | `null` (still air), or `source` and `levels`: each `altitudeFt`, `directionDeg`, `speedKt`, optional `temperatureC`, `latitude`, `longitude` |
| `inputs.reserves`               | `null`, or `source`, `contingencyPercent` and `finalReserveMin`                                                                              |
| `expected`                      | One entry for each figure in the table above                                                                                                 |

An expected figure is one of:

```json
{ "value": 162, "tolerance": 0.5, "source": "OFP, page 1, ground distance", "note": "optional" }
```

```json
{ "value": null, "note": "The plan gives no contingency fuel." }
```

- `tolerance` is the largest accepted difference, in the figure's own unit. Take it from how exactly the source states the figure (a distance printed in whole nautical miles: `0.5`) or from how far a plan may reasonably differ, and say which in `note`.
- `source` names the document and the place in it. A figure with no source is not an expected figure.
- With `null`, `note` says why there is nothing to compare. Every figure is listed, so a missing one is an error and not an oversight.

Fuel flows and fuel are in pounds, as in `generate_nav_log`. The runner takes the first day of `inputs.month` as the date; only the magnetic model and the times over each point depend on it, and no compared figure does.

## Adding a flight

1. Take a flight you planned yourself, or one whose plan you may share. Remove everything under "What stays out" first.
2. Copy `da40-lgav-lgts.json` to `<id>.json` and fill in `inputs`:
   - `route.points`: the route of your plan. For the coordinates, give the route's points to `find_enroute_route` as `waypoints` and copy the `identifier`, `latitude` and `longitude` of each of its `waypoints`, and each leg's `via`. Say in `route.source` where the route comes from.
   - `performance`: the figures of your plan, from the aircraft's manual, with the page in `source`.
   - `winds`: the winds your plan used. Leave `null` only when the plan is a still-air plan.
   - What you do not have stays `null`, with a line in `notes`. Do not fill a gap with a typical value.
3. Fill in `expected` from your plan: a value, a tolerance and a source for each figure you have, `null` and a note for the rest.
4. Run `npx vitest run tests/reference-flights`. A figure that fails is a finding: open an issue with the message, and do not widen the tolerance to make it pass.
5. Add a line to `CHANGELOG.md` and open a pull request.

Not a developer? Post the flight on [issue #80](https://github.com/orad86/ai-aero-tools/issues/80) and a maintainer turns it into a file.

## What stays out

A flight with a registration, names or exact dates stays out of the repository. Before a flight goes into a file, remove:

- the aircraft's **registration**, serial number and callsign: the file holds the type only;
- **names**: pilots, crew, passengers, the operator and its flight numbers;
- **exact dates**: the file holds the month and the time of day, never the day;
- anything that belongs to an operator, and output copied from a paid product.

The format helps: it has no key for any of these, an unknown key is an error, `inputs.month` refuses a day, and the tests fail on any text in a file that looks like a full date (`2026-12-14`). It cannot recognise a name or a registration written inside a note or a source, so read the file once more before you commit it.

## The two seeded flights

`da40-lgav-lgts.json` and `b738-faor-hkjk.json` are the two test flights of the [roadmap](../ROADMAP.md). The roadmap prints few figures, so they compare little:

| Flight                    | Compared                                                | Not measured                                                                       | No expected figure                        |
| ------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------- |
| DA40, LGAV to LGTS, FL090 | route distance, 162 NM                                  | flight time, 1 h 21 min: the roadmap records neither the cruise speed nor the wind | direct distance, trip fuel, both reserves |
| 737-800, FAOR to HKJK     | route distance, 3,255 NM, and direct distance, 1,572 NM | —                                                                                  | flight time, trip fuel, both reserves     |

The roadmap does not list either route. Each file holds the points `find_enroute_route` returned for the two airports at the flight's level, and says so in `route.source`; their length matches the roadmap's figure.
