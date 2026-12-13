import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { findEnrouteRouteTool, getOceanicTracksTool } from "../../../src/tools/navigation";
import { clearTrackFeedCache } from "../../../src/tools/navigation/get-oceanic-tracks/feed";
import { unknownNames } from "../../../src/tools/navigation/get-oceanic-tracks/check";
import {
  natPoint,
  parseTrackText,
  type NatMessage,
} from "../../../src/tools/navigation/get-oceanic-tracks/parse";

// The FAA NMS feed as it stood on 2026-12-13 (US Government data, public domain).
const FEED: unknown = JSON.parse(
  readFileSync(join(__dirname, "../../fixtures/nat-tracks-2026-12-13.json"), "utf8"),
);

const fetchMock = vi.fn();
beforeEach(() => {
  clearTrackFeedCache();
  fetchMock
    .mockReset()
    .mockResolvedValue(
      new Response(JSON.stringify(FEED), { headers: { "content-type": "application/json" } }),
    );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

async function ok(args: Record<string, unknown>) {
  const result = await getOceanicTracksTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("NAT track points", () => {
  it("rewrites the message's lat/long as ICAO coordinates", () => {
    expect(natPoint("54/20")).toBe("54N020W");
    expect(natPoint("5530/30")).toBe("5530N03000W");
    expect(natPoint("42/60")).toBe("42N060W");
    expect(natPoint("DOGAL")).toBe("DOGAL");
    expect(natPoint("EAST")).toBeNull();
  });

  it("reads a track with its levels and routes, and the remarks", () => {
    const { tracks, remarks } = parseTrackText(
      [
        "NAT-1/1 TRACKS FLS 310/390 INCLUSIVE",
        "JUL 01/1130Z TO JUL 01/1900Z",
        "PART ONE OF ONE PART-",
        "A ERAKA 60/20 61/30 61/40 60/50 SAVRY",
        "EAST LVLS NIL",
        "WEST LVLS 310 320 330",
        "EUR RTS WEST NIL",
        "NAR N464C-",
        "REMARKS.",
        "1. TMI IS 182.",
        "2. A REMARK THAT",
        "RUNS ON.-",
        "END OF PART ONE OF ONE PART",
      ].join("\n"),
    );
    expect(tracks).toEqual([
      {
        id: "A",
        direction: "west",
        waypoints: ["ERAKA", "60N020W", "61N030W", "61N040W", "60N050W", "SAVRY"],
        eastFlightLevels: [],
        westFlightLevels: [310, 320, 330],
        europeanRoutes: [],
        northAmericanRoutes: ["N464C"],
      },
    ]);
    expect(remarks).toEqual(["1. TMI IS 182.", "2. A REMARK THAT RUNS ON."]);
  });
});

describe("get_oceanic_tracks", () => {
  it("joins each message's parts and returns both directions", async () => {
    const data = await ok({});
    expect(fetchMock).toHaveBeenCalledWith(
      "https://nms.aim.faa.gov/datanat/nat.json",
      expect.objectContaining({ signal: expect.anything() }),
    );
    expect(data.trackCount).toBe(11);
    const gander = data.messages.find((message) => message.issuedBy === "CZQX");
    const shanwick = data.messages.find((message) => message.issuedBy === "EGGX");
    expect(gander).toMatchObject({
      tmi: "348",
      validFromUtc: "2026-12-14T01:00:00Z",
      validToUtc: "2026-12-14T08:00:00Z",
    });
    expect(gander?.tracks.map((track) => track.id)).toEqual(["U", "V", "W", "X", "Y", "Z"]);
    expect(gander?.tracks[0]).toMatchObject({
      direction: "east",
      waypoints: ["NICSO", "48N050W", "50N040W", "52N030W", "54N020W", "DOGAL", "BEXET"],
      eastFlightLevels: [340, 350, 360, 370, 380, 390, 400],
      northAmericanRoutes: ["N285B", "N265B"],
    });
    expect(gander?.remarks).toHaveLength(10);
    expect(shanwick?.tracks.find((track) => track.id === "C")?.waypoints).toEqual([
      "MALOT",
      "54N020W",
      "5530N03000W",
      "5530N04000W",
      "5330N05000W",
      "PELTU",
    ]);
    expect(data.notes.join(" ")).toMatch(/find_enroute_route/);
    expect(data.notes.join(" ")).not.toMatch(/not in the bundled data/);
  });

  it("names the track points and NARs the bundled data lacks", async () => {
    const message: NatMessage = {
      issuedBy: "EGGX",
      notamNumber: "test",
      tmi: "1",
      validFromUtc: null,
      validToUtc: null,
      remarks: [],
      tracks: [
        {
          id: "A",
          direction: "west",
          waypoints: ["ZZZZZ", "55N020W", "5530N", "JANJO"],
          eastFlightLevels: [],
          westFlightLevels: [350],
          europeanRoutes: [],
          northAmericanRoutes: ["N710B", "N999Z"],
        },
      ],
    };
    const notes = (await unknownNames([message])).join(" ");
    expect(notes).toMatch(/Track points not in the bundled data: ZZZZZ\./);
    expect(notes).toMatch(/North American Routes not in the bundled data: N999Z\./);
  });

  // North American Routes on one side, UK and Irish free-route airspace on the other.
  it("routes every track of the day between London and New York without a long detour", async () => {
    const data = await ok({});
    for (const track of data.messages.flatMap((message) => message.tracks)) {
      const waypoints =
        track.direction === "west"
          ? ["EGLL", ...track.waypoints, "KJFK"]
          : ["KJFK", ...track.waypoints, "EGLL"];
      const result = await findEnrouteRouteTool.execute({ waypoints, cruiseLevel: "F350" });
      expect(result.success, track.id).toBe(true);
      if (result.success)
        expect(result.data.notes.join(" "), track.id).not.toMatch(/longer than the great circle/);
    }
  }, 60_000);

  it("filters by direction and caches the feed", async () => {
    const east = await ok({ direction: "east" });
    const west = await ok({ direction: "west" });
    expect(east.messages.map((message) => message.issuedBy)).toEqual(["CZQX"]);
    expect(west.messages.map((message) => message.issuedBy)).toEqual(["EGGX"]);
    expect(west.trackCount).toBe(5);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails with the reason when the feed does not answer", async () => {
    fetchMock.mockResolvedValue(new Response("busy", { status: 503 }));
    const result = await getOceanicTracksTool.execute({});
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/HTTP 503/);
  });

  it("rejects an unknown direction", async () => {
    expect((await getOceanicTracksTool.execute({ direction: "north" })).success).toBe(false);
  });
});
