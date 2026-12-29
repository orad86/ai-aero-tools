import { EventEmitter } from "node:events";
import { request } from "node:https";
import { connect } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { quickConnectGet } from "../../src/utils/quick-connect";

vi.mock("node:net", async (original) => ({
  ...(await original<typeof import("node:net")>()),
  connect: vi.fn(),
}));
vi.mock("node:https", async (original) => ({
  ...(await original<typeof import("node:https")>()),
  request: vi.fn(),
}));

/** A socket that connects at once, or never answers. */
function fakeSocket(connects: boolean) {
  const socket = Object.assign(new EventEmitter(), {
    destroy: (error: Error) => socket.emit("error", error),
  });
  if (connects) queueMicrotask(() => socket.emit("connect"));
  return socket;
}

const stubConnections = (...connects: boolean[]) => {
  for (const connected of connects)
    vi.mocked(connect).mockImplementationOnce((() => fakeSocket(connected)) as never);
};

/** Answers every request with `status` and a two-chunk body. */
const stubAnswer = (status: number, headers: Record<string, string> = {}) =>
  vi.mocked(request).mockImplementation((() => {
    const outgoing = Object.assign(new EventEmitter(), {
      end: () => {
        const incoming = Object.assign(new EventEmitter(), { statusCode: status, headers });
        outgoing.emit("response", incoming);
        incoming.emit("data", Buffer.from("station,"));
        incoming.emit("data", Buffer.from("valid"));
        incoming.emit("end");
      },
    });
    return outgoing;
  }) as never);

const get = () => quickConnectGet("https://example.org/data?x=1", { headers: {}, timeoutMs: 1000 });

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(connect).mockReset();
  vi.mocked(request).mockReset();
});
afterEach(() => vi.useRealTimers());

describe("quickConnectGet", () => {
  it("opens a new connection when one gets no answer, and sends the request once", async () => {
    stubConnections(false, false, true);
    stubAnswer(200);
    const response = get();
    await vi.runAllTimersAsync();
    expect(await (await response).text()).toBe("station,valid");
    expect(connect).toHaveBeenCalledTimes(3);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("gives up after 8 attempts, within 20 seconds, without a request", async () => {
    stubConnections(...Array<boolean>(8).fill(false));
    const startedAt = Date.now();
    const outcome = get().catch((error: Error) => ({ error, elapsedMs: Date.now() - startedAt }));
    await vi.runAllTimersAsync();
    const { error, elapsedMs } = (await outcome) as { error: Error; elapsedMs: number };
    expect(error.message).toBe("no connection in 8 attempts (no answer within 2 s)");
    expect(elapsedMs).toBeLessThanOrEqual(20_000);
    expect(request).not.toHaveBeenCalled();
  });

  it("passes on an error status and its Retry-After", async () => {
    stubConnections(true);
    stubAnswer(503, { "retry-after": "3" });
    const response = await get();
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("3");
  });
});
