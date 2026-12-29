// Downloads an allowlisted chart image and turns it into a data URL. The image type is read from the
// file's signature, not the Content-Type header (ippc.no labels its PNG charts image/tiff).

import type { ImageMimeType } from "../../types/tool-output";
import { LRUCache } from "../lru-cache";
import { withRetry } from "../retry";
import { safeFetchBuffer } from "../safe-fetch";

/**
 * The only hosts charts may be fetched from: Avinor's ippc.no (WAFC wind charts), the Icelandic Met
 * Office's vedur.is and NOAA's aviationweather.gov (SIGWX charts). Anything else is skipped, never fetched.
 */
export const CHART_ALLOWED_DOMAINS = ["ippc.no", "vedur.is", "aviationweather.gov"];
const FETCH_TIMEOUT_MS = 30_000;
/** Largest chart accepted, bytes: base64 adds a third, and a hosted response must stay under 6 MB. */
export const MAX_CHART_BYTES = 4 * 1024 * 1024;
/**
 * Charts change every 6 hours and NOAA asks clients not to poll faster than that: a loaded chart is kept
 * for 10 minutes, at most 24 of them (about 0.2-0.6 MB each).
 */
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_ENTRIES = 24;
const cache = new LRUCache<string, ChartImage>(CACHE_ENTRIES, CACHE_TTL_MS);

/** Empties the chart cache (tests, or to force a fresh download). */
export function clearChartImageCache(): void {
  cache.clear();
}

/** True for https URLs on an allowed chart host or one of its subdomains. */
export function isAllowedChartUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  return (
    parsed.protocol === "https:" &&
    CHART_ALLOWED_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`))
  );
}

const SIGNATURES: readonly { mime: ImageMimeType; bytes: readonly number[]; offset?: number }[] = [
  { mime: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47] },
  { mime: "image/gif", bytes: [0x47, 0x49, 0x46, 0x38] },
  { mime: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
  { mime: "image/webp", bytes: [0x57, 0x45, 0x42, 0x50], offset: 8 },
];

/** Browser-displayable image type from the first bytes, or null (e.g. TIFF, HTML error page). */
export function sniffImageType(buffer: Buffer): ImageMimeType | null {
  const match = SIGNATURES.find(({ bytes, offset = 0 }) =>
    bytes.every((byte, index) => buffer[offset + index] === byte),
  );
  return match?.mime ?? null;
}

export type ChartImage =
  | {
      isEmbedded: true;
      /** The image as a data URL, for HTML. */
      src: string;
      mimeType: ImageMimeType;
      /** The image, base64 (no data: prefix), for image content blocks. */
      base64: string;
      byteLength: number;
      /** The server's Last-Modified time (ISO-8601), or null when it sends none. */
      lastModifiedUtc: string | null;
    }
  | { isEmbedded: false; reason: string };

function toIso(httpDate: string | null): string | null {
  if (!httpDate) return null;
  const time = Date.parse(httpDate);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

async function download(url: string): Promise<ChartImage> {
  try {
    const { buffer, lastModified } = await withRetry(() =>
      safeFetchBuffer(url, {
        timeoutMs: FETCH_TIMEOUT_MS,
        maxResponseBytes: MAX_CHART_BYTES,
        allowedDomains: CHART_ALLOWED_DOMAINS,
      }),
    );
    const mimeType = sniffImageType(buffer);
    if (!mimeType)
      return { isEmbedded: false, reason: "the URL did not return a PNG, GIF, JPEG or WebP image" };
    const base64 = buffer.toString("base64");
    return {
      isEmbedded: true,
      src: `data:${mimeType};base64,${base64}`,
      mimeType,
      base64,
      byteLength: buffer.length,
      lastModifiedUtc: toIso(lastModified),
    };
  } catch (error) {
    return { isEmbedded: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

/** The chart image, or the reason it could not be loaded. Loaded charts are cached for 10 minutes. */
export async function fetchChartImage(url: string): Promise<ChartImage> {
  const cached = cache.get(url);
  if (cached) return cached;
  const image = await download(url);
  if (image.isEmbedded) cache.set(url, image);
  return image;
}
