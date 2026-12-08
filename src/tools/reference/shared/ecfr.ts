// The eCFR (www.ecfr.gov), the Office of the Federal Register's editorial compilation of the CFR.
// Its API answers automated clients; its reader pages (/current/title-14/...) send them to a
// bot-check page, so the tools return text, not reader links.

export const ECFR_HOST = "www.ecfr.gov";
export const ECFR_API = `https://${ECFR_HOST}/api`;
export const ECFR_TIMEOUT_MS = 30_000;

/** "14 CFR 91.151", or "14 CFR Part 91, Appendix D" for "Appendix D to Part 91". */
export function citationOf(part: string, section: string | null, appendix: string | null): string {
  if (section) return `14 CFR ${section}`;
  const name = appendix ? `, ${appendix.replace(/ to Part \S+$/i, "")}` : "";
  return `14 CFR Part ${part}${name}`;
}

/** GET an eCFR API URL; a timeout or network failure becomes an actionable error. */
export async function ecfrGet(url: string, accept: string): Promise<Response> {
  try {
    return await fetch(url, {
      headers: { Accept: accept },
      signal: AbortSignal.timeout(ECFR_TIMEOUT_MS),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "TimeoutError" || name === "AbortError")
      throw new Error(
        `eCFR did not answer within ${String(ECFR_TIMEOUT_MS / 1000)} s. Try again shortly.`,
      );
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`eCFR could not be reached (${reason}). Try again shortly.`);
  }
}
