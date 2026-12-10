import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { createTokenStore, parseTokenHashes, sha256 } from "../../src/server/token-store";

const hex = (token: string) => sha256(token).toString("hex");
const DANA = "dana-token-0123456789abcdef"; // gitleaks:allow (test token)
const EREZ = "erez-token-0123456789abcdef"; // gitleaks:allow (test token)

let dir: string | undefined;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

function hashesFile(content: string): string {
  dir = mkdtempSync(join(tmpdir(), "aero-tokens-"));
  const path = join(dir, "token-hashes.json");
  writeFileSync(path, content);
  return path;
}

/** Rewrites the file with a later modification time, as a refresh would. */
function rewrite(path: string, content: string, secondsLater: number) {
  writeFileSync(path, content);
  const later = new Date(Date.now() + secondsLater * 1000);
  utimesSync(path, later, later);
}

describe("parseTokenHashes", () => {
  it("reads labels and SHA-256 hashes, in either case", () => {
    const entries = parseTokenHashes(
      JSON.stringify({ dana: hex(DANA), "erez.k": hex(EREZ).toUpperCase() }),
      "test",
    );
    expect(entries.map((entry) => entry.label)).toEqual(["dana", "erez.k"]);
  });

  it("names the problem: bad JSON, not an object, bad label, bad hash", () => {
    expect(() => parseTokenHashes("{", "f")).toThrow(/f is not valid JSON/);
    expect(() => parseTokenHashes("[]", "f")).toThrow(/must be a JSON object/);
    expect(() => parseTokenHashes(JSON.stringify({ "bad label": hex(DANA) }), "f")).toThrow(
      /label "bad label"/,
    );
    expect(() => parseTokenHashes(JSON.stringify({ dana: "abc" }), "f")).toThrow(
      /hash for "dana" must be 64 hex/,
    );
    expect(() => parseTokenHashes(JSON.stringify({ dana: DANA }), "f")).toThrow(/64 hex/);
  });
});

describe("createTokenStore", () => {
  it("labels the single AERO_MCP_AUTH_TOKEN 'default'", () => {
    const store = createTokenStore({ authToken: DANA, tokenHashesFile: null });
    expect(store.verify(DANA)).toBe("default");
    expect(store.verify("wrong")).toBeNull();
    expect(store.verify("")).toBeNull();
  });

  it("returns the label of the matching hash, and accepts both sources together", () => {
    const path = hashesFile(JSON.stringify({ dana: hex(DANA) }));
    const store = createTokenStore({ authToken: EREZ, tokenHashesFile: path });
    expect(store.verify(DANA)).toBe("dana");
    expect(store.verify(EREZ)).toBe("default");
    expect(store.verify(hex(DANA))).toBeNull(); // the stored hash is not itself a token
  });

  it("picks up added and revoked callers when the file changes, without a restart", () => {
    const path = hashesFile(JSON.stringify({ dana: hex(DANA) }));
    const store = createTokenStore({ authToken: null, tokenHashesFile: path });
    expect(store.verify(EREZ)).toBeNull();

    rewrite(path, JSON.stringify({ dana: hex(DANA), erez: hex(EREZ) }), 10);
    expect(store.verify(EREZ)).toBe("erez");

    rewrite(path, JSON.stringify({ erez: hex(EREZ) }), 20);
    expect(store.verify(DANA)).toBeNull();
    expect(store.verify(EREZ)).toBe("erez");
  });

  it("keeps the last good list when a reload finds a broken file", () => {
    const path = hashesFile(JSON.stringify({ dana: hex(DANA) }));
    const store = createTokenStore({ authToken: null, tokenHashesFile: path });
    rewrite(path, "{ broken", 10);
    expect(store.verify(DANA)).toBe("dana");
    rmSync(path);
    expect(store.verify(DANA)).toBe("dana");
  });

  it("refuses to start on a missing or invalid file", () => {
    expect(() =>
      createTokenStore({ authToken: null, tokenHashesFile: "/nonexistent/hashes.json" }),
    ).toThrow(/ENOENT/);
    const path = hashesFile("not json");
    expect(() => createTokenStore({ authToken: null, tokenHashesFile: path })).toThrow(
      /not valid JSON/,
    );
  });
});
