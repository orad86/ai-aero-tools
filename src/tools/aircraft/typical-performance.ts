// Typical cruise fuel flow by ICAO type designator, from the original ai-aero-tools reference table
// (src/data/aircraft-profiles.ts). Typical, not the aircraft's POH/AFM figure: results say so.

import {
  TYPICAL_CRUISE_FUEL_FLOW_PPH,
  TYPICAL_PROFILES_SOURCE,
} from "../../data/aircraft-profiles";

export const TYPICAL_FUEL_FLOW_NOTE = `Typical cruise fuel flow: ${TYPICAL_PROFILES_SOURCE}`;

/** Typical cruise fuel flow for an ICAO type designator, pounds per hour, or null when not known. */
export function typicalCruiseFuelFlowPph(icaoType: string | null | undefined): number | null {
  if (!icaoType) return null;
  return TYPICAL_CRUISE_FUEL_FLOW_PPH[icaoType.trim().toUpperCase()] ?? null;
}
