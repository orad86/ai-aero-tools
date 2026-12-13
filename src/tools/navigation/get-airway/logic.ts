// get_airway: an airway's fixes in order, from the bundled airway graph.

import { loadAirwayGraph } from "../../../data/loaders";
import { getBundledAirway, type AirwayFix } from "../graph/bundled-airways";
import { navigationMetadata, staleDataNotes, type NavigationMetadata } from "../shared/provenance";
import { AIRWAY_LIMITS_NOTE } from "../shared/schema";
import type { GetAirwayInput } from "./schema";

export interface AirwayResult {
  identifier: string;
  /** jet, victor, tango, rnav, nar (North American Route) or other, as the source classified it; null when unknown. */
  airwayType: string | null;
  fixCount: number;
  /** Fixes in order, longest section first. An airway with gaps has several sections. */
  sections: AirwayFix[][];
  notes: string[];
  metadata: NavigationMetadata;
}

export async function getAirway(input: GetAirwayInput): Promise<AirwayResult> {
  await loadAirwayGraph();
  const airway = getBundledAirway(input.identifier);
  if (!airway) {
    throw new Error(
      `No airway ${input.identifier} in the bundled airway graph (most complete for Europe, the Middle East, North Africa and the US). Use find_airways_by_waypoint to list the airways through a fix.`,
    );
  }
  const { throughFix } = input;
  if (
    throughFix &&
    !airway.sections.some((section) => section.some((fix) => fix.identifier === throughFix))
  ) {
    throw new Error(
      `Airway ${airway.identifier} does not pass through ${throughFix} in the bundled graph.`,
    );
  }
  const metadata = navigationMetadata(["airwayGraph"]);
  const notes = [AIRWAY_LIMITS_NOTE, ...staleDataNotes(metadata)];
  if (airway.sections.length > 1) {
    notes.push(
      `${airway.identifier} has ${String(airway.sections.length)} disconnected sections in the bundled graph.`,
    );
  }
  return { ...airway, notes, metadata };
}
