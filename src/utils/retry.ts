// One more try for a request that failed in passing: a dropped connection, a timeout, or a server that is
// briefly busy. Lasting failures (404, bad arguments, unreadable data) are thrown at once.

const RETRY_STATUSES = new Set([429, 502, 503, 504]);
const DEFAULT_RETRY_MS = 1_000;
const MAX_RETRY_MS = 5_000;
/** A request that took longer than this to fail is not repeated: the caller has waited enough. */
const MAX_ELAPSED_MS = 20_000;

/** A response with an error status. */
export class HttpStatusError extends Error {
  readonly status: number;
  /** The server's Retry-After, in ms; null when it sent none in seconds. */
  readonly retryAfterMs: number | null;

  constructor(message: string, response: Response) {
    super(message);
    this.name = "HttpStatusError";
    this.status = response.status;
    const seconds = Number(response.headers.get("retry-after"));
    this.retryAfterMs = seconds > 0 ? seconds * 1000 : null;
  }
}

/** fetch() throws a TypeError when the connection fails, and a TimeoutError from AbortSignal.timeout. */
function isTransient(error: unknown): boolean {
  if (error instanceof HttpStatusError) return RETRY_STATUSES.has(error.status);
  return error instanceof TypeError || (error instanceof Error && error.name === "TimeoutError");
}

/**
 * Runs `request`, and once more when it fails in passing: after Retry-After (at most 5 s), or 1 s.
 * `request` must create its own timeout signal, so that the second try gets a new one.
 */
export async function withRetry<Result>(request: () => Promise<Result>): Promise<Result> {
  const startedAt = Date.now();
  try {
    return await request();
  } catch (error) {
    if (!isTransient(error) || Date.now() - startedAt > MAX_ELAPSED_MS) throw error;
    const retryAfterMs = error instanceof HttpStatusError ? error.retryAfterMs : null;
    const delayMs = Math.min(retryAfterMs ?? DEFAULT_RETRY_MS, MAX_RETRY_MS);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return request();
  }
}
