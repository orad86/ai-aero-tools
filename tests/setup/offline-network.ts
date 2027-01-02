// A test that reaches a live service fails: its result would depend on that service answering.
// Stub fetch, or serve a response captured from the real one (see tests/bench/cases.test.ts).

import { afterAll, afterEach } from "vitest";

import { installNetworkGuard, takeNetworkAttempts } from "../helpers/network-guard";

installNetworkGuard();

function assertOffline(): void {
  const attempts = takeNetworkAttempts();
  if (attempts.length > 0) throw new Error(`Reached the network: ${attempts.join(", ")}`);
}

afterEach(assertOffline);
// For requests made while a file was loading, in beforeAll, or after its last test.
afterAll(assertOffline);
