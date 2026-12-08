// CG limits at a weight from a weight-vs-CG envelope (FAA-H-8083-1B, Aircraft Weight and Balance
// Handbook, ch. 2: the CG must lie between the forward and aft limits for the weight).

import { legPairs } from "../../flight-planning/shared/route";
import type { EnvelopePoint } from "./schema";

export interface CgLimits {
  forwardLimitIn: number;
  aftLimitIn: number;
  /** The weight is above the heaviest envelope point: no limits are defined there. */
  isAboveEnvelope: boolean;
}

const sortByWeight = (envelope: readonly EnvelopePoint[]) =>
  [...envelope].sort((first, second) => first.weightLbs - second.weightLbs);

/**
 * Linear between envelope points; at or below the lightest point its limits apply ("35.0 in at
 * 1950 lb or less" in a type-certificate data sheet).
 */
export function cgLimitsAt(envelope: readonly EnvelopePoint[], weightLbs: number): CgLimits {
  const sorted = sortByWeight(envelope);
  const lightest = sorted[0];
  const heaviest = sorted[sorted.length - 1];
  if (!lightest || !heaviest) throw new Error("cgEnvelope needs at least two points.");
  if (weightLbs <= lightest.weightLbs) return { ...limitsOf(lightest), isAboveEnvelope: false };
  if (weightLbs > heaviest.weightLbs) return { ...limitsOf(heaviest), isAboveEnvelope: true };
  for (const [below, above] of legPairs(sorted)) {
    if (weightLbs > above.weightLbs) continue;
    const span = above.weightLbs - below.weightLbs;
    const fraction = span === 0 ? 1 : (weightLbs - below.weightLbs) / span;
    return {
      forwardLimitIn:
        below.forwardLimitIn + (above.forwardLimitIn - below.forwardLimitIn) * fraction,
      aftLimitIn: below.aftLimitIn + (above.aftLimitIn - below.aftLimitIn) * fraction,
      isAboveEnvelope: false,
    };
  }
  return { ...limitsOf(heaviest), isAboveEnvelope: false };
}

function limitsOf(point: EnvelopePoint) {
  return { forwardLimitIn: point.forwardLimitIn, aftLimitIn: point.aftLimitIn };
}

/** The envelope outline for drawing: forward edge up by weight, aft edge back down. */
export function envelopeOutline(envelope: readonly EnvelopePoint[]) {
  const sorted = sortByWeight(envelope);
  return [
    ...sorted.map((point) => ({ armIn: point.forwardLimitIn, weightLbs: point.weightLbs })),
    ...[...sorted]
      .reverse()
      .map((point) => ({ armIn: point.aftLimitIn, weightLbs: point.weightLbs })),
  ];
}
