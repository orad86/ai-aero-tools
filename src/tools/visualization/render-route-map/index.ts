// render_route_map: a route drawn on a map (SVG and an HTML page).

import { OSM_TILE_URL } from "../../../utils/map-tiles";
import { defineTool } from "../../define-tool";
import { renderRouteMap } from "./logic";
import { renderRouteMapInput } from "./schema";

export const renderRouteMapTool = defineTool({
  name: "render_route_map",
  description:
    "Draw a route on a Web Mercator map: legs as great circles, departure, destination, the points " +
    "between and optional alternates, over OpenStreetMap tiles (includeBasemap). Inputs: routePoints " +
    "(latitude, longitude, identifier), alternates, title, widthPx, heightPx. Returns svg, html (a page " +
    "with the map), totalDistanceNm, legs (from, to, distanceNm, trueCourseDeg), basemap and notes. " +
    "Pairs well with: find_enroute_route, find_cvfr_route, find_weather_deviation.",
  input: renderRouteMapInput,
  example: {
    routePoints: [
      { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
      { latitude: 32.4, longitude: 34.9, identifier: "BALMA" },
      { latitude: 32.8094, longitude: 35.0431, identifier: "LLHA" },
    ],
    includeBasemap: false,
  },
  optionalEnv: ["AERO_MAP_TILE_URL", "AERO_MAP_EMBED_TILES"],
  network: [new URL(OSM_TILE_URL).hostname],
  run: (input) => renderRouteMap(input),
});

export { renderRouteMapInput, type RenderRouteMapInput } from "./schema";
export type { RouteLeg, RouteMapResult } from "./logic";
