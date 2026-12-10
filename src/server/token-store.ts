// Bearer tokens the HTTP server accepts: the single AERO_MCP_AUTH_TOKEN, and/or a file of
// per-caller SHA-256 hashes (AERO_MCP_TOKEN_HASHES_FILE) that is re-read whenever it changes,
// so callers can be added or revoked without a restart.

import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync, statSync } from "node:fs";

import { logger } from "../utils/logger";

/** Label logged for callers of the single AERO_MCP_AUTH_TOKEN. */
export const DEFAULT_TOKEN_LABEL = "default";

const LABEL = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;

interface Entry {
  label: string;
  hash: Buffer;
}

export interface TokenStore {
  /** The caller's label when the token matches an entry, otherwise null. Constant time per entry. */
  verify: (presented: string) => string | null;
}

export const sha256 = (value: string): Buffer => createHash("sha256").update(value).digest();

/** Parses `{ "<label>": "<sha256 hex>", ... }`. Throws with the offending key on bad input. */
export function parseTokenHashes(text: string, source: string): Entry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${source} is not valid JSON. Expected {"<label>": "<sha256 hex>", ...}.`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${source} must be a JSON object of {"<label>": "<sha256 hex>"}.`);
  }
  return Object.entries(parsed).map(([label, hash]) => {
    if (!LABEL.test(label)) {
      throw new Error(`${source}: label "${label}" must be 1-64 letters, digits, ".", "_" or "-".`);
    }
    if (typeof hash !== "string" || !SHA256_HEX.test(hash.toLowerCase())) {
      throw new Error(`${source}: the hash for "${label}" must be 64 hex characters (SHA-256).`);
    }
    return { label, hash: Buffer.from(hash.toLowerCase(), "hex") };
  });
}

/** Watches a hashes file by modification time and size; keeps the last good list if a reload fails. */
function fileEntries(path: string): () => Entry[] {
  const signature = () => {
    const stat = statSync(path);
    return `${String(stat.mtimeMs)}:${String(stat.size)}`;
  };
  let loadedAt = signature();
  let entries = parseTokenHashes(readFileSync(path, "utf8"), path);
  return () => {
    try {
      const current = signature();
      if (current !== loadedAt) {
        entries = parseTokenHashes(readFileSync(path, "utf8"), path);
        loadedAt = current;
        logger.info("mcp.tokens.reloaded", { module: "mcp-http", callers: entries.length });
      }
    } catch (error) {
      logger.error("mcp.tokens.reload_failed", { module: "mcp-http", path }, error);
    }
    return entries;
  };
}

/** Throws at startup when the hashes file is missing or invalid. */
export function createTokenStore(options: {
  authToken: string | null;
  tokenHashesFile: string | null;
}): TokenStore {
  const fixed: Entry[] =
    options.authToken === null
      ? []
      : [{ label: DEFAULT_TOKEN_LABEL, hash: sha256(options.authToken) }];
  const fromFile =
    options.tokenHashesFile === null ? () => [] : fileEntries(options.tokenHashesFile);
  return {
    verify: (presented) => {
      const digest = sha256(presented);
      let match: string | null = null;
      for (const entry of [...fixed, ...fromFile()]) {
        // Compare every entry, so timing does not reveal which one matched.
        if (timingSafeEqual(digest, entry.hash) && match === null) match = entry.label;
      }
      return match;
    },
  };
}
