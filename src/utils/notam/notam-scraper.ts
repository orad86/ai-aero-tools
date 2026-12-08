import { parseNotamGeo, type NotamGeo } from "./notam-parser";
import { logger } from "../logger";
import { LRUCache } from "../lru-cache";
import { safeFetch } from "../safe-fetch";
import { USER_AGENT } from "../user-agent";

// NOTAM scraper for notams.online.
// Endpoint: GET /api/notams.php?location=ICAO
// Body:     base64( xor( JSON.stringify(payload), KEY ) )  — see app.js on the site.

export interface ScrapedNotam {
  id: string;
  type: string;
  /**
   * Effective start. ISO-8601 UTC when known. May be the literal `"PERM"`
   * (permanent) or `"EST"` (estimated) when the source ICAO message uses
   * those NOTAM sentinels in place of a timestamp. Empty string if unknown.
   */
  effectiveStart: string;
  /** See effectiveStart — same encoding rules. */
  effectiveEnd: string;
  text: string;
  category: string;
  /** Position, radius, polygon and altitude bounds parsed from the Q-line and E) text (null when absent). */
  geo: NotamGeo | null;
}

interface NotamsOnlineEntry {
  id?: string;
  number?: string;
  location?: string;
  text?: string;
  icaoMessage?: string;
  traditionalMessage?: string;
  startDate?: string;
  endDate?: string;
  type?: string;
}

interface NotamsOnlinePayload {
  success?: boolean;
  error?: boolean;
  message?: string;
  location?: string;
  count?: number;
  totalCount?: number;
  notams?: NotamsOnlineEntry[];
}

const NOTAMS_ONLINE_KEY = "NotamViewer@1.0.0-OZ_2026!#";
const NOTAMS_ONLINE_TIMEOUT_MS = 15_000;
const NOTAMS_ONLINE_MAX_BYTES = 4 * 1024 * 1024; // 4 MB — observed payloads are <100 KB

// Be a polite client: reuse recent answers and never send more than one
// request per second to notams.online, however many callers we have.
const NOTAM_CACHE_TTL_MS = 10 * 60 * 1000;
const NOTAM_CACHE_MAX_ENTRIES = 500;
const MIN_REQUEST_INTERVAL_MS = 1_000;

const notamCache = new LRUCache<string, ScrapedNotam[]>(
  NOTAM_CACHE_MAX_ENTRIES,
  NOTAM_CACHE_TTL_MS,
);
let nextRequestAllowedAt = 0;

/** Wait until at least MIN_REQUEST_INTERVAL_MS has passed since the last request. */
async function waitForRequestSlot(): Promise<void> {
  const now = Date.now();
  const startAt = Math.max(now, nextRequestAllowedAt);
  nextRequestAllowedAt = startAt + MIN_REQUEST_INTERVAL_MS;
  if (startAt > now) {
    await new Promise((resolve) => setTimeout(resolve, startAt - now));
  }
}

/** Clear cached NOTAMs and the rate limiter. For tests. */
export function clearNotamScraperState(): void {
  notamCache.clear();
  nextRequestAllowedAt = 0;
}

function xorDecode(data: string, key: string): string {
  let out = "";
  for (let i = 0; i < data.length; i++) {
    out += String.fromCharCode(data.charCodeAt(i) ^ key.charCodeAt(i % key.length));
  }
  return out;
}

/**
 * Decode a notams.online API body (base64 → XOR → JSON).
 * Exported for unit testing — no I/O.
 */
export function decodeNotamsOnlinePayload(encoded: string): NotamsOnlinePayload {
  const trimmed = encoded.trim();
  if (!trimmed) {
    throw new Error("notams.online returned an empty body");
  }
  // `binary`/`latin1` is the byte-preserving encoding that matches what the
  // browser's atob() yields — required for the XOR to line up byte-for-byte.
  const raw = Buffer.from(trimmed, "base64").toString("binary");
  const jsonString = xorDecode(raw, NOTAMS_ONLINE_KEY);
  let payload: NotamsOnlinePayload;
  try {
    payload = JSON.parse(jsonString);
  } catch (e) {
    throw new Error(
      `Failed to JSON-parse decoded notams.online body — likely a key/format change at the source: ${
        e instanceof Error ? e.message : String(e)
      }`,
    );
  }
  if (payload.error) {
    throw new Error(payload.message || "notams.online returned an error");
  }
  if (payload.success !== true) {
    throw new Error(
      `notams.online payload missing success=true (got success=${String(payload.success)})`,
    );
  }
  return payload;
}

