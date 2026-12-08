// Keeps the test suite offline: safeFetch resolves hostnames before fetching,
// so every DNS lookup returns a public documentation address (TEST-NET-3).
// Test files that need other answers mock "node:dns/promises" themselves.
import { vi } from "vitest";

vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(async () => [{ address: "203.0.113.10", family: 4 }]),
}));
