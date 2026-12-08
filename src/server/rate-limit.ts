// Fixed-window request counter per client key (usually the client IP).

const WINDOW_MS = 60_000;

export interface RateLimiter {
  /** Counts a request; false when the client is over its limit for the current minute. */
  allow: (key: string, now?: number) => boolean;
  /** Seconds until the current window ends, for the Retry-After header. */
  retryAfterSeconds: (key: string, now?: number) => number;
}

export function createRateLimiter(limitPerMinute: number): RateLimiter {
  const windows = new Map<string, { start: number; count: number }>();

  const current = (key: string, now: number) => {
    const window = windows.get(key);
    if (window && now - window.start < WINDOW_MS) return window;
    if (windows.size > 10_000) windows.clear(); // bound memory under a flood of distinct IPs
    const fresh = { start: now, count: 0 };
    windows.set(key, fresh);
    return fresh;
  };

  return {
    allow: (key, now = Date.now()) => {
      if (limitPerMinute === 0) return true;
      const window = current(key, now);
      window.count += 1;
      return window.count <= limitPerMinute;
    },
    retryAfterSeconds: (key, now = Date.now()) => {
      const window = windows.get(key);
      return window ? Math.max(1, Math.ceil((window.start + WINDOW_MS - now) / 1000)) : 1;
    },
  };
}