/** Convert a notams.online entry into the internal ScrapedNotam shape. */
export function toScrapedNotam(entry: NotamsOnlineEntry): ScrapedNotam {
  const text = entry.icaoMessage || entry.text || entry.traditionalMessage || "";
  const id = (entry.id || entry.number || "").trim();
  return {
    id,
    type: entry.type || (id ? id.charAt(0) : ""),
    effectiveStart: parseNotamDate(entry.startDate, text, "B"),
    effectiveEnd: parseNotamDate(entry.endDate, text, "C"),
    text,
    category: determineCategory(text),
    geo: parseNotamGeo(text),
  };
}

/**
 * Fetch and decode NOTAMs from notams.online.
 *
 * (Function name kept for backward compatibility with existing imports; the
 * source is now notams.online, not bigorre.org.)
 */
export async function scrapeNotamsFromBigorre(icao: string): Promise<ScrapedNotam[]> {
  const cacheKey = icao.toUpperCase();
  const cached = notamCache.get(cacheKey);
  if (cached) return cached;

  const url = `https://notams.online/api/notams.php?location=${encodeURIComponent(cacheKey)}`;
  await waitForRequestSlot();

  let response: Response;
  try {
    response = await safeFetch(url, {
      timeoutMs: NOTAMS_ONLINE_TIMEOUT_MS,
      maxResponseBytes: NOTAMS_ONLINE_MAX_BYTES,
      allowedDomains: ["notams.online"],
      fetchOptions: {
        headers: { "User-Agent": USER_AGENT, Accept: "*/*" },
      },
    });
  } catch (error) {
    logger.error(
      "notams.online fetch failed",
      { module: "notam-scraper", icao, event: "scrape_fetch_failed" },
      error,
    );
    throw error;
  }

  if (!response.ok) {
    const err = new Error(`HTTP ${response.status}`);
    logger.warn("notams.online returned non-OK", {
      module: "notam-scraper",
      icao,
      status: response.status,
      event: "scrape_http_error",
    });
    throw err;
  }

  const encoded = await response.text();

  let payload: NotamsOnlinePayload;
  try {
    payload = decodeNotamsOnlinePayload(encoded);
  } catch (error) {
    // Stable event code so this is alertable when notams.online rotates the key.
    logger.error(
      "notams.online decode failed — vendor key/format may have changed",
      { module: "notam-scraper", icao, event: "scrape_decode_failed" },
      error,
    );
    throw error;
  }

  const notams = (payload.notams || []).map(toScrapedNotam);
  notamCache.set(cacheKey, notams);
  return notams;
}

/**
 * Parses dates returned by notams.online. Prefer the unambiguous Q-line/B)/C)
 * values from the ICAO message (YYMMDDHHMM); fall back to the displayed
 * MM/DD/YYYY HHMM string. Returns `"PERM"`/`"EST"` literals when the source
 * uses those sentinels — see ScrapedNotam JSDoc.
 */
function parseNotamDate(
  displayDate: string | undefined,
  icaoText: string,
  field: "B" | "C",
): string {
  const fromIcao = extractIcaoDateField(icaoText, field);
  if (fromIcao) return fromIcao;
  if (!displayDate) return "";
  const m = displayDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{2})(\d{2})/);
  if (!m) return displayDate;
  const [, mm, dd, yyyy, hh, mi] = m;
  return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}T${hh}:${mi}:00Z`;
}

function extractIcaoDateField(text: string, field: "B" | "C"): string {
  if (!text) return "";
  // Match e.g. "B) 2605060900" or "C) 2605061200" or "C) PERM"
  const re = new RegExp(`\\b${field}\\)\\s*([0-9]{10}|PERM|EST)\\b`, "i");
  const m = text.match(re);
  if (!m) return "";
  const v = m[1].toUpperCase();
  if (v === "PERM" || v === "EST") return v;
  const yy = v.slice(0, 2);
  const mm = v.slice(2, 4);
  const dd = v.slice(4, 6);
  const hh = v.slice(6, 8);
  const mi = v.slice(8, 10);
  return `20${yy}-${mm}-${dd}T${hh}:${mi}:00Z`;
}

function determineCategory(text: string): string {
  const lowerText = text.toLowerCase();

  if (lowerText.includes("rwy") || lowerText.includes("runway")) {
    return "runway";
  }
  if (lowerText.includes("closed") || lowerText.includes("clsd")) {
    return "closure";
  }
  if (lowerText.includes("crane") || lowerText.includes("obstacle")) {
    return "obstacle";
  }
  if (lowerText.includes("navaid") || lowerText.includes("vor") || lowerText.includes("ils")) {
    return "navaid";
  }
  if (lowerText.includes("apn") || lowerText.includes("stand") || lowerText.includes("parking")) {
    return "apron";
  }
  if (lowerText.includes("light") || lowerText.includes("lighting")) {
    return "lighting";
  }

  return "other";
}
