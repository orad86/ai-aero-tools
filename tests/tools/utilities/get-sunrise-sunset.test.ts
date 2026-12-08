// get_sunrise_sunset: the NOAA algorithm against sunrise-sunset.org (fetched 2026-12-07), polar
// day and night, and days that cross the date line.

import { describe, expect, it } from "vitest";

import { getSunriseSunsetTool } from "../../../src/tools/utilities";
import { getSunriseSunset } from "../../../src/tools/utilities/get-sunrise-sunset/logic";

const TOLERANCE_S = 60;

const secondsApart = (first: string | null, second: string) =>
  Math.abs(Date.parse(first ?? "") - Date.parse(second)) / 1000;

/** latitude, longitude, date, then sunrise, sunset, civil twilight start and end, solar noon (API). */
const REFERENCE: [number, number, string, string, string, string, string, string][] = [
  [
    32.0114,
    34.8867,
    "2026-12-07",
    "2026-12-07T04:27:45Z",
    "2026-12-07T14:35:57Z",
    "2026-12-07T04:01:02Z",
    "2026-12-07T15:02:40Z",
    "2026-12-07T09:31:51Z",
  ],
  [
    51.4706,
    -0.4619,
    "2026-06-21",
    "2026-06-21T03:44:37Z",
    "2026-06-21T20:22:44Z",
    "2026-06-21T02:57:02Z",
    "2026-06-21T21:10:18Z",
    "2026-06-21T12:03:40Z",
  ],
  [
    -37.0082,
    174.785,
    "2026-12-07",
    "2026-12-06T16:54:07Z",
    "2026-12-07T07:30:03Z",
    "2026-12-06T16:23:46Z",
    "2026-12-07T08:00:24Z",
    "2026-12-07T00:12:05Z",
  ],
  [
    21.3187,
    -157.9225,
    "2026-12-07",
    "2026-12-07T16:56:51Z",
    "2026-12-08T03:49:47Z",
    "2026-12-07T16:32:50Z",
    "2026-12-08T04:13:48Z",
    "2026-12-07T22:23:19Z",
  ],
  [
    64.13,
    -21.94,
    "2026-12-21",
    "2026-12-21T11:21:37Z",
    "2026-12-21T15:30:05Z",
    "2026-12-21T10:02:52Z",
    "2026-12-21T16:48:49Z",
    "2026-12-21T13:25:51Z",
  ],
];

describe("get_sunrise_sunset", () => {
  it.each(REFERENCE)(
    "%f, %f on %s agrees with sunrise-sunset.org within a minute",
    (latitude, longitude, date, sunrise, sunset, twilightStart, twilightEnd, noon) => {
      const result = getSunriseSunset({ latitude, longitude, date });
      expect(secondsApart(result.sunriseUtc, sunrise)).toBeLessThan(TOLERANCE_S);
      expect(secondsApart(result.sunsetUtc, sunset)).toBeLessThan(TOLERANCE_S);
      expect(secondsApart(result.civilTwilightStartUtc, twilightStart)).toBeLessThan(TOLERANCE_S);
      expect(secondsApart(result.civilTwilightEndUtc, twilightEnd)).toBeLessThan(TOLERANCE_S);
      expect(secondsApart(result.solarNoonUtc, noon)).toBeLessThan(TOLERANCE_S);
    },
  );

  it("gives null times and a note in polar night, with civil twilight around noon", () => {
    const result = getSunriseSunset({ latitude: 69.6833, longitude: 18.9189, date: "2026-12-21" });
    expect(result.sunriseUtc).toBeNull();
    expect(result.sunsetUtc).toBeNull();
    expect(result.dayLengthMin).toBe(0);
    expect(secondsApart(result.civilTwilightStartUtc, "2026-12-21T08:32:02Z")).toBeLessThan(
      TOLERANCE_S,
    );
    expect(result.notes[0]).toContain("polar night");
  });

  it("gives null times under the midnight sun, civil twilight included", () => {
    const result = getSunriseSunset({ latitude: 69.6833, longitude: 18.9189, date: "2026-06-21" });
    expect(result.sunriseUtc).toBeNull();
    expect(result.civilTwilightStartUtc).toBeNull();
    expect(result.dayLengthMin).toBe(1440);
    expect(result.notes[0]).toContain("midnight sun");
  });

  it("says when civil twilight lasts all night, and warns beyond 72°", () => {
    const summer = getSunriseSunset({ latitude: 62, longitude: 25, date: "2026-06-21" });
    expect(summer.sunriseUtc).not.toBeNull();
    expect(summer.civilTwilightEndUtc).toBeNull();
    expect(summer.notes.join(" ")).toContain("civil twilight lasts all night");
    const far = getSunriseSunset({ latitude: 78.2, longitude: 15.6, date: "2026-03-20" });
    expect(far.notes.join(" ")).toContain("Beyond 72°");
  });

  it("uses today (UTC) when no date is given, and cites 14 CFR 1.1 night", async () => {
    const result = getSunriseSunset(
      { latitude: 0, longitude: 0 },
      new Date("2026-03-20T15:00:00Z"),
    );
    expect(result.date).toBe("2026-03-20");
    expect(result.notes.join(" ")).toContain("14 CFR 1.1");
    const viaTool = await getSunriseSunsetTool.execute({ latitude: 0, longitude: 0 });
    expect(viaTool.success).toBe(true);
  });

  it("rejects positions off the globe and malformed dates", async () => {
    const result = await getSunriseSunsetTool.execute({
      latitude: 91,
      longitude: 0,
      date: "07/12/2026",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain("latitude");
      expect(result.error).toContain("date");
    }
  });
});
