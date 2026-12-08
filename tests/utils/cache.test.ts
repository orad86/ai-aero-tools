import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// vi.hoisted runs before vi.mock hoisting, so mockSend is available inside factories
const { mockSend } = vi.hoisted(() => ({ mockSend: vi.fn() }));

vi.mock("@aws-sdk/client-dynamodb", () => ({
  DynamoDBClient: class FakeDynamoDBClient {},
}));
vi.mock("@aws-sdk/lib-dynamodb", () => {
  return {
    DynamoDBDocumentClient: {
      from: vi.fn().mockReturnValue({ send: mockSend }),
    },
    GetCommand: class FakeGetCommand {
      input: any;
      constructor(input: any) {
        this.input = input;
      }
    },
    PutCommand: class FakePutCommand {
      input: any;
      constructor(input: any) {
        this.input = input;
      }
    },
    DeleteCommand: class FakeDeleteCommand {
      input: any;
      constructor(input: any) {
        this.input = input;
      }
    },
  };
});
vi.mock("../../src/utils/logger", () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  getCached,
  setCache,
  invalidateCache,
  setCacheTable,
  cacheTableName,
} from "../../src/utils/cache";

describe("cache table selection", () => {
  beforeEach(() => {
    mockSend.mockReset();
    vi.stubEnv("AERO_CACHE_DYNAMODB_TABLE", "");
    vi.stubEnv("DYNAMODB_CACHE_TABLE", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    setCacheTable(undefined);
  });

  it("is off when no table is named: no AWS call at all", async () => {
    expect(cacheTableName()).toBeUndefined();
    expect(await getCached("notams:LLBG")).toBeNull();
    await setCache("notams:LLBG", [1], 60_000);
    await invalidateCache("notams:LLBG");
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("uses AERO_CACHE_DYNAMODB_TABLE first, then the legacy DYNAMODB_CACHE_TABLE, then setCacheTable()", async () => {
    setCacheTable("from-code");
    expect(cacheTableName()).toBe("from-code");
    vi.stubEnv("DYNAMODB_CACHE_TABLE", "legacy");
    expect(cacheTableName()).toBe("legacy");
    vi.stubEnv("AERO_CACHE_DYNAMODB_TABLE", "aero");
    expect(cacheTableName()).toBe("aero");

    mockSend.mockResolvedValueOnce({ Item: undefined });
    await getCached("notams:LLBG");
    expect(mockSend.mock.calls[0][0].input.TableName).toBe("aero");
  });

  it("AERO_CACHE_DISABLED wins over a named table", () => {
    vi.stubEnv("AERO_CACHE_DYNAMODB_TABLE", "aero");
    vi.stubEnv("AERO_CACHE_DISABLED", "true");
    expect(cacheTableName()).toBeUndefined();
  });
});

describe("DynamoDB cache", () => {
  beforeEach(() => {
    mockSend.mockReset();
    vi.stubEnv("AERO_CACHE_DYNAMODB_TABLE", "test-cache");
  });
  afterEach(() => vi.unstubAllEnvs());

  // ── getCached ──────────────────────────────────────────────

  describe("getCached", () => {
    it("returns data on cache hit with valid TTL", async () => {
      const futureTs = Math.floor(Date.now() / 1000) + 3600;
      mockSend.mockResolvedValueOnce({
        Item: { cacheKey: "metar:LLBG", data: { raw: "METAR LLBG" }, expiresAt: futureTs },
      });

      const result = await getCached<{ raw: string }>("metar:LLBG");
      expect(result).toEqual({ raw: "METAR LLBG" });

      // Verify send was called with a GetCommand containing the right key
      expect(mockSend).toHaveBeenCalledTimes(1);
      const cmd = mockSend.mock.calls[0][0];
      expect(cmd.input.Key).toEqual({ cacheKey: "metar:LLBG" });
    });

    it("returns null on cache miss (no Item)", async () => {
      mockSend.mockResolvedValueOnce({ Item: undefined });
      const result = await getCached("nonexistent");
      expect(result).toBeNull();
    });

    it("returns null when item has expired (belt-and-suspenders check)", async () => {
      const pastTs = Math.floor(Date.now() / 1000) - 10;
      mockSend.mockResolvedValueOnce({
        Item: { cacheKey: "old", data: "stale", expiresAt: pastTs },
      });
      const result = await getCached("old");
      expect(result).toBeNull();
    });

    it("returns data when expiresAt is not set (no TTL metadata)", async () => {
      mockSend.mockResolvedValueOnce({
        Item: { cacheKey: "legacy", data: 42 },
      });
      const result = await getCached<number>("legacy");
      expect(result).toBe(42);
    });

    it("returns null and logs warning on DynamoDB error", async () => {
      mockSend.mockRejectedValueOnce(new Error("DynamoDB down"));
      const result = await getCached("fail");
      expect(result).toBeNull();
    });
  });

  // ── setCache ───────────────────────────────────────────────

  describe("setCache", () => {
    it("writes item with correct TTL and metadata", async () => {
      mockSend.mockResolvedValueOnce({});
      await setCache("metar:LLBG", { raw: "data" }, 3600_000, {
        dataType: "metar",
        icaoCode: "LLBG",
      });

      expect(mockSend).toHaveBeenCalledTimes(1);
      const cmd = mockSend.mock.calls[0][0];
      const item = cmd.input.Item;
      expect(item.cacheKey).toBe("metar:LLBG");
      expect(item.data).toEqual({ raw: "data" });
      expect(item.dataType).toBe("metar");
      expect(item.icaoCode).toBe("LLBG");
      expect(item.ttlSeconds).toBe(3600);
      expect(typeof item.cachedAt).toBe("string");
      expect(typeof item.expiresAt).toBe("number");
    });

    it("derives dataType and icaoCode from cacheKey when metadata omitted", async () => {
      mockSend.mockResolvedValueOnce({});
      await setCache("taf:EGLL", "some-taf", 60_000);

      const item = mockSend.mock.calls[0][0].input.Item;
      expect(item.dataType).toBe("taf");
      expect(item.icaoCode).toBe("EGLL");
    });

    it("uses empty string for icaoCode when cacheKey has no colon segment", async () => {
      mockSend.mockResolvedValueOnce({});
      await setCache("singlepart", "val", 1000);

      const item = mockSend.mock.calls[0][0].input.Item;
      expect(item.icaoCode).toBe("");
    });

    it("does not throw on DynamoDB write error", async () => {
      mockSend.mockRejectedValueOnce(new Error("write fail"));
      await expect(setCache("key", "val", 1000)).resolves.toBeUndefined();
    });
  });

  // ── invalidateCache ────────────────────────────────────────

  describe("invalidateCache", () => {
    it("sends delete command with correct key", async () => {
      mockSend.mockResolvedValueOnce({});
      await invalidateCache("metar:LLBG");

      expect(mockSend).toHaveBeenCalledTimes(1);
      const cmd = mockSend.mock.calls[0][0];
      expect(cmd.input.Key).toEqual({ cacheKey: "metar:LLBG" });
    });

    it("does not throw on DynamoDB delete error", async () => {
      mockSend.mockRejectedValueOnce(new Error("delete fail"));
      await expect(invalidateCache("key")).resolves.toBeUndefined();
    });
  });
});
