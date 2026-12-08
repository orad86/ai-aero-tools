import type { GetAircraftPositionInput, QueryKind } from "./schema";
import { POSITION_SOURCES, type AircraftPosition, type PositionSource } from "./sources";

export interface AircraftPositionResult extends AircraftPosition {
  query: { kind: QueryKind; value: string };
  source: string;
  /** Aircraft that matched (a callsign can be in use by more than one). */
  matchCount: number;
  timestampUtc: string;
}

function queryOf(input: GetAircraftPositionInput): { kind: QueryKind; value: string } {
  if (input.callsign) return { kind: "callsign", value: input.callsign };
  if (input.registration) return { kind: "registration", value: input.registration };
  if (input.icao24) return { kind: "icao24", value: input.icao24 };
  throw new Error("Give callsign, registration or icao24.");
}

/** The freshest report with a position, else the first one. */
function freshest(matches: readonly AircraftPosition[]): AircraftPosition | undefined {
  const located = matches
    .filter((match) => match.latitude !== null)
    .sort((first, second) => (first.positionAgeSec ?? 1e9) - (second.positionAgeSec ?? 1e9));
  return located[0] ?? matches[0];
}

function resultOf(
  query: AircraftPositionResult["query"],
  best: AircraftPosition,
  source: { name: string; matchCount: number },
): AircraftPositionResult {
  return {
    query,
    ...best,
    source: source.name,
    matchCount: source.matchCount,
    timestampUtc: new Date().toISOString(),
  };
}

/**
 * Asks each live source in turn and returns the first report with a position (a report without one
 * only if no source has a position). Fails with "not found" when every source answered without the
 * aircraft, and with each source's error when none answered.
 */
export async function getAircraftPosition(
  input: GetAircraftPositionInput,
  sources: readonly PositionSource[] = POSITION_SOURCES,
): Promise<AircraftPositionResult> {
  const query = queryOf(input);
  const failures: string[] = [];
  let answered = 0;
  let unlocated: AircraftPositionResult | undefined;
  for (const source of sources.filter((candidate) => candidate.supports.includes(query.kind))) {
    try {
      const matches = await source.find(query.kind, query.value);
      answered += 1;
      const best = freshest(matches);
      if (!best) continue;
      const result = resultOf(query, best, { name: source.name, matchCount: matches.length });
      if (best.latitude !== null) return result;
      unlocated ??= result;
    } catch (error) {
      failures.push(`${source.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (unlocated) return unlocated;
  if (answered > 0)
    throw new Error(
      `No aircraft with ${query.kind} ${query.value} is being received right now (not airborne, ` +
        `not transmitting ADS-B, or outside receiver coverage).`,
    );
  throw new Error(`Every position source failed (${failures.join("; ")}). Try again shortly.`);
}
