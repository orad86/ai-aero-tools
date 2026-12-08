import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Regression tests for the fixes in issue #56.
// Each block pins the behaviour the patch used to force onto dist/.

const { mockSend } = vi.hoisted(() => ({ mockSend: vi.fn().mockResolvedValue({}) }));

vi.mock("@aws-sdk/client-dynamodb", () => ({
  DynamoDBClient: class FakeDynamoDBClient {},
}));
vi.mock("@aws-sdk/lib-dynamodb", () => {
  const cmd = class {
    input: any;
    constructor(input: any) {
      this.input = input;
    }
  };
  return {
    DynamoDBDocumentClient: { from: vi.fn().mockReturnValue({ send: mockSend }) },
    GetCommand: cmd,
    PutCommand: cmd,
    DeleteCommand: cmd,
    QueryCommand: cmd,
    UpdateCommand: cmd,
    ScanCommand: cmd,
  };
});

import { CHART_URLS } from "../../src/config/constants";
import { getWeatherData } from "../../src/utils/weather/aviation-weather";
import { getCached, setCache, invalidateCache } from "../../src/utils/cache";

describe("TAF request", () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } }),
      );
  });
  afterEach(() => fetchSpy.mockRestore());

  it("does not send the `hours` param the /taf endpoint rejects", async () => {
    await getWeatherData("LLBG");
    const urls = fetchSpy.mock.calls.map((c) => String(c[0]));
    const tafUrl = urls.find((u) => u.includes("/taf?"));
    expect(tafUrl).toBeDefined();
    expect(tafUrl).not.toMatch(/[?&]hours=/);
  });
});

describe("WAFC winds-aloft chart URLs", () => {
  const levels = CHART_URLS.WINDS_ALOFT as Record<string, Record<string, string>>;
  const expected: Record<string, number> = {
    FL050: 850,
    FL100: 700,
    FL140: 600,
    FL180: 500,
    FL240: 400,
    FL300: 300,
    FL340: 250,
    FL390: 200,
    FL450: 150,
    FL530: 100,
  };

  it("lists exactly the ten published levels", () => {
    expect(Object.keys(levels).sort()).toEqual(Object.keys(expected).sort());
  });

  it("maps each level to PWBE<hPa/10> for all four slots, without chartId", () => {
    for (const [fl, hpa] of Object.entries(expected)) {
      for (const slot of ["00", "06", "12", "18"]) {
        expect(levels[fl][slot]).toBe(
          `https://www.ippc.no/ippc/displaytif?chartName=PWBE${hpa / 10}&slotUtc=${slot}`,
        );
      }
    }
    expect(JSON.stringify(levels)).not.toContain("chartId");
  });
});

describe("AERO_CACHE_DISABLED", () => {
  beforeEach(() => {
    mockSend.mockReset();
    vi.stubEnv("AERO_CACHE_DISABLED", "true");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("skips DynamoDB entirely for reads, writes and invalidation", async () => {
    expect(await getCached("notams:LLBG")).toBeNull();
    await setCache("notams:LLBG", [1], 60_000);
    await invalidateCache("notams:LLBG");
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("uses the cache again when unset", async () => {
    vi.unstubAllEnvs();
    vi.stubEnv("AERO_CACHE_DYNAMODB_TABLE", "test-cache");
    mockSend.mockResolvedValueOnce({ Item: undefined });
    await getCached("notams:LLBG");
    expect(mockSend).toHaveBeenCalledTimes(1);
  });
});
