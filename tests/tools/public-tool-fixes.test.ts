import { describe, it, expect, vi, beforeAll } from "vitest";
import { loadAirwayGraph } from "../../src/data/loaders";

// Load the 11 MB airway graph once, outside any single test's timeout.
beforeAll(() => loadAirwayGraph(), 60_000);

// Behaviour of the public tools fixed after the live smoke test (#61).
// Network edges are mocked; bundled data (airports, airway graph) is real.

vi.mock("@aws-sdk/client-dynamodb", () => ({ DynamoDBClient: class {} }));
vi.mock("@aws-sdk/lib-dynamodb", () => ({
  DynamoDBDocumentClient: { from: vi.fn().mockReturnValue({ send: vi.fn() }) },
  GetCommand: class {},
  PutCommand: class {},
  QueryCommand: class {},
  UpdateCommand: class {},
  DeleteCommand: class {},
  ScanCommand: class {},
}));

import {
  getBundledAirway,
  getBundledAirwayLeg,
} from "../../src/tools/navigation/graph/bundled-airways";

describe("bundled airway graph", () => {
  it("returns an airway leg in flying order, in either direction", () => {
    const fixes = getBundledAirway("UL53")!.sections[0].map((s) => s.identifier);
    const [a, , c] = fixes;
    expect(getBundledAirwayLeg("UL53", a!, c!).map((s) => s.identifier)).toEqual(fixes.slice(1, 3));
    expect(getBundledAirwayLeg("UL53", c!, a!).map((s) => s.identifier)).toEqual([
      fixes[1],
      fixes[0],
    ]);
  });
});
