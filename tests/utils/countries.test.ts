import { beforeAll, describe, expect, it } from "vitest";

import { avoidMask } from "../../src/utils/avoid-mask";
import { countriesCrossed, countryAt, countryName, loadCountries } from "../../src/utils/countries";

beforeAll(() => loadCountries(), 30_000);

const at = (latitude: number, longitude: number) => ({ latitude, longitude });

describe("countries", () => {
  it("finds the country under a point, and none at sea", () => {
    expect(countryAt(at(52.5, 13.4))).toBe("DE");
    expect(countryAt(at(55.75, 37.6))).toBe("RU");
    expect(countryAt(at(65, -175))).toBe("RU"); // east of the antimeridian
    expect(countryAt(at(45, -40))).toBeNull();
    expect(countryName("FR")).toBe("France");
    expect(countryName("QQ")).toBeNull();
  });

  it("follows Natural Earth's de facto boundaries", () => {
    expect(countryAt(at(45.0, 34.1))).toBe("RU"); // Crimea
    expect(countryAt(at(35.2, 33.6))).toBe("CY"); // given the de jure code
  });

  it("lists the countries a route overflies, in order, with where each is entered", () => {
    const legs = [{ from: at(51.47, -0.45), to: at(48.35, 11.79) }]; // EGLL to EDDM
    const crossed = countriesCrossed(legs);
    expect(crossed[0]).toMatchObject({ code: "GB", entryDistanceNm: 0 });
    expect(crossed.at(-1)?.code).toBe("DE");
    const france = crossed.find((country) => country.code === "FR");
    expect(france?.entryDistanceNm).toBeGreaterThan(50);
    expect(crossed.map((country) => country.code)).not.toContain(null);
  });
});

describe("avoid mask", () => {
  it("blocks the country's land and keeps the rest open", () => {
    const mask = avoidMask(["RU"], 12);
    expect(mask.isBlocked(at(55.75, 37.6))).toBe(true);
    expect(mask.isBlocked(at(54.7, 20.5))).toBe(true); // Kaliningrad
    expect(mask.isBlocked(at(52.5, 13.4))).toBe(false);
  });

  it("adds the margin over the sea, conservatively", () => {
    // Black Sea south of Novorossiysk: 7.9 NM and 25 NM from the coast
    const near = at(44.55, 37.8);
    const far = at(44.1, 37.8);
    expect(countryAt(near)).toBeNull();
    expect(avoidMask(["RU"], 12).isBlocked(near)).toBe(true);
    expect(avoidMask(["RU"], 0).isBlocked(near)).toBe(false);
    expect(avoidMask(["RU"], 12).isBlocked(far)).toBe(false);
  });

  it("tests a whole segment, not only its ends", () => {
    const mask = avoidMask(["BY"], 12);
    // Vilnius to Kyiv runs across Belarus
    expect(mask.crosses(at(54.69, 25.28), at(50.45, 30.52))).toBe(true);
    expect(mask.crosses(at(52.23, 21.01), at(50.06, 19.94))).toBe(false); // Warsaw to Krakow
  });
});
