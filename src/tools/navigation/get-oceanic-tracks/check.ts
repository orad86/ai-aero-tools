// The tracks change every day; the points and North American Routes they use change with the AIRAC
// cycle and come from the bundled data. A name the bundled data lacks is reported, so a stale build
// shows on the day a track needs what it lacks.

import { loadAirwayGraph, nodesNamed } from "../../../data/loaders";
import { getBundledAirway } from "../graph/bundled-airways";
import { coordinatesPoint } from "../shared/coordinates";
import type { NatMessage } from "./parse";

const listed = (names: ReadonlySet<string>): string => [...names].sort().join(", ");

/** Notes naming the track points and NARs the bundled data does not have; [] when it has them all. */
export async function unknownNames(messages: readonly NatMessage[]): Promise<string[]> {
  await loadAirwayGraph();
  const points = new Set<string>();
  const routes = new Set<string>();
  for (const track of messages.flatMap((message) => message.tracks)) {
    for (const point of track.waypoints)
      if (!coordinatesPoint(point) && nodesNamed(point).length === 0) points.add(point);
    for (const route of track.northAmericanRoutes) if (!getBundledAirway(route)) routes.add(route);
  }
  const notes: string[] = [];
  if (points.size > 0)
    notes.push(
      `Track points not in the bundled data: ${listed(points)}. find_enroute_route cannot place them: give their coordinates from the track message instead.`,
    );
  if (routes.size > 0)
    notes.push(
      `North American Routes not in the bundled data: ${listed(routes)}. find_enroute_route routes from the exit point on the airways it has; the bundled data may predate these routes.`,
    );
  return notes;
}
