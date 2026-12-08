// Stubs global fetch: the first route whose key occurs in the URL picks the reply.
// A reply is a JSON body with a status, raw bytes, an Error (rejects), or a function of the URL.

import { vi } from "vitest";

export type StubReply =
  | { status: number; body?: unknown; bytes?: Buffer; contentType?: string }
  | Error
  | ((url: string) => StubReply);

function toResponse(reply: Exclude<StubReply, Error | ((url: string) => StubReply)>): Response {
  if (reply.bytes) {
    return new Response(new Uint8Array(reply.bytes), {
      status: reply.status,
      headers: { "content-type": reply.contentType ?? "application/octet-stream" },
    });
  }
  if (reply.status === 204) return new Response(null, { status: 204 });
  return new Response(JSON.stringify(reply.body ?? null), {
    status: reply.status,
    headers: { "content-type": "application/json" },
  });
}

/** Returns the list of requested URLs. Unrouted URLs get HTTP 404. */
export function stubFetch(routes: Record<string, StubReply>): string[] {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      calls.push(url);
      const key = Object.keys(routes).find((fragment) => url.includes(fragment));
      let reply: StubReply = key ? (routes[key] as StubReply) : { status: 404 };
      while (typeof reply === "function") reply = reply(url);
      if (reply instanceof Error) return Promise.reject(reply);
      return Promise.resolve(toResponse(reply));
    }),
  );
  return calls;
}
