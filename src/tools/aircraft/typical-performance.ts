// Typical cruise fuel flow by ICAO type designator: jets from EUROCONTROL's climb-cruise-descent table
// (src/data/typical-fuel-flow.ts), props from the original ai-aero-tools reference table
// (src/data/aircraft-profiles.ts). Typical, not the aircraft's POH/AFM figure: results say so.

import {
  TYPICAL_CRUISE_FUEL_FLOW_PPH,
  TYPICAL_PROFILES_SOURCE,
} from "../../data/aircraft-profiles";
import {
  EUROCONTROL_FUEL_FLOW_PPH,
  EUROCONTROL_FUEL_FLOW_SOURCE,
} from "../../data/typical-fuel-flow";

export const TYPICAL_FUEL_FLOW_NOTE = `Typical cruise fuel flow: jets from ${EUROCONTROL_FUEL_FLOW_SOURCE}; others: ${TYPICAL_PROFILES_SOURCE}`;

/** Typical cruise fuel flow for an ICAO type designator, pounds per hour, and where it comes from. */
export function typicalCruiseFuelFlow(
  icaoType: string | null | undefined,
): { pph: number; source: string } | null {
  const type = icaoType?.trim().toUpperCase();
  if (!type) return null;
  const jet = EUROCONTROL_FUEL_FLOW_PPH[type];
  if (jet !== undefined) return { pph: jet, source: EUROCONTROL_FUEL_FLOW_SOURCE };
  const other = TYPICAL_CRUISE_FUEL_FLOW_PPH[type];
  return other === undefined ? null : { pph: other, source: TYPICAL_PROFILES_SOURCE };
}

/** Typical cruise fuel flow for an ICAO type designator, pounds per hour, or null when not known. */
export function typicalCruiseFuelFlowPph(icaoType: string | null | undefined): number | null {
  return typicalCruiseFuelFlow(icaoType)?.pph ?? null;
}
