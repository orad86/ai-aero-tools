// get_navaid: radio navigation aids from the bundled waypoint database. A navaid is an entry whose
// kind (see shared/waypoint-index.ts) is ndb or vhf_navaid. The database has no frequencies, ranges
// or VOR/DME/TACAN distinction, so none are reported.

import { distanceNm, round, type GeoPoint } from "../../../utils/geodesy";
import { navigationMetadata, staleDataNotes, type NavigationMetadata } from "../shared/provenance";
import { variationAt } from "../shared/route-legs";
import { loadWaypointIndex, type IndexedWaypoint } from "../shared/waypoint-index";
import type { GetNavaidInput } from "./schema";

export interface NavaidOutput {
  identifier: string;
  name: string;
  kind: "ndb" | "vhf_navaid";
  latitude: number;
  longitude: number;
  region: string | null;
  country: string | null;
  /** WMM2025 variation at the navaid, degrees, east positive; null outside 2025-2030. */
  magneticVariationDeg: number | null;
  /** From the given latitude/longitude, when given. */
  distanceNm?: number;
}

export interface NavaidResult {
  count: number;
  navaids: NavaidOutput[];
  notes: string[];
  metadata: NavigationMetadata;
}

type NavaidEntry = IndexedWaypoint & { kind: "ndb" | "vhf_navaid" };

const isNavaid = (entry: IndexedWaypoint): entry is NavaidEntry =>
  entry.kind === "ndb" || entry.kind === "vhf_navaid";

function describe(entry: NavaidEntry, center: GeoPoint | null, date: Date): NavaidOutput {
  const output: NavaidOutput = { ...entry, magneticVariationDeg: variationAt(entry, date) };
  return center ? { ...output, distanceNm: round(distanceNm(center, entry), 1) } : output;
}

export async function getNavaid(input: GetNavaidInput, date = new Date()): Promise<NavaidResult> {
  const index = await loadWaypointIndex();
  const center =
    input.latitude === undefined || input.longitude === undefined
      ? null
      : { latitude: input.latitude, longitude: input.longitude };
  const navaids = (index.byIdentifier.get(input.identifier) ?? [])
    .filter(isNavaid)
    .filter((entry) => input.kind === undefined || entry.kind === input.kind)
    .filter((entry) => input.region === undefined || entry.region === input.region)
    .sort((first, second) => (center ? distanceNm(center, first) - distanceNm(center, second) : 0))
    .map((entry) => describe(entry, center, date));
  if (navaids.length === 0) {
    throw new Error(
      `No ${input.kind ?? "navaid"} ${input.identifier}${input.region ? ` in ${input.region}` : ""} in the bundled waypoint database. Navaid identifiers have 2-3 letters; for fixes and airports use get_waypoint.`,
    );
  }
  const metadata = navigationMetadata(["waypoints"]);
  const notes = [
    "Frequencies, ranges and the VOR/DME/TACAN type are not in the bundled data; check the AIP.",
    ...staleDataNotes(metadata),
  ];
  if (navaids.length > 1 && !center) {
    notes.push(
      `${String(navaids.length)} navaids share the identifier ${input.identifier}; give latitude and longitude to rank them by distance.`,
    );
  }
  return { count: navaids.length, navaids, notes, metadata };
}
