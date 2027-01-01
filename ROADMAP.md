# Roadmap

**Goal: ask any AI assistant to plan a flight, anywhere in the world, and get a complete briefing you can check.**

"Plan LGAV to LGTS tomorrow at 0800Z in a DA40" should give you a route, the weather and NOTAMs, a nav log with forecast winds, fuel, weight and balance, a flight plan form and one printable briefing. Every figure should come from a real source, and the briefing should say which.

That is what ai-aero-tools is for: an open-source alternative to ForeFlight's AI connector, for any assistant, any developer and any country. It is free, MIT-licensed, and can be built into your own product.

It is not a replacement for the ForeFlight app: no moving map, licensed charts or logbook. It is for planning and study, not operational navigation. The pilot in command decides.

_This project is not affiliated with or endorsed by ForeFlight. ForeFlight is a trademark of its owner._

## A flight, step by step

The parts already connect: `generate_flight_briefing` builds the whole briefing from the aircraft type, date, time and route. A briefing is only as good as its weakest figure, so this table is our to-do list.

| Step                        | Today                                                                                                                                                    | What is missing                                                              |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **1. Route**                | Airway routes on every continent, North Atlantic tracks, countries to avoid                                                                              | Current data. The main airway snapshot is from May 2026 and can't be updated |
| **2. Airports and runways** | Position, runways and frequencies                                                                                                                        | Runway lengths for the 1,508 airports added in January 2027                  |
| **3. Weather**              | METAR, TAF, forecast winds, SIGMETs, icing, significant weather charts; how far day-ahead wind forecasts have been off at an airport                     | How reliable ceiling and visibility forecasts have been                      |
| **4. NOTAMs**               | Worldwide, with a key; sorted by importance and filtered to one flight                                                                                   | The same filter in the briefing document                                     |
| **5. Aircraft performance** | Unless you give your own figures: a typical cruise fuel flow for many types, and the same 1,500 ft/min climb for all of them                             | Climb, cruise and descent figures from the manual                            |
| **6. Takeoff and landing**  | Runway in use, wind components, density altitude                                                                                                         | Takeoff and landing distance                                                 |
| **7. Weight and balance**   | Full calculation with an envelope chart                                                                                                                  | Verified figures: 4 aircraft are checked, 24 are typical                     |
| **8. Fuel and alternates**  | Trip, contingency, alternate and reserve fuel; US and ICAO/EASA fuel policies; diversions, point of no return                                            | Better input from step 5                                                     |
| **9. Briefing**             | One printable document, which lists what is missing or unverified; what changed since you last read it, and whether what the plan depends on still holds | —                                                                            |

### Two test flights

In December 2026 we gave the briefing tool an aircraft type, a cruise level and speed, and the route our own route tool found. Nothing else.

|               | DA40, Athens to Thessaloniki, FL090                     | 737-800, Johannesburg to Nairobi, FL350                                                               |
| ------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Worked**    | Route (162 NM), nav log with forecast winds, 1 h 21 min | Route, nav log with forecast winds, fuel with contingency and final reserve                           |
| **Asked for** | Loading, and the cruise fuel flow it doesn't have       | Loading                                                                                               |
| **Weak**      | A 1,500 ft/min climb, far more than a DA40 manages      | A route of 3,255 NM where the direct distance is 1,572, so trip fuel is about twice what it should be |

The briefing says which figures are defaults. The next step is to need fewer of them.

## What we build next

### 1. Reference flights: proof that a whole plan works

A set of real flights around the world, from a DA40 cross-country to an airliner sector, planned from start to finish and compared with a plan made by a pilot or dispatcher. Each one becomes a test, so a change that breaks a flight is caught. **Every pilot can contribute one.**

### 2. Real aircraft figures

Fuel, time, runway and loading all depend on the aircraft. Today most figures are typical values, and the briefing says so.

- **Takeoff and landing distance:** a new tool built on [AircraftData](https://github.com/SF50-TOLD/AircraftData) (MIT), which has manual figures for 60 types, from the Cessna 150 to business jets.
- **Climb, cruise and descent:** time and fuel by altitude, temperature and power, used by the nav log and the briefing.
- **Weight and balance:** one aircraft at a time, verified from its manual.
- **Airliners:** study [OpenAP](https://github.com/junzis/openap), an open performance model, and whether its LGPL licence suits us.

### 3. Routes and airports worldwide

In December 2026 we tested 435 airport pairs in 11 regions. 12 had no airway route, and 102 came out more than 25% longer than the direct distance. Helsinki to Stockholm gave 1,601 NM instead of 215. The tool warns about such routes; the fix is better data.

Working today: the bundled airports are rebuilt from [OurAirports](https://ourairports.com/data/) (public domain) by a script (`scripts/build-airports.ts`): 10,898 airports, 1,508 more than before.

Next:

- **Current routes, country by country,** from each state's official publication (AIP), as we did for the UK and Ireland. [aiploader](https://github.com/open-aviation/aiploader) (MIT) already reads the publications of more than 30 countries. Each country's terms must be checked.
- **Navaid frequencies and types,** for the nav log.

### 4. Briefings you can act on

Working today:

- NOTAMs filtered to your route, time and level, and shorter lists for busy airports (`get_notams`)
- What changed since the last briefing (`get_briefing_changes`)
- Whether the assumptions behind the plan still hold (`check_plan_assumptions`)
- An [agent skill](skills/aero-tools/SKILL.md) that uses them to watch a flight, cross-check an operational flight plan and challenge a plan

Next: the same NOTAM filter in `generate_flight_briefing`.

### Later

One-click install for Claude Desktop; departures, arrivals and approaches; airspace; US temporary flight restrictions.

## How to help

**Pilots, dispatchers and instructors, no code needed:** [plan a flight you know well, compare the briefing with your own plan](https://github.com/orad86/ai-aero-tools/issues/80), and tell us what differs. Or check one aircraft's [weight and balance](https://github.com/orad86/ai-aero-tools/issues/83) or [fuel flow](https://github.com/orad86/ai-aero-tools/issues/84) against its manual.

**Developers:** pick a [good first issue](https://github.com/orad86/ai-aero-tools/labels/good%20first%20issue), or comment on a piece above to take it on. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup; the tests need no keys.

## What we won't do

- Guess. If the data is missing, the briefing says so.
- Bundle data whose terms don't allow it.
- Present this as certified or approved for operational use.
