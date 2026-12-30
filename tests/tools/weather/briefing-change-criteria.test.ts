// ICAO Annex 3 (20th edition), Appendix 5, 1.3: when a TAF has changed enough to amend it.
import { describe, expect, it } from "vitest";

import {
  isCeilingChange,
  isVisibilityChange,
  isWeatherChange,
  isWindChange,
} from "../../../src/tools/weather/get-briefing-changes/change-criteria";

const wind = (
  directionDeg: number | null,
  speedKt: number | null,
  gustKt: number | null = null,
) => ({
  directionDeg,
  isVariable: directionDeg === null,
  speedKt,
  gustKt,
});
const sm = (visibilitySm: number | null, isOrMore = false) => ({ visibilitySm, isOrMore });

describe("wind", () => {
  it.each([
    ["direction by 60° across north, 10 kt", wind(330, 10), wind(30, 5), true],
    ["direction by 50°", wind(330, 20), wind(20, 20), false],
    ["direction by 90° in light wind", wind(90, 5), wind(180, 9), false],
    ["speed by 10 kt", wind(270, 8), wind(270, 18), true],
    ["speed by 9 kt", wind(270, 8), wind(270, 17), false],
    ["gusts 10 kt over a mean of 15 kt", wind(270, 15), wind(270, 15, 25), true],
    ["gusts over a mean below 15 kt", wind(270, 14), wind(270, 14, 30), false],
    ["variable direction", wind(null, 12), wind(270, 12), false],
    ["speed not given", wind(270, null), wind(270, 30), false],
  ])("%s", (_name, before, after, isChange) => {
    expect(isWindChange(before, after)).toBe(isChange);
    expect(isWindChange(after, before)).toBe(isChange);
  });
});

describe("visibility", () => {
  it.each([
    ["10 km to 3 SM (below 5000 m)", sm(6, true), sm(3), true],
    ["7000 m to 10 km", sm(4.35), sm(6, true), false],
    // 0.5 SM is how the source gives 800 m, which counts as having reached 800 m.
    ["600 m to 800 m", sm(0.37), sm(0.5), true],
    ["800 m to 1/2 SM", sm(0.5), sm(0.497), false],
    ["not given", sm(null), sm(0.1), false],
  ])("%s", (_name, before, after, isChange) => {
    expect(isVisibilityChange(before, after)).toBe(isChange);
  });
});

describe("ceiling", () => {
  it.each([
    [2500, 1500, false],
    [2500, 1400, true],
    [null, 1200, true],
    [null, 3000, false],
    [400, 500, true],
    [200, 100, true],
  ])("%s to %s ft", (before, after, isChange) => {
    expect(isCeilingChange(before, after)).toBe(isChange);
  });
});

describe("weather", () => {
  it.each([
    [["-RA"], [], false],
    [["RA"], ["-RA"], true],
    [["RA"], ["+RA"], true],
    [["SHRA", "BR"], ["RA"], false],
    [[], ["-TSRA"], true],
    [["VCTS"], ["TS"], true],
    [[], ["-FZDZ"], true],
    [["FG"], ["FZFG"], true],
    [[], ["VCSH"], false],
    [["-SN"], ["-SN", "BLSN"], true],
    [["TSRA"], ["RA", "TS"], false],
  ])("%j to %j", (before, after, isChange) => {
    expect(isWeatherChange(before, after)).toBe(isChange);
  });
});
