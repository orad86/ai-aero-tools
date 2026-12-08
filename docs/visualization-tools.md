# Visualization Tools

Three pure renderers. Each draws only what it is given and returns:

- `svg`: the image;
- `html`: a page with the image and the disclaimer "For planning and illustration only, not for operational navigation. Verify against official charts and sources.";
- `notes`: how to read the result (method, limits, what was left out).

The tools call no other tool and no API. The two maps use OpenStreetMap tiles as a basemap (`includeBasemap`, default true). By default the SVG only links the tiles, so the viewer's browser loads them. With `AERO_MAP_EMBED_TILES=true` the tool fetches the tiles itself and embeds them, which suits PDFs and offline viewing. `AERO_MAP_TILE_URL` points at another tile server or a same-origin proxy (`/api/tiles`). Every map that draws tiles carries "© OpenStreetMap contributors".

| Tool                      | Draws                                                                | Pairs well with                                                          |
| ------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `render_route_map`        | A route on a Web Mercator map                                        | `find_enroute_route`, `find_cvfr_route`, `find_weather_deviation`        |
| `render_vertical_profile` | Altitude against distance, with terrain, weather, airspace and winds | `calculate_minimum_safe_altitude`, `get_winds_aloft`, `generate_nav_log` |
| `render_notam_map`        | NOTAM areas with a table                                             | `get_notams`                                                             |

## Shared parameters

| Parameter        | Type             | Default  | Notes                                                   |
| ---------------- | ---------------- | -------- | ------------------------------------------------------- |
| `title`          | string, 1–100    | per tool | Drawn on the image and used as the page title (escaped) |
| `widthPx`        | number, 300–1600 | per tool | Image width                                             |
| `heightPx`       | number, 200–1200 | per tool | Image height                                            |
| `includeBasemap` | boolean          | `true`   | Maps only: draw OpenStreetMap tiles                     |

The maps return `basemap: { tileCount, isEmbedded, failedTileCount }`, or `null` when `includeBasemap` is false. Embedded tiles are fetched 2 at a time (the OSM tile policy), with one retry each, within 20 s for the whole map; a response that is not an image, or is over 1 MB, counts as failed. A tile that still fails is left blank, counted in `failedTileCount` and reported in `notes`.

## `render_route_map`

Fits a Web Mercator view (OSM zoom 1–11, 10% margin) to the route and the alternates, then draws:

- each leg as a great circle, densified every 25 NM;
- departure and destination as airports, the points between as fixes;
- alternates as dashed lines from the destination, ending in diamonds.

A route that crosses the antimeridian stays in one piece.

| Parameter              | Type                                            | Default       |
| ---------------------- | ----------------------------------------------- | ------------- |
| `routePoints`          | `{ latitude, longitude, identifier? }[]`, 2–200 | required      |
| `alternates`           | `{ latitude, longitude, identifier? }[]`, 1–5   | none          |
| `title`                | string                                          | `"Route Map"` |
| `widthPx` / `heightPx` | number                                          | 800 / 600     |
| `includeBasemap`       | boolean                                         | `true`        |

A point with no `identifier` is labelled P1, P2… in route order.

Output: `svg`, `html`, `totalDistanceNm`, `legs` (`from`, `to`, `distanceNm`, `trueCourseDeg`), `basemap` and `notes`. Distances and initial courses are spherical-earth, true.

```ts
const map = await handlers.render_route_map({
  routePoints: [
    { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
    { latitude: 32.4, longitude: 34.9, identifier: "BALMA" },
    { latitude: 32.8094, longitude: 35.0431, identifier: "LLHA" },
  ],
  alternates: [{ latitude: 31.2367, longitude: 34.6658, identifier: "LLHB" }],
});
// totalDistanceNm 48.9
// legs [{ from: "LLBG", to: "BALMA", distanceNm: 23.3, trueCourseDeg: 2 },
//       { from: "BALMA", to: "LLHA", distanceNm: 25.6, trueCourseDeg: 16 }]
// basemap { tileCount: 6, isEmbedded: false, failedTileCount: 0 }
```

## `render_vertical_profile`

Draws altitude (feet MSL) against distance (NM from the start). Each axis is scaled to everything drawn, from 0 or the lowest terrain, with 8% headroom.

| Parameter              | Type                                                                                                                          | Default              |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `profilePoints`        | `{ distanceNm, altitudeFt, identifier? }[]`, 2–500, distance must not decrease                                                | required             |
| `terrain`              | `{ distanceNm, elevationFt }[]`, 2–5000, elevation −1500 to 30000 ft                                                          | none                 |
| `winds`                | `{ distanceNm, altitudeFt, directionDeg, speedKt }[]`, up to 100                                                              | none                 |
| `weatherZones`         | `{ startDistanceNm, endDistanceNm, floorFt, ceilingFt, kind }[]`, `kind`: `clouds` \| `icing` \| `turbulence` \| `convection` | none                 |
| `airspaceZones`        | `{ startDistanceNm, endDistanceNm, floorFt, ceilingFt, name }[]`                                                              | none                 |
| `title`                | string                                                                                                                        | `"Vertical Profile"` |
| `widthPx` / `heightPx` | number                                                                                                                        | 900 / 500            |

