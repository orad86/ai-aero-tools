import { describe, it, expect } from "vitest";
import {
  parseIcaoCoords,
  parseQLine,
  parseAltitudeBounds,
  parseGeometryFromText,
  parseNotamGeo,
} from "../../src/utils/notam/notam-parser";

// Real LLLL NOTAM fixtures captured from the live Notamify response.
const LLLL_A0886 = `A0886/25 NOTAMR A0885/25
Q) LLLL/QPLCH/IV/M  /E /000/999/3124N03520E121
A) LLLL B) 2510200826 C) PERM
E) CHANGES TO THE SUBMITTED FLIGHT PLAN
ALL CHANGES TO A FLIGHT PLAN SUBMITTED FOR AN
IFR FLIGHT OR A CONTROLLED VFR FLIGHT SHALL BE
REPORTED AS SOON AS POSSIBLE TO THE APPROPRIATE
ARO UNIT OR DIRECTLY TO IFPS. IN THE EVENT OF A
DELAY IN DEPARTURE OF 15 MINUTES OR MORE (FOR
INTERNATIONAL AND DOMESTIC IFR FLIGHTS) OR 30 MINUTES
OR MORE (FOR DOMESTIC AND INTERNATIONAL VFR FLIGHTS AS
PUBLISHED IN THE DOMESTIC AIP CHAPTER A-11).
AIP, PART ENR1.10, PAGE 3, PARA 3. REF.`;

const LLLL_A0156 = `A0156/26 NOTAMN
Q) LLLL/QRRCA/IV/BO /W /070/400/3247N03441E022
A) LLLL B) 2602050842 C) PERM
E) LLR01 ACTIVATED H24, XNG MERVA NOT AVBL EXC BY ATC.
TFC TO/FM LLHA AVBL VIA MERVA BIDIRECTIONAL AT 5,000FT AMSL.
ISRAEL AIP, PART ENR 5.1, PAGE ENR 5.1-3, PARA 2,
CHART ENR 6-1 REF.
F) 7000FT AMSL G) 40000FT AMSL`;

describe("parseIcaoCoords", () => {
  it("decodes DDMM.MM format", () => {
    const p = parseIcaoCoords("3124N03520E");
    expect(p).not.toBeNull();
    expect(p!.lat).toBeCloseTo(31 + 24 / 60, 6);
    expect(p!.lon).toBeCloseTo(35 + 20 / 60, 6);
  });

  it("decodes DDMMSS format", () => {
    const p = parseIcaoCoords("312445N0352015E");
    expect(p).not.toBeNull();
    expect(p!.lat).toBeCloseTo(31 + 24 / 60 + 45 / 3600, 6);
    expect(p!.lon).toBeCloseTo(35 + 20 / 60 + 15 / 3600, 6);
  });

  it("negates southern latitudes and western longitudes", () => {
    const p = parseIcaoCoords("3347S07033W");
    expect(p!.lat).toBeCloseTo(-(33 + 47 / 60), 6);
    expect(p!.lon).toBeCloseTo(-(70 + 33 / 60), 6);
  });

  it("tolerates whitespace between lat and lon", () => {
    const p = parseIcaoCoords("3124N 03520E");
    expect(p).not.toBeNull();
    expect(p!.lat).toBeCloseTo(31.4, 6);
  });

  it("returns null on malformed input", () => {
    expect(parseIcaoCoords("not-a-coord")).toBeNull();
    expect(parseIcaoCoords("1234N")).toBeNull();
    expect(parseIcaoCoords("")).toBeNull();
  });
});

describe("parseQLine", () => {
  it("parses a full Q-line with FIR, qcode, altitudes, coord, radius", () => {
    const q = parseQLine(LLLL_A0156);
    expect(q).not.toBeNull();
    expect(q!.fir).toBe("LLLL");
    expect(q!.qcode).toBe("QRRCA");
    expect(q!.traffic).toBe("IV");
    expect(q!.purpose).toBe("BO");
    expect(q!.scope).toBe("W");
    expect(q!.lowerFl).toBe(70);
    expect(q!.upperFl).toBe(400);
    expect(q!.center.lat).toBeCloseTo(32 + 47 / 60, 6);
    expect(q!.center.lon).toBeCloseTo(34 + 41 / 60, 6);
    expect(q!.radiusNm).toBe(22);
  });

  it("handles FIR-wide radius 999", () => {
    const msg = `X)\nQ) LLLL/QGWAU/IV/NBO/E /000/999/3125N03521E999\nA) LLLL`;
    const q = parseQLine(msg);
    expect(q!.radiusNm).toBe(999);
    expect(q!.upperFl).toBe(999);
  });

  it("handles point radius 000", () => {
    const msg = `Q) LLLL/QFAXX/IV/NBO/A /000/050/3100N03500E000`;
    const q = parseQLine(msg);
    expect(q!.radiusNm).toBe(0);
  });

  it("reads the Q-line of a NOTAM written on one line", () => {
    const q = parseQLine(
      "M0386/26 NOTAMN Q) LLLL/QIDAS/IV/NBO/A/000/999/2956N03456E005 A) LLOV B) 2612010000 C) PERM E) ILS U/S",
    );
    expect(q).toMatchObject({ qcode: "QIDAS", scope: "A", lowerFl: 0, upperFl: 999, radiusNm: 5 });
    expect(q?.center.lat).toBeCloseTo(29.933, 3);
    expect(q?.center.lon).toBeCloseTo(34.933, 3);
  });

  it("returns null when Q-line is missing", () => {
    expect(parseQLine("no Q line here")).toBeNull();
  });

  it("returns null on malformed Q-line", () => {
    expect(parseQLine("Q) garbage/values/here")).toBeNull();
    expect(parseQLine("Q) LLLL/NOTQ/IV/BO/E/000/999/3124N03520E121")).toBeNull();
  });
});

