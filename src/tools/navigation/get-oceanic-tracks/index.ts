// get_oceanic_tracks: the current North Atlantic tracks, as find_enroute_route waypoints.

import { defineTool } from "../../define-tool";
import { NAT_FEED_HOST } from "./feed";
import { getOceanicTracks } from "./logic";
import { getOceanicTracksInput } from "./schema";

export const getOceanicTracksTool = defineTool({
  name: "get_oceanic_tracks",
  description:
    "Get the North Atlantic organised tracks (NAT OTS) currently in force and the next set, from the FAA's copy " +
    "of the Shanwick (westbound, day) and Gander (eastbound, night) track messages. Optional " +
    "direction (east, west or any). Returns messages[] with issuedBy, tmi, validFromUtc, " +
    "validToUtc, remarks and tracks[]: id (letter), direction, waypoints (named fixes and ICAO " +
    "coordinates such as 54N020W, in the direction of flight, ready for find_enroute_route), " +
    "eastFlightLevels, westFlightLevels, europeanRoutes and northAmericanRoutes. Planning aid, not " +
    "the official message. Pairs well with: find_enroute_route, generate_nav_log.",
  input: getOceanicTracksInput,
  example: { direction: "any" },
  network: [NAT_FEED_HOST],
  run: (input) => getOceanicTracks(input),
});

export { getOceanicTracksInput, type GetOceanicTracksInput, TRACK_DIRECTIONS } from "./schema";
export type { OceanicTracksResult } from "./logic";
export type { NatMessage, NatTrack } from "./parse";
