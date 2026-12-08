/**
 * Optional DynamoDB-backed cache for external API responses (NOTAMs), shared across
 * processes and serverless instances. DynamoDB TTL expires old entries.
 *
 * Off unless a table is named: set `AERO_CACHE_DYNAMODB_TABLE` (legacy: `DYNAMODB_CACHE_TABLE`)
 * or call `setCacheTable()`. `AERO_CACHE_DISABLED=true` turns it off regardless.
 * The AWS SDK is loaded only once the cache is in use.
 */

import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { AWS_DEFAULTS } from "../config/constants";
import { logger } from "./logger";

let configuredTable: string | undefined;
let docClientPromise: Promise<DynamoDBDocumentClient> | undefined;
let libPromise: Promise<typeof import("@aws-sdk/lib-dynamodb")> | undefined;

// Warn once per process when the table is missing; the cache then falls through.
let cacheUnavailableWarned = false;

/** Names the cache table in code, for deployments that do not use the environment variable. */
export function setCacheTable(tableName: string | undefined): void {
  configuredTable = tableName || undefined;
}

/** The cache table in use, or undefined when the cache is off. Read per call so tests and apps can change it at runtime. */
export function cacheTableName(): string | undefined {
  if (isCacheDisabled()) return undefined;
  return (
    process.env.AERO_CACHE_DYNAMODB_TABLE || process.env.DYNAMODB_CACHE_TABLE || configuredTable
  );
}

/** `AERO_CACHE_DISABLED=true` skips the cache entirely: no reads, no writes, no network call. */
export function isCacheDisabled(): boolean {
  return process.env.AERO_CACHE_DISABLED === "true";
}

function loadLib() {
  libPromise ??= import("@aws-sdk/lib-dynamodb");
  return libPromise;
}

function getDocClient(): Promise<DynamoDBDocumentClient> {
  docClientPromise ??= (async () => {
    const [{ DynamoDBClient }, { DynamoDBDocumentClient }] = await Promise.all([
      import("@aws-sdk/client-dynamodb"),
      loadLib(),
    ]);
    const client = new DynamoDBClient({ region: process.env.AWS_REGION || AWS_DEFAULTS.REGION });
    return DynamoDBDocumentClient.from(client);
  })();
  return docClientPromise;
}

function isMissingTable(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === "ResourceNotFoundException";
}

/** Cached data, or null on a miss, an expired entry, or when the cache is off. */
export async function getCached<T>(cacheKey: string): Promise<T | null> {
  const tableName = cacheTableName();
  if (!tableName) return null;
  try {
    const [docClient, { GetCommand }] = await Promise.all([getDocClient(), loadLib()]);
    const result = await docClient.send(
      new GetCommand({ TableName: tableName, Key: { cacheKey } }),
    );
    if (!result.Item) return null;

    // DynamoDB TTL deletion can lag, so check expiry here too.
    const now = Math.floor(Date.now() / 1000);
    if (result.Item.expiresAt && result.Item.expiresAt < now) return null;

    return result.Item.data as T;
  } catch (error) {
    if (isMissingTable(error)) {
      if (!cacheUnavailableWarned) {
        cacheUnavailableWarned = true;
        logger.warn(
          `DynamoDB cache table "${tableName}" not found; running without the persistent cache. Create the table or unset AERO_CACHE_DYNAMODB_TABLE. (Shown once per process.)`,
          { module: "cache" },
        );
      }
      return null;
    }
    logger.warn("Cache operation failed, falling through", { module: "cache" }, error);
    return null;
  }
}

/** Stores data with a TTL. Failures are logged and never reach the caller. */
export async function setCache<T>(
  cacheKey: string,
  data: T,
  ttlMs: number,
  metadata?: { dataType?: string; icaoCode?: string },
): Promise<void> {
  const tableName = cacheTableName();
  if (!tableName) return;
  try {
    const [docClient, { PutCommand }] = await Promise.all([getDocClient(), loadLib()]);
    const ttlSeconds = Math.floor(ttlMs / 1000);
    const now = new Date();
    await docClient.send(
      new PutCommand({
        TableName: tableName,
        Item: {
          cacheKey,
          data,
          dataType: metadata?.dataType || cacheKey.split(":")[0],
          icaoCode: metadata?.icaoCode || cacheKey.split(":")[1] || "",
          cachedAt: now.toISOString(),
          expiresAt: Math.floor(now.getTime() / 1000) + ttlSeconds,
          ttlSeconds,
        },
      }),
    );
  } catch (error) {
    if (isMissingTable(error)) return; // already warned on the read path
    logger.warn("Cache write failed", { module: "cache" }, error);
  }
}

/** Deletes one cache entry. */
export async function invalidateCache(cacheKey: string): Promise<void> {
  const tableName = cacheTableName();
  if (!tableName) return;
  try {
    const [docClient, { DeleteCommand }] = await Promise.all([getDocClient(), loadLib()]);
    await docClient.send(new DeleteCommand({ TableName: tableName, Key: { cacheKey } }));
  } catch (error) {
    logger.warn("Cache invalidation failed", { module: "cache" }, error);
  }
}
