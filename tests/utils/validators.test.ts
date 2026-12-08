import { describe, it, expect } from "vitest";
import {
  validateICAO,
  normalizeICAO,
  validateLatitude,
  validateLongitude,
  validateCoordinates,
  validateWaypointId,
  validateFlightLevel,
  isSafeRegex,
} from "../../src/utils/validators";

describe("validateICAO", () => {
  it("accepts valid 4-letter ICAO codes", () => {
    expect(validateICAO("KJFK")).toBe("KJFK");
    expect(validateICAO("EGLL")).toBe("EGLL");
    expect(validateICAO("LFPG")).toBe("LFPG");
    expect(validateICAO("RJTT")).toBe("RJTT");
  });

  it("uppercases lowercase input", () => {
    expect(validateICAO("kjfk")).toBe("KJFK");
    expect(validateICAO("egll")).toBe("EGLL");
  });

  it("trims whitespace", () => {
    expect(validateICAO("  KJFK  ")).toBe("KJFK");
  });

  it("rejects 3-letter IATA codes", () => {
    expect(() => validateICAO("JFK")).toThrow("Invalid ICAO code");
  });

  it("rejects numeric-only strings", () => {
    expect(() => validateICAO("1234")).toThrow("Invalid ICAO code");
  });

  it("rejects empty string", () => {
    expect(() => validateICAO("")).toThrow("is required");
  });

  it("rejects codes longer than 4 letters", () => {
    expect(() => validateICAO("KJFKX")).toThrow("Invalid ICAO code");
  });

  it("uses custom field name in error message", () => {
    expect(() => validateICAO("bad", "departure")).toThrow("Invalid departure");
  });
});

describe("normalizeICAO", () => {
  it("returns uppercased ICAO for valid input", () => {
    expect(normalizeICAO("kjfk")).toBe("KJFK");
    expect(normalizeICAO("EGLL")).toBe("EGLL");
  });

  it("returns null for invalid codes", () => {
    expect(normalizeICAO("JFK")).toBeNull();
    expect(normalizeICAO("12345")).toBeNull();
    expect(normalizeICAO("")).toBeNull();
  });

  it("returns null for non-string input", () => {
    expect(normalizeICAO(null as any)).toBeNull();
    expect(normalizeICAO(undefined as any)).toBeNull();
  });
});

describe("validateLatitude", () => {
  it("accepts valid latitudes", () => {
    expect(validateLatitude(0)).toBe(0);
    expect(validateLatitude(45.5)).toBe(45.5);
    expect(validateLatitude(-90)).toBe(-90);
    expect(validateLatitude(90)).toBe(90);
  });

  it("rejects out of range values", () => {
    expect(() => validateLatitude(91)).toThrow("must be between -90 and 90");
    expect(() => validateLatitude(-91)).toThrow("must be between -90 and 90");
  });

  it("rejects NaN", () => {
    expect(() => validateLatitude(NaN)).toThrow("must be a finite number");
  });

  it("rejects Infinity", () => {
    expect(() => validateLatitude(Infinity)).toThrow("must be a finite number");
    expect(() => validateLatitude(-Infinity)).toThrow("must be a finite number");
  });
});

describe("validateLongitude", () => {
  it("accepts valid longitudes", () => {
    expect(validateLongitude(0)).toBe(0);
    expect(validateLongitude(179.99)).toBe(179.99);
    expect(validateLongitude(-180)).toBe(-180);
    expect(validateLongitude(180)).toBe(180);
  });

  it("rejects out of range values", () => {
    expect(() => validateLongitude(181)).toThrow("must be between -180 and 180");
    expect(() => validateLongitude(-181)).toThrow("must be between -180 and 180");
  });

  it("rejects NaN", () => {
    expect(() => validateLongitude(NaN)).toThrow("must be a finite number");
  });

  it("rejects Infinity", () => {
    expect(() => validateLongitude(Infinity)).toThrow("must be a finite number");
  });
});

describe("validateCoordinates", () => {
  it("accepts valid coordinate objects", () => {
    const result = validateCoordinates({ latitude: 40.6413, longitude: -73.7781 });
    expect(result.latitude).toBe(40.6413);
    expect(result.longitude).toBe(-73.7781);
  });

  it("rejects null", () => {
    expect(() => validateCoordinates(null as any)).toThrow(
      "must be an object with latitude and longitude",
    );
  });

  it("rejects undefined", () => {
    expect(() => validateCoordinates(undefined as any)).toThrow(
      "must be an object with latitude and longitude",
    );
  });

  it("rejects objects with invalid latitude", () => {
    expect(() => validateCoordinates({ latitude: 100, longitude: 0 })).toThrow(
      "must be between -90 and 90",
    );
  });

  it("rejects objects with invalid longitude", () => {
    expect(() => validateCoordinates({ latitude: 0, longitude: 200 })).toThrow(
      "must be between -180 and 180",
    );
  });
});