- **Winds** are WMO barbs: the shaft points to where the wind blows from, a pennant is 50 kt, a full barb 10 kt and a half barb 5 kt. Speed is rounded to the nearest 5 kt; a speed that rounds to 0 is drawn as a calm circle. Barbs are drawn north-up, barbs on the clockwise side (Northern Hemisphere convention).
- **Terrain clearance** is the least profile-minus-terrain height. Both lines are interpolated linearly, and the check runs at every terrain sample and profile point strictly between the first and last profile points: departure and arrival are on the ground by design. Where the profile steps (two points at one distance) its lower altitude counts, and where the terrain steps its higher elevation counts. A peak between two terrain samples reads lower than it is. When the profile goes below terrain, `notes` says where.

Output: `svg`, `html`, `totalDistanceNm`, `maxAltitudeFt`, `terrainClearance` (`{ minimumFt, atDistanceNm }`, or `null` without terrain) and `notes`.

```ts
const profile = await handlers.render_vertical_profile({
  profilePoints: [
    { distanceNm: 0, altitudeFt: 135, identifier: "LLBG" },
    { distanceNm: 20, altitudeFt: 6000, identifier: "TOC" },
    { distanceNm: 90, altitudeFt: 6000, identifier: "TOD" },
    { distanceNm: 110, altitudeFt: 30, identifier: "LLHA" },
  ],
  terrain: [
    { distanceNm: 0, elevationFt: 135 },
    { distanceNm: 40, elevationFt: 1800 },
    { distanceNm: 70, elevationFt: 3900 },
    { distanceNm: 110, elevationFt: 30 },
  ],
  winds: [{ distanceNm: 55, altitudeFt: 6000, directionDeg: 270, speedKt: 35 }],
  weatherZones: [
    { startDistanceNm: 50, endDistanceNm: 80, floorFt: 4000, ceilingFt: 9000, kind: "clouds" },
  ],
  airspaceZones: [
    { startDistanceNm: 0, endDistanceNm: 15, floorFt: 0, ceilingFt: 4000, name: "LLBG CTR" },
  ],
});
// totalDistanceNm 110, maxAltitudeFt 6000
// terrainClearance { minimumFt: 2100, atDistanceNm: 70 }
```

## `render_notam_map`

Takes the `notams` array from `get_notams` unchanged. It draws each NOTAM's `geo`: the Q-line circle, the E) polygons, the extra circles and the points. NOTAMs on both sides of the antimeridian are drawn side by side. Each NOTAM gets a numbered badge that matches its row in the table under the map.

| Parameter              | Type                                                                                                                  | Default       |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------- |
| `notams`               | `get_notams` NOTAMs (`id`, `location`, `qcode`, `startUtc`, `endUtc`, `isPermanent`, `text`, `summary`, `geo`), 1–300 | required      |
| `colorBy`              | `category` \| `location`                                                                                              | `category`    |
| `includeFirWide`       | boolean                                                                                                               | `false`       |
| `title`                | string                                                                                                                | `"NOTAM Map"` |
| `widthPx` / `heightPx` | number                                                                                                                | 1000 / 700    |
| `includeBasemap`       | boolean                                                                                                               | `true`        |

- **Category** follows the ICAO NOTAM code (Doc 8126). A NOTAM is _critical_ when a runway, aerodrome, rescue service, fuel, ILS or navaid is out of use, _informational_ when it is a checklist, and _operational_ otherwise. `location` gives each A) location its own colour instead.
- **FIR-wide** NOTAMs (Q-line radius 999 NM) would cover the whole map, so by default they are only listed in the table; `includeFirWide` marks their centres on the map (the circle itself is never drawn). NOTAMs with no geometry are listed too.

Output: `svg`, `html` (map and table), `mappedCount`, `firWideCount`, `withoutGeometryCount`, `byCategory` (mapped NOTAMs: `critical`, `operational`, `informational`), `basemap` and `notes`.

```ts
const { data } = await handlers.get_notams({ icao: "LLBG" });
const map = await handlers.render_notam_map({ notams: data.notams });
// With a runway closure (QMRLC), a crane (QOBCE) and a FIR-wide restricted area (QRTCA, radius 999):
// mappedCount 2, firWideCount 1, withoutGeometryCount 0
// byCategory { critical: 1, operational: 1, informational: 0 }
```