describe("parseAltitudeBounds", () => {
  it("parses F) and G) in feet AMSL", () => {
    const alt = parseAltitudeBounds(LLLL_A0156);
    expect(alt).not.toBeNull();
    expect(alt!.lower).toEqual({ value: 7000, unit: "FT", ref: "AMSL" });
    expect(alt!.upper).toEqual({ value: 40000, unit: "FT", ref: "AMSL" });
  });

  it("parses flight levels", () => {
    const alt = parseAltitudeBounds("F) FL100 G) FL350");
    expect(alt!.lower).toEqual({ value: 100, unit: "FL", ref: "AMSL" });
    expect(alt!.upper).toEqual({ value: 350, unit: "FL", ref: "AMSL" });
  });

  it("parses SFC / GND as surface reference", () => {
    const alt = parseAltitudeBounds("F) SFC G) 5000FT AGL");
    expect(alt!.lower).toEqual({ value: 0, unit: "FT", ref: "SFC" });
    expect(alt!.upper).toEqual({ value: 5000, unit: "FT", ref: "AGL" });
  });

  it("returns null when F) and G) are absent", () => {
    expect(parseAltitudeBounds(LLLL_A0886)).toBeNull();
  });
});

describe("parseGeometryFromText", () => {
  it("extracts an auto-closed polygon from AREA BOUNDED BY", () => {
    const text = "AREA BOUNDED BY 3124N03520E, 3130N03525E, 3115N03530E.";
    const g = parseGeometryFromText(text);
    expect(g?.polygon).toHaveLength(4); // 3 vertices + auto-close
    expect(g!.polygon![0]).toEqual(g!.polygon![3]);
  });

  it("does not double-close an already-closed polygon", () => {
    const text = "AREA BOUNDED BY 3124N03520E, 3130N03525E, 3115N03530E, 3124N03520E.";
    const g = parseGeometryFromText(text);
    expect(g?.polygon).toHaveLength(4);
  });

  it("rejects a 2-vertex polygon, points fall through", () => {
    const text = "AREA BOUNDED BY 3124N03520E, 3130N03525E.";
    const g = parseGeometryFromText(text);
    expect(g?.polygon).toBeUndefined();
    expect(g?.points).toHaveLength(2);
  });

  it("extracts a CIRCLE RADIUS ... CENTRED ON ...", () => {
    const text = "CIRCLE RADIUS 5 NM CENTRED ON 3124N03520E.";
    const g = parseGeometryFromText(text);
    expect(g?.circles).toHaveLength(1);
    expect(g!.circles![0].radiusNm).toBe(5);
    expect(g!.circles![0].center.lat).toBeCloseTo(31.4, 4);
  });

  it("extracts a WI X NM OF ... form", () => {
    const text = "ACTIVITY WI 10 NM OF 3124N03520E.";
    const g = parseGeometryFromText(text);
    expect(g?.circles).toHaveLength(1);
    expect(g!.circles![0].radiusNm).toBe(10);
  });

  it("dedups: a polygon vertex does not also appear in points", () => {
    const text = "AREA BOUNDED BY 3124N03520E, 3130N03525E, 3115N03530E.";
    const g = parseGeometryFromText(text);
    expect(g?.points).toBeUndefined();
  });

  it("returns null when no coords or geometry present", () => {
    expect(parseGeometryFromText("just some text")).toBeNull();
  });

  it("handles empty or non-string input", () => {
    expect(parseGeometryFromText("")).toBeNull();
    // @ts-expect-error runtime guard
    expect(parseGeometryFromText(null)).toBeNull();
  });
});

describe("parseNotamGeo (top-level)", () => {
  it("produces a complete geo object from a real NOTAM", () => {
    const geo = parseNotamGeo(LLLL_A0156);
    expect(geo).not.toBeNull();
    expect(geo!.center.lat).toBeCloseTo(32 + 47 / 60, 6);
    expect(geo!.center.lon).toBeCloseTo(34 + 41 / 60, 6);
    expect(geo!.radiusNm).toBe(22);
    expect(geo!.altBounds?.lower?.value).toBe(7000);
    expect(geo!.altBounds?.upper?.value).toBe(40000);
  });

  it("produces geo for a text-only NOTAM (no F/G altitude)", () => {
    const geo = parseNotamGeo(LLLL_A0886);
    expect(geo).not.toBeNull();
    expect(geo!.radiusNm).toBe(121);
    expect(geo!.altBounds).toBeUndefined();
    expect(geo!.source).toBe("q-line");
  });

  it("uses q-line+text source when text adds geometry", () => {
    const msg = `Q) LLLL/QRRCA/IV/BO /W /070/400/3247N03441E022
A) LLLL B) 2602050842 C) PERM
E) AREA BOUNDED BY 3124N03520E, 3130N03525E, 3115N03530E.`;
    const geo = parseNotamGeo(msg);
    expect(geo?.source).toBe("q-line+text");
    expect(geo?.polygon).toHaveLength(4);
  });

  it("returns null when Q-line is unparseable", () => {
    expect(parseNotamGeo("no q line")).toBeNull();
  });
});