describe("validateWaypointId", () => {
  it("accepts valid waypoint identifiers", () => {
    expect(validateWaypointId("ROMEO")).toBe("ROMEO");
    expect(validateWaypointId("VO12")).toBe("VO12");
    expect(validateWaypointId("A")).toBe("A");
    expect(validateWaypointId("AB12C")).toBe("AB12C");
  });

  it("uppercases input", () => {
    expect(validateWaypointId("romeo")).toBe("ROMEO");
  });

  it("rejects identifiers longer than 5 characters", () => {
    expect(() => validateWaypointId("TOOLONG")).toThrow("Expected 1-5 alphanumeric characters");
  });

  it("rejects empty string", () => {
    expect(() => validateWaypointId("")).toThrow("is required");
  });

  it("rejects special characters", () => {
    expect(() => validateWaypointId("AB-C")).toThrow("Expected 1-5 alphanumeric characters");
    expect(() => validateWaypointId("AB.C")).toThrow("Expected 1-5 alphanumeric characters");
  });
});

describe("validateFlightLevel", () => {
  it("parses FL350 to 35000", () => {
    expect(validateFlightLevel("FL350")).toBe(35000);
  });

  it("parses FL050 to 5000", () => {
    expect(validateFlightLevel("FL050")).toBe(5000);
  });

  it("parses lowercase fl350", () => {
    expect(validateFlightLevel("fl350")).toBe(35000);
  });

  it("accepts numeric altitude directly", () => {
    expect(validateFlightLevel(25000)).toBe(25000);
    expect(validateFlightLevel(0)).toBe(0);
  });

  it("accepts numeric string altitude", () => {
    expect(validateFlightLevel("25000")).toBe(25000);
  });

  it("rejects negative altitude", () => {
    expect(() => validateFlightLevel(-100)).toThrow("Invalid altitude");
  });

  it("rejects altitude above 60000", () => {
    expect(() => validateFlightLevel(70000)).toThrow("Invalid altitude");
  });

  it("rejects non-numeric/non-FL strings", () => {
    expect(() => validateFlightLevel("high")).toThrow("Invalid flight level");
  });

  it("rejects Infinity", () => {
    expect(() => validateFlightLevel(Infinity)).toThrow("Invalid altitude");
  });
});

describe("isSafeRegex", () => {
  it("returns true for safe patterns", () => {
    expect(isSafeRegex("^[A-Z]{4}$")).toBe(true);
    expect(isSafeRegex("hello")).toBe(true);
    expect(isSafeRegex("\\d+")).toBe(true);
    expect(isSafeRegex("foo|bar")).toBe(true);
  });

  it("returns false for ReDoS pattern (a+)+", () => {
    expect(isSafeRegex("(a+)+")).toBe(false);
  });

  it("returns false for nested quantifiers (a*)*", () => {
    expect(isSafeRegex("(a*)*")).toBe(false);
  });

  it.each(["(a|aa)+", "(x|y)*", "(ab|a){2,}", "^(RA|SN)+$"])(
    "returns false for a quantified group with alternation: %s",
    (pattern) => {
      expect(isSafeRegex(pattern)).toBe(false);
    },
  );

  it("returns true for alternation that is not quantified", () => {
    expect(isSafeRegex("(TSRA|SHRA) observed")).toBe(true);
    expect(isSafeRegex("^(LLBG|LLHA)$")).toBe(true);
  });

  it("returns true when an escaped pipe sits inside a quantified group", () => {
    expect(isSafeRegex("(a\\|b)+")).toBe(true);
  });

  it("returns false for patterns exceeding max length", () => {
    const longPattern = "a".repeat(201);
    expect(isSafeRegex(longPattern)).toBe(false);
  });

  it("returns false for patterns exceeding custom max length", () => {
    const pattern = "a".repeat(51);
    expect(isSafeRegex(pattern, 50)).toBe(false);
  });

  it("returns true for patterns within custom max length", () => {
    expect(isSafeRegex("abc", 50)).toBe(true);
  });

  it("returns false for invalid regex syntax", () => {
    expect(isSafeRegex("[unclosed")).toBe(false);
  });
});
