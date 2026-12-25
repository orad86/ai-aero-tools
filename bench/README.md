# Benchmark

Does a model answer aviation questions better with these tools? The same 62 questions go to the same model, in the same words, four times:

| Arm    | What the model gets                                                                                                             |
| ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `none` | Nothing but the question                                                                                                        |
| `code` | The provider's own code sandbox (Anthropic code execution or OpenAI code interpreter)                                           |
| `web`  | The provider's web search and page reading, plus the code sandbox. GitHub is blocked, because this repository holds the answers |
| `aero` | Every ai-aero-tools tool, less those whose required key is not set                                                              |

**No results are published yet.** They will be added here with the model, date and failures.

## Questions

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
- Questions that the tools fail stay in. Two need US fixes that `get_waypoint` does not have ([#57](https://github.com/orad86/ai-aero-tools/issues/57)), and no tool has navaid frequencies.
- 62 questions give wide intervals. Repeats (`--reps`) show how steady the model is; they do not add questions.
- The `code` arm on its own gets no search or fetch tool, so it cannot be expected to answer the live questions.

## Check the answer key (free)

```bash
npm run bench:check               # also reads the live sources
npm run bench:check -- --offline  # what CI runs
```

It calls the tool that fits each question and compares the result with the expected answer. `known_issue` marks a tool error that is already filed.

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
