// render_notam_map: NOTAMs on a map with the list under it (SVG and an HTML page).

import { OSM_TILE_URL } from "../../../utils/map-tiles";
import { defineTool } from "../../define-tool";
import { renderNotamMap } from "./logic";
import { renderNotamMapInput } from "./schema";

export const renderNotamMapTool = defineTool({
  name: "render_notam_map",
  description:
    "Draw NOTAMs on a map: Q-line circles, E) polygons and extra circles, numbered and coloured by " +
    "category (critical / operational / informational, from the ICAO NOTAM code) or by location, over " +
    "OpenStreetMap tiles (includeBasemap). FIR-wide NOTAMs are listed only; includeFirWide marks their centres. " +
    "Input: notams as get_notams returns them. Returns svg, html (the map and a table of every NOTAM), " +
    "mappedCount, firWideCount, withoutGeometryCount, byCategory, basemap and notes. " +
    "Pairs well with: get_notams.",
  input: renderNotamMapInput,
  example: {
    notams: [
      {
        id: "A1234/26",
        location: "LLBG",
        qcode: "QMRLC",
        startUtc: "2026-12-08T06:00:00Z",
        endUtc: "2026-12-08T14:00:00Z",
        text: "A) LLBG B) 2612080600 C) 2612081400 E) RWY 12/30 CLSD",
        geo: { center: { lat: 32.0114, lon: 34.8867 }, radiusNm: 5 },
      },
    ],
    includeBasemap: false,
  },
  optionalEnv: ["AERO_MAP_TILE_URL", "AERO_MAP_EMBED_TILES"],
  network: [new URL(OSM_TILE_URL).hostname],
  run: (input) => renderNotamMap(input),
});

export { renderNotamMapInput, type RenderNotamMapInput } from "./schema";
export type { NotamMapResult } from "./logic";
