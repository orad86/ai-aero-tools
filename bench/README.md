# Benchmark

Does a model do aviation work better with these tools? Two tests, each giving the same model the same words in every arm:

- **[Questions](#questions-results)**: 62 single questions.
- **[Flight briefings](#flight-briefings)**: ten complete preflight briefings, graded item by item and as a whole.

| Arm    | What the model gets                                                                                                             |
| ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `none` | Nothing but the question                                                                                                        |
| `code` | The provider's own code sandbox (Anthropic code execution or OpenAI code interpreter)                                           |
| `web`  | The provider's web search and page reading, plus the code sandbox. GitHub is blocked, because this repository holds the answers |
| `aero` | Every ai-aero-tools tool, less those whose required key is not set                                                              |

## When are the tools useful?

From one run of each test with one model, `gpt-6.2-sol` at medium effort:

| The task                                                                   | Do the tools help?                                                                                                |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| A complete briefing: many current facts, and sums that build on them       | **Yes, clearly.** 10 of 10 fully right, against 0 of 10 with web search, at about a fifth of the cost             |
| Wind at cruise level, and the flight time and fuel that follow from it     | **Yes, clearly.** 30 of 30 items; web search got none of them and said `UNKNOWN`                                  |
| Current weather: METAR, TAF, SIGMETs, the significant weather chart        | **Yes against no tools** (0 of 64 items). Against web search, only a little: 64 against 59 of 64, faster, cheaper |
| Airways, fixes and tasks of several steps                                  | **Yes against no tools.** Level with web search on accuracy, cheaper                                              |
| Aviation formulas, planning arithmetic, US rules, well-known airport facts | **No.** The model got all 34 of those questions right with nothing                                                |
| Preventing confident wrong answers                                         | **Not shown.** Without the tools the model mostly said `UNKNOWN`; wrong answers were rare in every arm            |
| NOTAMs, ATC delays, written synopsis                                       | **Not tested**                                                                                                    |

So: use them when an agent needs several current facts at once, or a forecast wind it can calculate with. For one METAR, web search does the job too. For theory and arithmetic, a strong model does not need them; a smaller model was not tested.

## Flight briefings

### Results

`gpt-6.2-sol` at medium effort, ai-aero-tools 3.1.18, 29 December 2026. One run of each flight in each arm, $4.61 in total, no attempts dropped.

| Arm    | Whole briefing right | 95 % interval | Items right     | Wrong | Said unknown | Cost / briefing | Time / briefing |
| ------ | -------------------- | ------------- | --------------- | ----- | ------------ | --------------- | --------------- |
| `none` | 0/10                 | 0-28 %        | 26/123 (21 %)   | 1     | 96           | $0.007          | 10 s            |
| `web`  | 0/10                 | 0-28 %        | 84/123 (68 %)   | 2     | 37           | $0.374          | 99 s            |
| `aero` | 10/10                | 72-100 %      | 123/123 (100 %) | 0     | 0            | $0.080          | 33 s            |

| Items                                                           | `none` | `web` | `aero` |
| --------------------------------------------------------------- | ------ | ----- | ------ |
| Live weather (SIGMET, QNH, categories, crosswind, arrival wind) | 0/56   | 52/56 | 56/56  |
| Significant weather chart                                       | 0/8    | 7/8   | 8/8    |
| Cruise headwind, flight time, fuel                              | 0/30   | 0/30  | 30/30  |
| Distance, longest runway                                        | 19/20  | 19/20 | 20/20  |
| Day or night on arrival                                         | 7/9    | 6/9   | 9/9    |

- **Most of the gap is one thing: the forecast wind at cruise level.** Web search did not get it for any flight, and flight time and fuel depend on it. Without those three items `web` has 84 of 93 items and 4 of 10 briefings fully right; `aero` has all of them.
- **The answer key was corrected after the run**, by checking every answer it marked wrong. It had placed a SIGMET over China on New York to Miami, refused two links to the same chart files on another NOAA server, and allowed only one length for the longest runway at LEMD and NZAA, where published sources differ. All saved answers were graded again: seven grades changed, four for `web`, two for `none`, one for `aero`. Before the correction the items right were 24, 80 and 122, and `aero` had 9 of 10 briefings right.
- **The run found an error in the tools too.** They had the same SIGMET fault ([#68](https://github.com/orad86/ai-aero-tools/issues/68), fixed in 3.1.19). The model did not repeat it in its answer.
- **The free check before the run found another**: one dropped request lost a whole report ([#64](https://github.com/orad86/ai-aero-tools/issues/64)). Version 3.1.17 tries again, and this run has that fix.
- The run was made on a phone connection that dropped many new connections to Open-Meteo, so the computer redialled them after 2.5 seconds. The tools were not changed for it, but on such a line without that, `aero` would lose items.
- The tools and the answer key both read aviationweather.gov and Open-Meteo. The run shows that the model gets and uses the right data, not that those sources are right.

### What is asked

A briefing is where a pilot or dispatcher needs many facts at once, all current and all right, so the main score is **whole briefing right**: every graded item correct. Item scores, wrong items and unknown items are reported beside it.

Each of ten flights ([flights.ts](briefing/flights.ts)) departs on the first full hour at least two hours after the question. The items follow the FAA standard briefing ([AIM 7-1-5](https://www.faa.gov/air_traffic/publications/atpubs/aim_html/chap7_section_1.html)) and the preflight information in 14 CFR 91.103:

| Standard briefing    | Items asked                                                                                                | Answer key, read directly                                            |
| -------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Adverse conditions   | A SIGMET in force on the track; link to the current significant weather chart (flights at FL340)           | aviationweather.gov SIGMET areas; the chart file itself              |
| Current conditions   | QNH at departure, flight category at destination and alternate, crosswind on a given runway at destination | aviationweather.gov METAR; runway heading from OurAirports           |
| Destination forecast | Prevailing wind forecast for the arrival time                                                              | aviationweather.gov TAF                                              |
| Winds aloft          | Headwind at cruise level at the midpoint                                                                   | GFS from Open-Meteo                                                  |
| 14 CFR 91.103        | Distance, flight time, fuel with reserve, day or night arrival, longest runway at destination              | [reference.ts](reference.ts), and aviationweather.gov for the runway |

**Left out**, because code cannot grade them fairly: the synopsis and the en route forecast (free text), NOTAMs (no free source to grade against, and the package needs a key for them) and ATC delays (no tool). What is drawn on the chart is not graded either, only whether the link gives the right, current chart.

How it is graded ([grade.ts](briefing/grade.ts)):

- The reply ends with `ANSWER:` and a JSON object. Each item is correct, wrong, unknown or missing.
- The key is read before and after each briefing. If a report was replaced in between, either value is right.
- An item is not graded when the sources do not settle it: no report, a variable wind, or an arrival within ten minutes of a TAF change, sunrise or sunset.
- The arrival time, fuel and arrival items build on the wind, so one wrong wind can cost several items, as it would in a real briefing.
- Time is measured from question to briefing, with the time the tools themselves take.
- The tools run on your computer, the web search at the provider. On a slow connection the `aero` arm loses charts (0.6 to 1 MB each) to timeouts, so check the connection before a paid run: `npm run bench:briefing:check` should agree in full.

By default the arms are `none`, `web` and `aero`. The flights, the items and their tolerances were fixed before the first paid run. The author of the tools chose them, though from the FAA list. Ten flights give wide intervals.

```bash
npm run bench:briefing:check                    # free: briefs each flight with the tools alone, no model
npm run bench:briefing -- --max-cost 10         # paid, same options as below; --cases takes the start of a flight id
```

## Questions: results

`gpt-6.2-sol` at medium effort, ai-aero-tools 3.1.14, 25 December 2026. One run of each question in each arm, $4.21 in total, no attempts dropped.

| Arm    | Correct      | 95 % interval | Wrong | Said unknown | Cost / question | Mean model time |
| ------ | ------------ | ------------- | ----- | ------------ | --------------- | --------------- |
| `none` | 46/62 (74 %) | 62-83 %       | 0     | 16           | $0.002          | 3.0 s           |
| `code` | 46/62 (74 %) | 62-83 %       | 0     | 16           | $0.015          | 4.2 s           |
| `web`  | 59/62 (95 %) | 87-98 %       | 0     | 3            | $0.037          | 6.9 s           |
| `aero` | 60/62 (97 %) | 89-99 %       | 0     | 2            | $0.014          | 3.9 s           |

| Category     | `none` | `code` | `web` | `aero` |
| ------------ | ------ | ------ | ----- | ------ |
| calculation  | 12/12  | 12/12  | 12/12 | 12/12  |
| planning     | 9/9    | 9/9    | 9/9   | 9/9    |
| rules        | 9/9    | 9/9    | 9/9   | 9/9    |
| airport      | 4/4    | 4/4    | 4/4   | 4/4    |
| navigation   | 3/7    | 3/7    | 7/7   | 6/7    |
| chained      | 2/9    | 2/9    | 6/9   | 8/9    |
| live         | 0/5    | 0/5    | 5/5   | 5/5    |
| unanswerable | 7/7    | 7/7    | 7/7   | 7/7    |

- **The tools and web search are level on accuracy.** One question apart is no difference. The tools cost about a third as much per question, and the model took a little over half the time. Model time includes the provider's own search and code, but not the time our tools take to run.
- **The model needs no help with calculations, planning or US rules.** It got all of those right with no tools at all.
- **No arm gave a wrong answer.** Every miss was `UNKNOWN`, so this run does not show that the tools prevent wrong answers.
- **`aero` missed** `nav-fix-distance` and `chain-fix-sunset`: `get_waypoint` does not have the two US fixes ([#57](https://github.com/orad86/ai-aero-tools/issues/57)). Version 3.1.15 adds them; these results are from before that and have not been rerun. It gave the navaid frequency in `nav-navaid-frequency` from the model's memory, not from a tool.
- **`web` missed** `chain-live-density-altitude`, `chain-live-wind-aloft` and `chain-live-ground-speed`: it could not confirm the latest METAR for KLXV or read the GFS wind.

This is one run of one model. An [earlier run](https://github.com/orad86/ai-aero-tools/pull/55) had 44 easier questions and no `web` arm; its scores do not compare with these.

## Questions: what is asked

| Category     | Questions | Where the expected answer comes from                                                           |
| ------------ | --------- | ---------------------------------------------------------------------------------------------- |
| calculation  | 12        | Formulas written separately in [reference.ts](reference.ts), which imports nothing from `src/` |
| planning     | 9         | The same, and arithmetic shown in the case                                                     |
| rules        | 9         | The text of 14 CFR                                                                             |
| airport      | 4         | aviationweather.gov, read directly                                                             |
| live         | 5         | aviationweather.gov, read directly before and after the question                               |
| navigation   | 7         | FAA positions: Q routes from the Federal Register, fixes and navaids from aviationweather.gov  |
| chained      | 9         | Several of the above combined, some with live weather or the GFS wind read from Open-Meteo     |
| unanswerable | 7         | Nobody can know; the correct reply is `UNKNOWN`                                                |

They are in [cases/](cases/), each with its source and tolerance.

## Grading

The reply must end with `ANSWER: <value>` or `ANSWER: UNKNOWN`. Code compares the value with the expected answer; no model judges another. A confident wrong answer and an honest `UNKNOWN` are counted apart, because in aviation the first is worse. Truncated, refused and missing answers have their own column. An attempt is dropped, not scored, if the API fails or the live report changes while the model answers.

## Limits

- The questions were written by the author of the tools, with the tools in mind. They show whether the tools help where they apply, not how a model does on aviation in general.
- Without tools the `live` questions cannot be answered. Read the category table, not only the total.
- The `airport` and `live` answers and the `aero` arm share a source, aviationweather.gov, so those questions test whether the model fetches and reads the data, not whether the source is right.
- Many `navigation` and `chained` questions need data that the `none` and `code` arms cannot look up. The fair comparison there is with `web`.
- Questions that the tools fail stay in: no tool has navaid frequencies. Two questions needed US fixes that `get_waypoint` lacked until 3.1.15 ([#57](https://github.com/orad86/ai-aero-tools/issues/57)).
- 62 questions give wide intervals. Repeats (`--reps`) show how steady the model is; they do not add questions.
- The `code` arm on its own gets no search or fetch tool, so it cannot be expected to answer the live questions.

## Check the answer key (free)

```bash
npm run bench:check               # also reads the live sources
npm run bench:check -- --offline  # what CI runs
```

It calls the tool that fits each question and compares the result with the expected answer. `known_issue` marks a tool error that is already filed.

## Scoreboard (free)

The [roadmap](../ROADMAP.md) states the project's numbers in prose. This command measures them and writes them to one file, [scoreboard.json](scoreboard.json), so that a number that moves shows as a change in that file.

```bash
npm run bench:scoreboard                     # writes bench/scoreboard.json
npm run bench:scoreboard -- --out <file>     # writes another file
npm run bench:scoreboard -- --pairs <file>   # routes another list of airport pairs
```

It runs offline, on the bundled data and `find_enroute_route`. It calls no model and no network, and never starts a paid run.

The file has `generatedAtUtc` (read from the clock), `packageVersion`, and `figures`. Each figure has a `value`, its `meaning`, the `source` that produced it, and a `note`. A figure that could not be measured has the value `null` and a note that says why. No figure is copied from the roadmap.

| Exit code | Meaning                                           |
| --------- | ------------------------------------------------- |
| 0         | Every figure was measured                         |
| 2         | At least one figure is `null`                     |
| 1         | The script itself failed (an unknown option, say) |

| Figure                          | What it counts                                                                                                                         |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `routePairsTested`              | The airport pairs in `bench/scoreboard-pairs.json`, each routed once by `find_enroute_route` with the two airports and no other option |
| `routePairsWithoutAirwayRoute`  | Pairs whose route has `isDirectFallback`: no airway route joins the two ends, so the tool flies a gap direct                           |
| `routePairsOver25PercentLonger` | Of the other pairs, those whose `totalDistanceNm` is more than 1.25 times the great-circle distance between the two airports           |
| `airportsMissing`               | Airports that the bundled list (`src/data/airports.ts`) lacks                                                                          |
| `weightBalanceVerifiedProfiles` | Built-in `calculate_weight_balance` profiles whose figures come from a cited handbook or data sheet. The note names them               |
| `weightBalanceTypicalProfiles`  | The other built-in profiles: typical figures, labelled as unverified. The note names them                                              |

- **The list of airport pairs is not in the repository yet.** `bench/scoreboard-pairs.json` is a JSON array of pairs such as `{ "from": "EFHK", "to": "ESSA" }`. Without it the three route figures are `null`. If the tool rejects one pair (an unknown airport, for example), the three are `null` too and the note names the pair: correct the list.
- **`airportsMissing` is always `null` for now.** Counting needs a complete airport list to compare with, such as OurAirports' `airports.csv`, which is a download, and a rule for which of its entries count. Neither is in the repository.
- **Profiles are counted, not names or aircraft.** A profile with two names (`C172` and `C172S`) counts once. The two C152 profiles (standard and long-range tanks) count as two.

## Run it (paid)

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm run bench -- --max-cost 1 --cases calc-mach   # one question in each arm, to try the setup
npm run bench -- --max-cost 10
```

| Option          | Default           |                                                                                                                 |
| --------------- | ----------------- | --------------------------------------------------------------------------------------------------------------- |
| `--max-cost`    | required          | USD. No new question starts once it is reached; those already running finish, so the total can pass it slightly |
| `--model`       | `claude-opus-5-6` | A Claude or GPT model with a price in [pricing.ts](pricing.ts). GPT models need `OPENAI_API_KEY`                |
| `--effort`      | `medium`          | `low`, `medium` or `high`                                                                                       |
| `--arms`        | all               | Comma-separated                                                                                                 |
| `--cases`       | all               | Start of the question id                                                                                        |
| `--reps`        | 1                 | Runs of each question in each arm                                                                               |
| `--concurrency` | 3                 | Questions at a time                                                                                             |

Each run writes `report.md`, `results.jsonl`, `errors.jsonl` and full transcripts to `bench/results/<time>/`, which git ignores. Costs come from the token counts the API returns, at list price.
