// The navigation shared layer: waypoint kinds, point resolution, route legs, the airway and CVFR searches.

import { beforeAll, describe, expect, it } from "vitest";

import { getAirwayGraph, loadAirwayGraph, loadWaypoints } from "../../../src/data/loaders";
import { findAirwayRoute } from "../../../src/tools/navigation/search/airway-route";
import { findCvfrPath } from "../../../src/tools/navigation/search/cvfr-route";
import { resolvePoint, resolveRoute } from "../../../src/tools/navigation/shared/resolve-point";
import {
  icaoRouteString,
  routeLeg,
  variationAt,
  wholeCourseDeg,
  type RouteLegOutput,
} from "../../../src/tools/navigation/shared/route-legs";
import { waypointKind } from "../../../src/tools/navigation/shared/waypoint-index";
import { MinHeap } from "../../../src/tools/navigation/graph/min-heap";
import { distanceNm } from "../../../src/utils/geodesy";

beforeAll(() => loadAirwayGraph(), 60_000);

const JULY_2026 = new Date("2026-07-01T00:00:00Z");

describe("waypointKind (ICAO identifier rules)", () => {
  const airports = new Map([
    ["LLBG", { icao: "LLBG", name: "", lat: 0, lon: 0, type: "", scheduled_service: "" }],
  ]);

  it("classifies by identifier length before the database's own label", () => {
    expect(waypointKind({ identifier: "BALMA", type: "NDB" }, airports)).toBe("fix");
    expect(waypointKind({ identifier: "LLBG", type: "NDB" }, airports)).toBe("airport");
    expect(waypointKind({ identifier: "ABCD", type: "NDB" }, airports)).toBe("unknown");
    expect(waypointKind({ identifier: "BGN", type: "NDB" }, airports)).toBe("ndb");
    expect(waypointKind({ identifier: "KEA", type: "VHF" }, airports)).toBe("vhf_navaid");
    expect(waypointKind({ identifier: "XX", type: "ARP" }, airports)).toBe("airport");
  });
});

describe("loadWaypoints data hygiene", () => {
  it("drops entries placed at exactly 0°, 0° (missing coordinates in the source)", async () => {
    const waypoints = await loadWaypoints();
    expect(
      waypoints.some(
        (entry) => entry.coordinates.latitude === 0 && entry.coordinates.longitude === 0,
      ),
    ).toBe(false);
  }, 60_000);
});

describe("resolvePoint", () => {
  it("resolves an airport from the airport database", async () => {
    const point = await resolvePoint("llbg");
    expect(point).toMatchObject({ identifier: "LLBG", kind: "airport", source: "airports" });
  }, 60_000);

  it("takes the copy of an ambiguous identifier nearest `near`, per call, without leaking", async () => {
    const index = (await import("../../../src/tools/navigation/shared/waypoint-index"))
      .loadWaypointIndex;
    const ambiguous = [...(await index()).byIdentifier.entries()].find(
      ([, matches]) =>
        matches.length > 1 &&
        matches[0] &&
        matches[1] &&
        Math.abs(matches[0].latitude - matches[1].latitude) > 5,
    );
    expect(ambiguous).toBeDefined();
    if (!ambiguous) return;
    const [identifier, [first, second]] = ambiguous as [
      string,
      [{ latitude: number; longitude: number }, { latitude: number; longitude: number }],
    ];
    const nearFirst = await resolvePoint(identifier, { near: first });
    const nearSecond = await resolvePoint(identifier, { near: second });
    expect(nearFirst?.latitude).toBe(first.latitude);
    expect(nearSecond?.latitude).toBe(second.latitude);
    expect(nearFirst?.otherMatches).toBeGreaterThan(0);
  }, 60_000);

  it("returns null beyond maxDistanceNm and for unknown identifiers", async () => {
    expect(
      await resolvePoint("BALMA", { near: { latitude: 0, longitude: 0 }, maxDistanceNm: 50 }),
    ).toBeNull();
    expect(await resolvePoint("QQQQQ")).toBeNull();
  });

  it("consults the CVFR catalog only when asked", async () => {
    expect((await resolvePoint("TAVOR", { includeCvfr: true }))?.kind).toBe("cvfr");
    expect((await resolvePoint("TAVOR"))?.kind).not.toBe("cvfr");
  });

  it("resolveRoute throws an actionable error naming unknown points", async () => {
    await expect(resolveRoute(["LLBG", "QQQQQ"])).rejects.toThrow(/Unknown point QQQQQ/);
  });
});

