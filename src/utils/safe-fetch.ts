// Safe fetch wrapper: blocks requests to private/internal addresses (SSRF),
// re-checks every redirect hop, enforces a timeout and caps the response size.

import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

import { HttpStatusError } from "./retry";

export interface SafeFetchOptions {
  /** Timeout for the whole request, including redirects (default: 30000 ms). */
  timeoutMs?: number;
  /** Maximum response size in bytes (default: 50 MB). */
  maxResponseBytes?: number;
  /** Allow private/reserved addresses, e.g. for local development (default: false). */
  allowPrivateIPs?: boolean;
  /** If set, only these domains (and their subdomains) may be fetched, on every hop. */
  allowedDomains?: string[];
  /** Extra fetch options (headers, method, ...). `redirect` is always handled here. */
  fetchOptions?: RequestInit;
}

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_RESPONSE_BYTES = 50 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/** Address ranges that must never be fetched: private, loopback, link-local, reserved. */
const BLOCKED_ADDRESSES = createBlockedAddressList();

function createBlockedAddressList(): BlockList {
  const list = new BlockList();
  const ipv4Ranges: Array<[string, number]> = [
    ["0.0.0.0", 8], // "this" network
    ["10.0.0.0", 8], // private
    ["100.64.0.0", 10], // carrier-grade NAT
    ["127.0.0.0", 8], // loopback
    ["169.254.0.0", 16], // link-local, cloud metadata
    ["172.16.0.0", 12], // private
    ["192.0.0.0", 24], // IETF protocol assignments
    ["192.168.0.0", 16], // private
    ["198.18.0.0", 15], // benchmarking
    ["224.0.0.0", 4], // multicast
    ["240.0.0.0", 4], // reserved, broadcast
  ];
  const ipv6Ranges: Array<[string, number]> = [
    ["::", 128], // unspecified
    ["::1", 128], // loopback
    ["64:ff9b::", 96], // NAT64 (embeds IPv4)
    ["fc00::", 7], // unique local
    ["fe80::", 10], // link-local
    ["ff00::", 8], // multicast
  ];
  for (const [network, prefix] of ipv4Ranges) list.addSubnet(network, prefix, "ipv4");
  for (const [network, prefix] of ipv6Ranges) list.addSubnet(network, prefix, "ipv6");
  return list;
}

const BLOCKED_HOSTNAMES = new Set(["localhost", "metadata.google.internal"]);
const BLOCKED_HOSTNAME_SUFFIXES = [".localhost", ".local", ".internal"];

/** Returns true for private, loopback, link-local and reserved IP addresses. */
export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return false;
  // BlockList also matches IPv4-mapped IPv6 (::ffff:127.0.0.1) against IPv4 rules.
  return BLOCKED_ADDRESSES.check(address, family === 6 ? "ipv6" : "ipv4");
}

function isBlockedHostname(hostname: string): boolean {
  return (
    BLOCKED_HOSTNAMES.has(hostname) ||
    BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  );
}

/** `URL.hostname` keeps the brackets around IPv6 literals: "[::1]" → "::1". */
function normalizeHostname(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, "").toLowerCase();
}

function parseHttpUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Invalid URL: ${url}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported protocol: ${parsed.protocol} — only http and https are allowed`);
  }
  return parsed;
}

function assertDomainAllowed(hostname: string, allowedDomains: string[] | undefined): void {
  if (!allowedDomains || allowedDomains.length === 0) return;
  const isAllowed = allowedDomains.some(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
  );
  if (!isAllowed) {
    throw new Error(`Domain not allowed: ${hostname}. Allowed: ${allowedDomains.join(", ")}`);
  }
}

async function resolveAddresses(hostname: string): Promise<string[]> {
  if (isIP(hostname) !== 0) return [hostname];
  const records = await lookup(hostname, { all: true, verbatim: true });
  return records.map((record) => record.address);
}

/**
 * Rejects hosts that are, or resolve to, a private/internal address.
 *
 * Known limitation: fetch() resolves the hostname again when it connects, so a
 * DNS server that changes its answer between the two lookups (DNS rebinding)
 * is not fully prevented. Combine with `allowedDomains` where possible.
 */
async function assertPublicHost(hostname: string): Promise<void> {
  if (isBlockedHostname(hostname)) {
    throw new Error(`Access to private/internal address denied: ${hostname}`);
  }
  const addresses = await resolveAddresses(hostname);
  const blockedAddress = addresses.find(isBlockedAddress);
  if (blockedAddress) {
    const detail = blockedAddress === hostname ? "" : ` (resolves to ${blockedAddress})`;
    throw new Error(`Access to private/internal address denied: ${hostname}${detail}`);
  }
}

async function assertUrlAllowed(url: URL, options: SafeFetchOptions): Promise<void> {
  const hostname = normalizeHostname(url.hostname);
  assertDomainAllowed(hostname, options.allowedDomains);
  if (!options.allowPrivateIPs) {
    await assertPublicHost(hostname);
  }
}

function assertContentLengthWithinLimit(response: Response, maxResponseBytes: number): void {
  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxResponseBytes) {
    throw new Error(
      `Response too large: ${contentLength} bytes exceeds limit of ${maxResponseBytes} bytes`,
    );
  }
}

function createTimeoutSignal(timeoutMs: number, callerSignal?: AbortSignal | null): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return callerSignal ? AbortSignal.any([timeoutSignal, callerSignal]) : timeoutSignal;
}

/**
 * Fetch a public http(s) URL safely.
 *
 * Every hop (the original URL and each redirect target) must use http(s), pass
 * the domain allowlist and resolve only to public addresses. The timeout
 * covers the whole request. Responses whose Content-Length exceeds the limit
 * are rejected; use `safeFetchBuffer` to also cap bodies without that header.
 */
export async function safeFetch(url: string, options: SafeFetchOptions = {}): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  const fetchOptions = options.fetchOptions ?? {};
  const signal = createTimeoutSignal(timeoutMs, fetchOptions.signal);

  let currentUrl = parseHttpUrl(url);
  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
    await assertUrlAllowed(currentUrl, options);

    const response = await fetch(currentUrl.href, { ...fetchOptions, redirect: "manual", signal });
    const location = response.headers.get("location");
    if (!REDIRECT_STATUSES.has(response.status) || !location) {
      assertContentLengthWithinLimit(response, maxResponseBytes);
      return response;
    }

    // Resolve relative redirects against the current URL, then validate the new hop.
    currentUrl = parseHttpUrl(new URL(location, currentUrl).href);
  }
  throw new Error(`Too many redirects (more than ${MAX_REDIRECTS}) fetching ${url}`);
}

/** Read a response body, aborting as soon as it grows past `maxBytes`. */
async function readBodyWithLimit(response: Response, maxBytes: number): Promise<Buffer> {
  if (!response.body) return Buffer.alloc(0);

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel();
      throw new Error(`Response body too large: exceeds limit of ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * Safe fetch that returns the whole body as a Buffer. The size limit is
 * enforced while streaming, so an oversized body is never fully read.
 */
export async function safeFetchBuffer(
  url: string,
  options: SafeFetchOptions = {},
): Promise<{ buffer: Buffer; contentType: string; lastModified: string | null }> {
  const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  const response = await safeFetch(url, options);

  if (!response.ok) {
    throw new HttpStatusError(
      `HTTP ${response.status} ${response.statusText} fetching ${url}`,
      response,
    );
  }

  const buffer = await readBodyWithLimit(response, maxResponseBytes);
  const contentType = response.headers.get("content-type") || "application/octet-stream";
  return { buffer, contentType, lastModified: response.headers.get("last-modified") };
}
