import { describe, expect, it } from "vitest";

import type { DecodedTaf, TafPeriod } from "../../src/utils/weather/aviation-weather";
import { changeTimes, prevailingAt, temporaryAt } from "../../src/utils/weather/taf-window";

const at = (hour: number) => new Date(Date.UTC(2026, 11, 29, hour)).toISOString();
const ms = (hour: number) => Date.parse(at(hour));

const period = (from: number, to: number, overrides: Partial<TafPeriod> = {}): TafPeriod => ({
  fromUtc: at(from),
  toUtc: at(to),
  changeIndicator: null,
  changeCompleteUtc: null,
  probabilityPct: null,
  directionDeg: 270,
  isVariable: false,
  speedKt: 10,
  gustKt: null,
  visibilitySm: 6,
  isOrMore: true,
  windShearHeightFt: null,
  verticalVisibilityFt: null,
  weather: null,
  clouds: [],
  ceilingFt: null,
  ...overrides,
});
const taf = (periods: TafPeriod[]): DecodedTaf => ({
  raw: "TAF",
  issuedAtUtc: at(5),
  validFromUtc: at(6),
  validToUtc: at(24),
  periods,
});

const tempo = { changeIndicator: "TEMPO", directionDeg: null, speedKt: null };
const noVisibility = { visibilitySm: null, isOrMore: false };

describe("prevailingAt", () => {
  const changing = taf([
    period(6, 12, { ceilingFt: 3000 }),
    period(12, 24, {
      changeIndicator: "BECMG",
      changeCompleteUtc: at(14),
      ceilingFt: 400,
      weather: "BR",
    }),
  ]);

  it("gives one state outside a change and none outside the validity", () => {
    expect(prevailingAt(changing, ms(7)).map(({ ceilingFt }) => ceilingFt)).toEqual([3000]);
    expect(prevailingAt(changing, ms(14)).map(({ ceilingFt }) => ceilingFt)).toEqual([400]);
    expect(prevailingAt(changing, ms(24))).toEqual([]);
  });

  it("gives the states before and after while a BECMG is under way", () => {
    expect(prevailingAt(changing, ms(13)).map(({ ceilingFt }) => ceilingFt)).toEqual([3000, 400]);
  });
});

it("prevailingAt reaches a BECMG that starts with the TAF", () => {
  const change = { changeIndicator: "BECMG", changeCompleteUtc: at(9), directionDeg: 10 };
  const report = taf([period(6, 9), period(6, 24, change)]);
  const directionsAt = (hour: number) =>
    prevailingAt(report, ms(hour)).map(({ wind }) => wind.directionDeg);
  expect(directionsAt(7)).toEqual([270, 10]);
  expect(directionsAt(12)).toEqual([10]);
});

describe("temporaryAt", () => {
  it("gives only the elements the groups mention", () => {
    const report = taf([
      period(6, 24),
      period(8, 10, { ...tempo, ...noVisibility, weather: "TSRA" }),
    ]);
    expect(temporaryAt(report, ms(9))).toEqual({ weather: ["TSRA"] });
    expect(temporaryAt(report, ms(10))).toBeNull();
  });

  it("takes the worst of overlapping groups, element by element", () => {
    const report = taf([
      period(6, 24),
      period(8, 12, {
        ...tempo,
        visibilitySm: 2,
        isOrMore: false,
        clouds: [{ cover: "BKN", baseFt: 1500, cloudType: null }],
        ceilingFt: 1500,
      }),
      period(9, 11, {
        changeIndicator: "PROB",
        probabilityPct: 30,
        gustKt: 35,
        speedKt: 20,
        visibilitySm: 0.5,
        isOrMore: false,
        verticalVisibilityFt: 200,
        ceilingFt: 200,
        weather: "FZFG",
      }),
    ]);
    expect(temporaryAt(report, ms(10))).toMatchObject({
      wind: { speedKt: 20, gustKt: 35 },
      visibility: { visibilitySm: 0.5 },
      ceilingFt: 200,
      weather: ["FZFG"],
    });
  });

  it("reads NSW as the end of the weather, not as no mention", () => {
    const report = taf([
      period(6, 24, { weather: "RA" }),
      period(8, 10, { ...tempo, ...noVisibility, weather: "NSW" }),
    ]);
    expect(temporaryAt(report, ms(9))).toEqual({ weather: [] });
  });
});

it("changeTimes lists every boundary within the window, its ends included", () => {
  const report = taf([period(6, 12), period(12, 24, { changeCompleteUtc: at(14) })]);
  expect(changeTimes([report], ms(8), ms(20))).toEqual([ms(8), ms(12), ms(14), ms(20)]);
});