describe("route legs", () => {
  it("writes courses 001-360", () => {
    expect(wholeCourseDeg(0)).toBe(360);
    expect(wholeCourseDeg(359.6)).toBe(360);
    expect(wholeCourseDeg(0.6)).toBe(1);
  });

  it("gives true course, distance and the WMM2025 magnetic course at the midpoint", () => {
    const leg = routeLeg(
      {
        from: { identifier: "A", latitude: 32, longitude: 34.8 },
        to: { identifier: "B", latitude: 33, longitude: 34.8 },
      },
      { name: "DCT" },
      JULY_2026,
    );
    expect(leg.trueCourseDeg).toBe(360);
    expect(leg.distanceNm).toBeCloseTo(60, 0);
    expect(leg.magneticVariationDeg).toBeGreaterThan(4);
    expect(leg.magneticCourseDeg).toBe(wholeCourseDeg(360 - (leg.magneticVariationDeg ?? 0)));
  });

  it("uses the corridor distance when given, and null magnetic values outside 2025-2030", () => {
    const ends = {
      from: { identifier: "A", latitude: 32, longitude: 34.8 },
      to: { identifier: "B", latitude: 32.1, longitude: 34.8 },
    };
    expect(routeLeg(ends, { name: "CVFR", alongNm: 7.25 }, JULY_2026).distanceNm).toBe(7.3);
    const late = routeLeg(ends, { name: "DCT" }, new Date("2031-01-01T00:00:00Z"));
    expect(late.magneticCourseDeg).toBeNull();
    expect(variationAt(ends.from, new Date("2031-01-01T00:00:00Z"))).toBeNull();
  });

  it("builds an ICAO Item 15 route string listing points only where the airway changes", () => {
    const leg = (from: string, to: string, via: string) => ({ from, to, via }) as RouteLegOutput;
    expect(
      icaoRouteString([
        leg("LCLK", "OTESA", "DCT"),
        leg("OTESA", "ADLAS", "M601"),
        leg("ADLAS", "EXELA", "M601"),
        leg("EXELA", "RDS", "UM601"),
        leg("RDS", "LGAV", "DCT"),
      ]),
    ).toBe("LCLK DCT OTESA M601 EXELA UM601 RDS DCT LGAV");
    expect(icaoRouteString([])).toBe("");
  });
});

