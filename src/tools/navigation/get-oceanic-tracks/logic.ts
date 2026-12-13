// get_oceanic_tracks: the North Atlantic organised track system (OTS) in force and next, from the FAA's
// copy of the Shanwick and Gander track messages. Each track's waypoints go straight into
// find_enroute_route between the departure and the destination.

import { unknownNames } from "./check";
import { fetchTrackFeed } from "./feed";
import { parseTrackMessages, type NatMessage } from "./parse";
import type { GetOceanicTracksInput } from "./schema";

export interface OceanicTracksResult {
  source: string;
  messages: NatMessage[];
  trackCount: number;
  notes: string[];
}

const ISSUERS: Record<string, string> = { EGGX: "Shanwick", CZQX: "Gander" };

const NOTES = [
  "The tracks change twice a day: eastbound (Gander) for the night, westbound (Shanwick) for the day. Check validFromUtc and validToUtc against the time you cross 30W.",
  "Route a track with find_enroute_route, its waypoints between the departure and the destination: e.g. [departure, ...track.waypoints, destination]. File the track letter (NAT A) only when flying the whole track.",
  "Planning aid only: the official message is the track message Shanwick and Gander publish. Read the remarks (PBCS tracks, RCL timing, data link).",
];

/** The track messages in the feed, tracks filtered by direction. */
export async function getOceanicTracks(input: GetOceanicTracksInput): Promise<OceanicTracksResult> {
  const messages = parseTrackMessages(await fetchTrackFeed())
    .map((message) => ({
      ...message,
      tracks: message.tracks.filter(
        (track) => input.direction === "any" || track.direction === input.direction,
      ),
    }))
    .filter((message) => input.direction === "any" || message.tracks.length > 0);
  const trackCount = messages.reduce((sum, message) => sum + message.tracks.length, 0);
  const issuers = messages.map(
    (message) => `${ISSUERS[message.issuedBy] ?? message.issuedBy} (${message.issuedBy})`,
  );
  const none = `No ${input.direction === "any" ? "" : `${input.direction}bound `}tracks in the feed now.`;
  const notes = [...(trackCount === 0 ? [none] : []), ...NOTES, ...(await unknownNames(messages))];
  return {
    source: `FAA NOTAM Management Service copy of the track messages from ${issuers.join(" and ") || "Shanwick and Gander"}`,
    messages,
    trackCount,
    notes,
  };
}
