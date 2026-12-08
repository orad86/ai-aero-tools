// Downloads an allowlisted chart image and turns it into a data URL. The image type is read from the
// file's signature, not the Content-Type header (ippc.no labels its PNG charts image/tiff).

import { safeFetchBuffer } from "../safe-fetch";

/**
 * The only hosts charts may be fetched from: Avinor's ippc.no (WAFC wind charts), the Icelandic Met
 * Office's vedur.is and NOAA's aviationweather.gov (SIGWX charts). Anything else is skipped, never fetched.
 */
export const CHART_ALLOWED_DOMAINS = ["ippc.no", "vedur.is", "aviationweather.gov"];
const FETCH_TIMEOUT_MS = 30_000;
const MAX_BYTES = 15 * 1024 * 1024;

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

const SIGNATURES: readonly { mime: string; bytes: readonly number[]; offset?: number }[] = [
  { mime: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47] },
  { mime: "image/gif", bytes: [0x47, 0x49, 0x46, 0x38] },
  { mime: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
  { mime: "image/webp", bytes: [0x57, 0x45, 0x42, 0x50], offset: 8 },
];

/** Browser-displayable image type from the first bytes, or null (e.g. TIFF, HTML error page). */
export function sniffImageType(buffer: Buffer): string | null {
  const match = SIGNATURES.find(({ bytes, offset = 0 }) =>
    bytes.every((byte, index) => buffer[offset + index] === byte),
  );
  return match?.mime ?? null;
}

export type ChartImage =
  | {
      isEmbedded: true;
      src: string;
      /** The server's Last-Modified time (ISO-8601), or null when it sends none. */
      lastModifiedUtc: string | null;
    }
  | { isEmbedded: false; reason: string };

function toIso(httpDate: string | null): string | null {
  if (!httpDate) return null;
  const time = Date.parse(httpDate);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/** The chart as a data URL, or the reason it could not be embedded. */
export async function fetchChartImage(url: string): Promise<ChartImage> {
  try {
    const { buffer, lastModified } = await safeFetchBuffer(url, {
      timeoutMs: FETCH_TIMEOUT_MS,
      maxResponseBytes: MAX_BYTES,
      allowedDomains: CHART_ALLOWED_DOMAINS,
    });
    const mime = sniffImageType(buffer);
    if (!mime)
      return { isEmbedded: false, reason: "the URL did not return a PNG, GIF, JPEG or WebP image" };
    return {
      isEmbedded: true,
      src: `data:${mime};base64,${buffer.toString("base64")}`,
      lastModifiedUtc: toIso(lastModified),
    };
  } catch (error) {
    return { isEmbedded: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