describe("airway search", () => {
  const LCLK = { identifier: "LCLK", latitude: 34.8751, longitude: 33.6249 };
  const LGAV = { identifier: "LGAV", latitude: 37.9364, longitude: 23.9445 };

  it("joins off-graph endpoints with direct legs and walks airways between", async () => {
    const result = await findAirwayRoute(LCLK, LGAV);
    expect(result.legs?.[0]).toMatchObject({ from: { identifier: "LCLK" }, airway: null });
    expect(result.legs?.some((leg) => leg.airway !== null)).toBe(true);
    expect(result.legs?.at(-1)).toMatchObject({ to: { identifier: "LGAV" }, airway: null });
  });

  it("flies direct from an endpoint outside the graph's coverage, then airways", async () => {
    const result = await findAirwayRoute(
      { identifier: "SOUTHPOLE", latitude: -85, longitude: 0 },
      LGAV,
    );
    expect(result.legs?.[0]).toMatchObject({ from: { identifier: "SOUTHPOLE" }, airway: null });
    expect(result.legs?.some((leg) => leg.airway !== null)).toBe(true);
    expect(result.notes.join(" ")).toMatch(/No airway connects SOUTHPOLE and LGAV/);
  });

  it("explains when both endpoints are outside the graph's coverage", async () => {
    const result = await findAirwayRoute(
      { identifier: "SOUTHPOLE", latitude: -85, longitude: 0 },
      { identifier: "MIDOCEAN", latitude: -60, longitude: -120 },
    );
    expect(result.legs).toBeNull();
    expect(result.notes.join(" ")).toMatch(/outside the bundled graph's coverage/);
  });

  it("anchors in a component that connects both ends, not the nearest fragment", async () => {
    // The fixes nearest KJFK (DIALS) and KORD (LISKE) sit in fragments of a few fixes.
    const result = await findAirwayRoute(
      { identifier: "KJFK", latitude: 40.6398, longitude: -73.7789 },
      { identifier: "KORD", latitude: 41.9786, longitude: -87.9048 },
    );
    expect(result.legs?.some((leg) => leg.airway !== null)).toBe(true);
    expect("hasDirectGap" in result && result.hasDirectGap).toBe(false);
  });

  it("does not anchor to a same-named graph fix on another continent", async () => {
    // The graph's ADN is in Scotland; the waypoint database also has an ADN in Mexico.
    const mexicoAdn = { identifier: "ADN", latitude: 25.86, longitude: -100.24 };
    const result = await findAirwayRoute(mexicoAdn, LGAV);
    const first = result.legs?.[0];
    if (first) expect(first.from.latitude).toBe(25.86);
    else expect(result.notes.join(" ")).not.toMatch(/from ADN to/);
    const scotlandAdn = await findAirwayRoute(
      { identifier: "ADN", latitude: 57.3106, longitude: -2.2672 },
      { identifier: "EGLL", latitude: 51.47, longitude: -0.4543 },
    );
    expect(scotlandAdn.legs?.[0]?.from.identifier).toBe("ADN");
    expect(scotlandAdn.legs?.[0]?.airway).not.toBeNull();
  });

  it("notes when the altitude filter had to be relaxed", async () => {
    const result = await findAirwayRoute(LCLK, LGAV, { cruiseAltitudeFt: 70_000 });
    expect(result.legs).not.toBeNull();
    expect(result.notes.join(" ")).toMatch(/ignores them/);
  });
});

describe("CVFR search", () => {
  it("reports corridor distances, never shorter than the straight line", () => {
    const found = findCvfrPath(
      { identifier: "LLHZ", latitude: 32.1806, longitude: 34.8347 },
      { identifier: "LLHA", latitude: 32.8094, longitude: 35.0431 },
    );
    expect(found).not.toBeNull();
    expect(found?.path.nodes.length).toBe((found?.path.corridorNm.length ?? 0) + 1);
    const nodes = found?.path.nodes ?? [];
    found?.path.corridorNm.forEach((length, index) => {
      const [start, end] = [nodes[index], nodes[index + 1]];
      if (start && end) expect(length).toBeGreaterThanOrEqual(distanceNm(start, end) - 1e-9);
    });
  });

  it("returns null when no node is within 25 nm", () => {
    expect(
      findCvfrPath(
        { identifier: "X", latitude: 40, longitude: 20 },
        { identifier: "LLHA", latitude: 32.8094, longitude: 35.0431 },
      ),
    ).toBeNull();
  });
});

describe("MinHeap", () => {
  it("pops in comparator order", () => {
    const heap = new MinHeap<number>((first, second) => first - second);
    for (const value of [5, 1, 4, 2, 3]) heap.push(value);
    expect([heap.pop(), heap.pop(), heap.pop(), heap.pop(), heap.pop(), heap.pop()]).toEqual([
      1,
      2,
      3,
      4,
      5,
      undefined,
    ]);
    expect(heap.isEmpty()).toBe(true);
  });
});

describe("free-route airspace in the graph (UK and Irish AIP ENR 2.2 / ENR 4.4)", () => {
  const freeRouteEdges = (from: string) =>
    (getAirwayGraph().edges[from] ?? []).filter((edge) => edge.type === "fra");
  const incoming = (to: string) =>
    Object.values(getAirwayGraph().edges).filter((edges) =>
      edges.some((edge) => edge.type === "fra" && edge.to === to),
    ).length;

  it("links points one way by their FRA roles: from E, D or I to I, X or A", () => {
    // ABBEW is an arrival connecting point (A), BUCGO a departure connecting point (D).
    expect(freeRouteEdges("ABBEW")).toEqual([]);
    expect(incoming("ABBEW")).toBeGreaterThan(0);
    expect(freeRouteEdges("BUCGO").length).toBeGreaterThan(0);
    expect(incoming("BUCGO")).toBe(0);
  });

  it("limits each link to its area's levels, as DCT", () => {
    // ABEVI is in the Scottish FRA (FL255-FL660), DOGAL on the Irish oceanic boundary.
    expect(freeRouteEdges("ABEVI").every((edge) => edge.minFL === 255 && edge.maxFL === 660)).toBe(
      true,
    );
    expect(new Set(freeRouteEdges("DOGAL").map((edge) => edge.minFL))).toEqual(new Set([55, 75]));
    expect(freeRouteEdges("DOGAL").every((edge) => edge.awy === "DCT" && edge.dist > 0)).toBe(true);
  });
});
