import { describe, expect, it } from "vitest";

import { findCvfrRouteTool } from "../../../src/tools/navigation";

describe("find_cvfr_route", () => {
  it("routes between Israeli airports through CVFR corridors, with direct joins", async () => {
    const result = await findCvfrRouteTool.execute({ waypoints: ["LLHZ", "LLHA"] });
    expect(result.success).toBe(true);
    if (!result.success) return;
    const { legs } = result.data;
    expect(legs[0]?.from).toBe("LLHZ");
    expect(legs.at(-1)?.to).toBe("LLHA");
    expect(legs.some((leg) => leg.via === "CVFR")).toBe(true);
    expect(
      legs
        .filter((leg) => leg.via === "DCT")
        .every((leg) => leg.from === "LLHZ" || leg.to === "LLHA"),
    ).toBe(true);
    expect(result.data.isDirectFallback).toBe(false);
    expect(result.data.routeString.split(" ")).toEqual(
      result.data.waypoints.map((point) => point.identifier),
    );
  });

  it("reports corridor distances, at least the straight-line distance", async () => {
    const result = await findCvfrRouteTool.execute({ waypoints: ["LLHZ", "TAVOR", "LLIB"] });
    expect(result.success).toBe(true);
    if (!result.success) return;
    const tavor = result.data.waypoints.findIndex((point) => point.identifier === "TAVOR");
    expect(tavor).toBeGreaterThan(0);
    // 31 nm straight LLHZ-LLHA; the corridor route is longer.
    const straight = await findCvfrRouteTool.execute({ waypoints: ["LLHZ", "LLHA"] });
    expect(straight.success && straight.data.totalDistanceNm).toBeGreaterThan(31);
  });

  it("refuses points outside the Israeli FIR", async () => {
    const result = await findCvfrRouteTool.execute({ waypoints: ["LLHZ", "LCLK"] });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error).toMatch(/outside the Israeli FIR.*find_enroute_route/);
  });

  it("rejects fewer than two points", async () => {
    expect((await findCvfrRouteTool.execute({ waypoints: ["LLHZ"] })).success).toBe(false);
  });
});
