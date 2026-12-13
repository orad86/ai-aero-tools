// find_airways_by_waypoint: the airways through a fix, from the bundled airway graph.

import { loadAirwayGraph } from "../../../data/loaders";
import {
  coordinatesOf,
  findBundledAirwaysByFix,
  type AirwaySummary,
} from "../graph/bundled-airways";
import { navigationMetadata, staleDataNotes, type NavigationMetadata } from "../shared/provenance";
import { AIRWAY_LIMITS_NOTE } from "../shared/schema";
import type { FindAirwaysByWaypointInput } from "./schema";

export interface AirwaysByWaypointResult {
  identifier: string;
  latitude: number;
  longitude: number;
  count: number;
  airways: AirwaySummary[];
  notes: string[];
  metadata: NavigationMetadata;
}

export async function findAirwaysByWaypoint(
  input: FindAirwaysByWaypointInput,
): Promise<AirwaysByWaypointResult> {
  await loadAirwayGraph();
  const position = coordinatesOf(input.identifier);
  const airways = findBundledAirwaysByFix(input.identifier);
  if (!position || airways.length === 0) {
    throw new Error(
      `No airway passes ${input.identifier} in the bundled airway graph (most complete for Europe, the Middle East, North Africa and the US). Check the identifier with get_waypoint.`,
    );
  }
  const metadata = navigationMetadata(["airwayGraph"]);
  return {
    identifier: input.identifier,
    ...position,
    count: airways.length,
    airways,
    notes: [AIRWAY_LIMITS_NOTE, ...staleDataNotes(metadata)],
    metadata,
  };
}
