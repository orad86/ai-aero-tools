# Data pipeline

Where the bundled data comes from, how the tools load it, how they report its age, and how to rebuild what can be rebuilt. Licences and terms: [DATA-SOURCES.md](../DATA-SOURCES.md).

**Not for operational navigation.** The aeronautical datasets are snapshots. Nothing here keeps them current with the AIRAC cycle.

## The datasets

| File (`src/data/`)           | Size    | Contents                                                                                                                              | Built by                                                                                                         | Can be rebuilt                                                      |
| ---------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `airway-graph.ts`            | ~11 MB  | 45,678 fixes, 138,716 airway segments (fix → fix, airway, distance, upper limit)                                                      | Crawled from airac.net, 2026-05-03                                                                               | **No**: the source is discontinued                                  |
| `airway-supplement.json`     | ~1.4 MB | 1,573 points, 17,622 airway and 1,370 North American Route segments, and about 70,000 free-route links the snapshot lacks (see below) | `scripts/build-airway-supplement.ts` from FAA NASR and the UK / Irish AIP ENR 4.4 and ENR 2.2, AIRAC 2026-11-26  | Yes, each AIRAC cycle                                               |
| `waypoints.ts`               | ~5 MB   | 26,324 fixes, navaids and airport reference points                                                                                    | Merged from the aviation-waypoints dataset and a supplementary list, 2026-02-15                                  | **No**                                                              |
| `us-fixes.json`              | ~2 MB   | 70,170 fixes the FAA publishes (enroute, terminal, approach, VFR), positions rounded to about 1 m                                     | `scripts/build-us-fixes.ts` from FAA NASR, AIRAC 2026-12-24                                                      | Yes, each AIRAC cycle                                               |
| `airports.ts`                | ~1.5 MB | 10,892 airports: ICAO code, name, position, type, scheduled service                                                                   | `scripts/build-airports.ts` from OurAirports `airports.csv`, fetched 2027-01-01                                  | Yes, whenever wanted (OurAirports changes daily)                    |
| `vfr-waypoints-il.ts`        | small   | 173 Israeli CVFR reporting points                                                                                                     | `scripts/build-vfr-waypoints.ts` from the IAA AIP catalogue (edition 02 Oct 2025)                                | Yes                                                                 |
| `cvfr-graph-il.ts`           | small   | The CVFR corridor graph: 159 points, 241 corridors                                                                                    | `scripts/build-cvfr-graph.ts` from the IAA VFR routes KML plus `cvfr-edge-corrections.json`                      | Yes                                                                 |
| `land-polygons.ts`           | ~820 KB | Natural Earth 1:50m land, rounded to about 1 km                                                                                       | `scripts/build-land-polygons.ts`                                                                                 | Yes                                                                 |
| `countries.ts`               | ~1.3 MB | Natural Earth 1:50m admin-0 countries (237, de facto boundaries), rounded to about 1 km                                               | `scripts/build-countries.ts`                                                                                     | Yes                                                                 |
| `aircraft-profiles.ts`       | ~60 KB  | Typical W&B profiles for 28 types (B744, B748 weights only) and prop cruise fuel flows (unverified)                                   | The original ai-aero-tools reference values; Boeing Airport Planning documents for the B744 and B748             | No source to rebuild from; correct by hand against a cited document |
| `runway-lengths.ts`          | ~110 KB | Longest open runway, feet, of 7,523 bundled airports                                                                                  | `scripts/build-runway-lengths.ts` from OurAirports `runways.csv`                                                 | Yes                                                                 |
| `typical-fuel-flow.ts`       | small   | Typical cruise fuel flow for 172 jet types (EUROCONTROL, unverified)                                                                  | `scripts/build-typical-fuel-flow.ts` from the EMEP/EEA Guidebook 2023 1.A.3.a master emissions calculator (xlsx) | Yes                                                                 |
| `faa-aircraft-database.json` | small   | FAA aircraft characteristics: dimensions, MTOW, approach speed and category, wake class                                               | From the FAA database, 2026-02-24                                                                                | Yes, from the FAA download (no script in the repo)                  |

`us-fixes.json`: download and unzip the `FIX` CSV file of the current cycle from the [NASR subscription](https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/), run `npx tsx scripts/build-us-fixes.ts --nasr <dir>`, and set `builtAt` and the cycle in `src/data/data-meta.ts`.

`airports.ts`: `npx tsx scripts/build-airports.ts` downloads `airports.csv` from the address [ourairports.com/data](https://ourairports.com/data/) links to (`https://davidmegginson.github.io/ourairports-data/airports.csv`) and writes the file; `--csv <file>` builds from a copy already downloaded. It also sets `builtAt` of `airports` in `src/data/data-meta.ts` to the date fetched (a test compares the two). Then update the count and date here and in `DATA-SOURCES.md`.

- **Listed:** every row with an ICAO code (`icao_code`) whose type is not `closed`, under that code: large, medium and small airports, heliports and seaplane bases. The script's `EXCLUDED_CODES` are never listed: XXXX, which OurAirports gives to a "North Pole Santa Airport" at 90°N, typed as a large airport with scheduled service. The tools look airports up by ICAO code, so the rows without one (most small airfields and heliports, and every balloonport) are left out. OurAirports' own identifier (`ident`) is not used as a code: it is often a local or made-up one.
- **Former codes:** a code the previous build had is not dropped silently. When OurAirports still has an open airport under that identifier at the same place (within 5 NM) but has withdrawn or changed its ICAO code, the airport stays under the old code with today's data (23 in this build; 7 of them are also listed under their new code, such as KPBI and KDJT). Each such line of the generated file ends with a comment saying so.
- **Closed or removed:** a code of the previous build that OurAirports now marks closed, or no longer has, is left out, so a closed airport is not offered as an open one. The script prints each code it drops with the reason (22 in the build of 2027-01-01, and XXXX).
- **Refusals:** the script stops, and writes nothing, when the file lacks a column it reads, a row has the wrong number of cells, two rows share an ICAO code, or more than 2 % of the previous build's codes are no longer listed (a file cut short or a changed layout). A row with an ICAO code and no usable position or name is left out and reported.

It prints the number of rows, rows with an ICAO code and rows listed for each OurAirports type, the new, former and dropped codes, and every airport that moved more than 1 NM. The record keeps OurAirports' name, position, type and scheduled-service flag; it has no elevation, IATA code or country. `runway-lengths.ts` holds lengths only for airports that were in `airports.ts` when it was built: rebuild it after the airports.

`runway-lengths.ts`: `curl -sSLo runways.csv https://davidmegginson.github.io/ourairports-data/runways.csv`, then `npx tsx scripts/build-runway-lengths.ts runways.csv`. The script keeps, for each airport in `airports.ts`, the longest runway not marked closed (length in feet, as listed), and refuses a result where fewer than 95 % of the large airports have one.

`typical-fuel-flow.ts`: download the 1.A.3.a Aviation master emissions calculator from the [EMEP/EEA Guidebook 2023](https://www.eea.europa.eu/en/analysis/publications/emep-eea-guidebook-2023) page (Part B, 1.A.3.a Aviation, the xlsx file) and run `npx tsx scripts/build-typical-fuel-flow.ts <master.xlsx>` (needs `unzip`). The script reads the hidden `database` sheet: for each jet type (`-A` variant), the climb-cruise-descent (CCD) fuel divided by its duration at the 3,000 NM stage, or the longest stage listed, in pounds per hour rounded to 10. It refuses a result with fewer than 100 types.

The World Magnetic Model coefficients (`src/utils/magnetic/wmm2025-coefficients.ts`, from NOAA's `WMM.COF`) are valid from 2025.0 to 2030.0. The weight and balance profiles (`src/tools/aircraft/calculate-weight-balance/profiles.ts`) are written by hand from the handbook and type-certificate pages cited in each profile.

Generated files carry a header with their source and build date. Do not edit them by hand. Prettier skips them (`.prettierignore`), and the package ships them as they are.

## Loading

Importing the package loads no dataset. `src/data/loaders.ts` keeps one cached dynamic `import()` per dataset:

| Loader              | Dataset      | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `loadAirwayGraph()` | airway graph | Drops positions at exactly 0°, 0° (placeholders for a missing position) and adds the points and segments of `airway-supplement.json` (loaded with it): its positions win, its segment replaces a snapshot segment of the same airway between the same fixes, and only the North American Routes and the free-route links run one way. Each free-route link becomes a `DCT` edge of type `fra` with its area's levels. `getAirwayGraph()` returns it synchronously once loaded, and throws before that |
| `loadWaypoints()`   | waypoints    | Adds the fixes of `us-fixes.json`, then the points of `airway-supplement.json`, that have no entry of the same name within 5 NM. Indexed by identifier on first use (`navigation/shared/waypoint-index.ts`)                                                                                                                                                                                                                                                                                           |
| `loadAirports()`    | airports     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

The first tool call that needs a dataset pays a one-time load: about 0.3 s for the airway graph. A process that never calls a routing tool never loads it. The land polygons load the same way, on the first `detect_overwater_segments` call (`src/utils/land-mask.ts`). The CVFR data is small and imported directly by the navigation code.

Rule for new code: never `import` a large dataset statically. Go through a loader, so that importing one domain stays light.

## Provenance and staleness

`src/data/data-meta.ts` holds one record per dataset: its `dataSource` id, source, licence, build date, whether it follows the AIRAC cycle, and whether it is frozen. `dataProvenance(id)` turns a record into the block the tools return:

```json
{
  "dataSource": "bundled_airway_graph",
  "dataBuiltAt": "2026-05-03T20:23:21.278Z",
  "airacCycle": "2604",
  "staleData": {
    "cyclesBehind": 8,
    "warning": "Data is 8 AIRAC cycles old (cycle 2604, current 2612). Verify against current charts. Not for operational navigation."
  }
}
```

Every navigation tool returns `metadata: { sources: [...], magneticModel }` and repeats each staleness warning in `notes`, where an agent will see it. The warning appears once AIRAC data is more than `MAX_AIRAC_CYCLES_BEHIND` (2) cycles old. AIRAC cycles are computed from the 28-day cycle calendar (`src/utils/airac-cycle.ts`). Non-AIRAC data (airports, land, FAA) has `airacCycle: null` and no warning.

When you rebuild a dataset, update its `builtAt` in `data-meta.ts` in the same commit.

## Rebuilding

### Israeli CVFR

The inputs are large and not in the repository: put them in `src/data/.tmp/` (git-ignored).

1. `src/data/.tmp/vfr-waypoints-iaa-oct2025.txt`: the IAA AIP CVFR catalogue as text (Hebrew name, reporting type, longitude, latitude, 5-letter code per entry). Then:

   ```bash
   npx tsx scripts/build-vfr-waypoints.ts
   ```

2. `src/data/.tmp/vfr_routes.kml`: the IAA VFR route polylines. Then:

   ```bash
   npm run build:cvfr-graph
   ```

   The graph builder works in four steps:
   1. **Snap vertices.** Each polyline vertex snaps to a CVFR point within 0.5 NM. Unmatched shaping vertices between two matched ones become one corridor with the distance along it.
   2. **Splice points onto segments.** A CVFR point within 1.5 NM of a segment's great circle is spliced in.
   3. **Merge junctions.** An anonymous vertex where polylines meet becomes a hub joining their points.
   4. **Apply corrections.** `src/data/cvfr-edge-corrections.json` adds missing corridors and removes false ones. Fix topology there, never in the generated file.

3. Update `cvfr` in `data-meta.ts`, run the CVFR tests (`npx vitest run tests/tools/navigation`), and check a few routes by hand against the chart.

### Land polygons

```bash
curl -LO https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_land.geojson
npx tsx scripts/build-land-polygons.ts ne_50m_land.geojson
```

### Countries

Used by `find_enroute_route` for `avoidCountries` and `countriesCrossed`. Loaded on first use by `loadCountries()` (`src/utils/countries.ts`).

```bash
curl -LO https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson
npx tsx scripts/build-countries.ts ne_50m_admin_0_countries.geojson
```

Each country is keyed by its ISO 3166-1 alpha-2 code (`ISO_A2_EH`). Natural Earth gives no code to Somaliland, Northern Cyprus and the Siachen Glacier; the script gives them the code of their de jure state (SO, CY, IN). Update `builtAt` for `countries` in `src/data/data-meta.ts` after a rebuild.

### Airway supplement: US airways, North American Routes, oceanic points, free-route airspace

The snapshot's build dropped every airway edge longer than 200 NM as a "sequencing artifact", which removed most oceanic routes; it has none of the eastern North Atlantic entry points, and it misses most US airways (about 74 % of J-route segments). `src/data/airway-supplement.json` adds them:

- every airway segment of the FAA NASR 28-day subscription (public domain): J, V, Q and T routes, the Atlantic, Pacific and Bahamas routes, with each segment's minimum enroute altitude (or GPS MEA) and maximum authorised altitude, so a cruise altitude leaves out the Victor airways and the jet routes below FL180. Segments NASR flags as a gap are left out;
- the North American Routes of the NASR preferred-route files (PFR, type NAR), one way as published: the common part (oceanic point to coastal fix, `N704B` …, type `nar`) and the domestic part beyond the coastal fix (consecutive points joined `DCT`; airways, SIDs and STARs in a route are not joined, since the airways are already in and procedures are not routed);
- the North Atlantic oceanic entry, exit and landfall points of the UK and Irish AIP ENR 4.4 (Shanwick, Shannon and Scottish boundaries: DOGAL, MALOT, ERAKA …);
- the UK and Irish free-route airspace (`scripts/free-route-airspace.ts`). The areas and their levels come from ENR 2.2: the UK's `EGPX FRA` (FL255–FL660) and `EGTT FRA WEST` (FL245–FL660), and Ireland's Table 4 (Shannon FIR/UIR/UTA FL075 and up, NOTA and SOTA FL055–FL660, LARLA triangle/TAKAS box FL245–FL660). The points and their FRA roles come from ENR 4.4: the UK's FRA relevance column and every `FRA (…)` remark. A point with a role condition (`FRA (I): ABV FL255 FRA (EX): BLW FL255`) gets every role it lists. As ENR 1.3 allows (UK 4.3.2, Ireland 15.3.2), a link runs from an E, D or I point to an I, X or A point of the same area. It is kept when samples every 5 NM along the great circle all lie inside the area and outside the UK Non-standard Planning Zones (ENR 2.2 section 6). A point within 1 NM of an area's boundary belongs to it, so the boundary points join neighbouring areas. Stored per area as `{ from: "to to …" }`; the loader computes the distances. Not modelled: the Route Availability Document (RAD), cross-border directs, the 3 NM boundary buffer, the Dublin CTA exclusion, navaids as FRA points, and other states' FRA (Brest, Borealis partners beyond the UK and Ireland).

The graph is keyed by bare identifier. A point keeps its name as key unless the snapshot already uses the name for another place on its airways; then it is stored as `<name>~2` and shown as `<name>` (104 points, such as BGR and WHALE). A name the snapshot has only off its airways elsewhere takes the NASR position.

Rebuild each AIRAC cycle from the NASR CSV files (`FIX_BASE.csv`, `NAV_BASE.csv`, `AWY_BASE.csv`, `AWY_SEG_ALT.csv`, `PFR_BASE.csv`, `PFR_SEG.csv` from the `FIX`, `NAV`, `AWY` and `PFR` CSV downloads at https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/, side by side in one folder) and four eAIP pages: ENR 4.4 and ENR 2.2 of each state (`https://www.aurora.nats.co.uk/htmlAIP/Publications/<cycle>-AIRAC/html/eAIP/EG-ENR-4.4-en-GB.html` and `EG-ENR-2.2-en-GB.html`; `https://www.airnav.ie/AIRAC/<cycle>-AIRAC/html/eAIP/EI-ENR-4.4-en-IE.html` and `EI-ENR-2.2-en-IE.html`):

```bash
npx tsx scripts/build-airway-supplement.ts --nasr <dir> --uk EG-ENR-4.4-en-GB.html --ie EI-ENR-4.4-en-IE.html \
  --uk-enr22 EG-ENR-2.2-en-GB.html --ie-enr22 EI-ENR-2.2-en-IE.html --cycle 2026-11-26
```

The script fails when it finds no FRA area or Planning Zone in a page, so a changed page layout shows at build time. Then update `builtAt` of `airwaySupplement` in `src/data/data-meta.ts` and run `tests/tools/navigation/north-atlantic-routes.test.ts`: it routes every NAR exit and entry point to and from the main US airports, and every Shanwick boundary point to and from the main European airports through the free-route airspace. A point or NAR a new track uses that the build lacks shows in `get_oceanic_tracks`'s notes.

Not covered, for want of an open source: Canada's domestic airways (NAV CANADA data), so the NARs that start or end at Canadian fixes, and Canadian airports, route on the few Canadian airways the snapshot has; and the Route Availability Document (EUROCONTROL), which restricts free-route and airway use in Europe by destination, level and time.

### North Atlantic tracks (live, not bundled)

`get_oceanic_tracks` reads the tracks live; nothing is bundled. Sources checked on 2026-12-13:

| Source                                                                   | Result                                                                                                                    |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| FAA NOTAM Management Service, `https://nms.aim.faa.gov/datanat/nat.json` | **Used.** Keyless JSON, US Government. Both Shanwick and Gander messages, split into parts per NOTAM number (`NAT-1/3` …) |
| SkyLink NOTAMs for EGGX / CZQX                                           | No track messages                                                                                                         |
| NAV CANADA CFPS                                                          | No NAT product for automated clients                                                                                      |
| `notams.aim.faa.gov/nat.html`                                            | Refuses automated clients (HTTP 403)                                                                                      |
| FlightPlanDatabase NAT endpoint                                          | Empty                                                                                                                     |
| `tracks.ganderoceanic.ca`                                                | Server error                                                                                                              |

The feed is undocumented. If its shape changes, the tool's zod check fails with the reason; `tests/fixtures/nat-tracks-2026-12-13.json` holds a real day's feed for the parser tests.

### Airway graph and waypoints

They cannot be rebuilt: airac.net, the graph's source, is gone, and the waypoint list has no reproducible build. Replacing them needs a navigation data source with clear terms and worldwide coverage. If you know one, open an issue: it is the most valuable data contribution the project could get. A replacement would need to provide:

- fixes and navaids with positions and types;
- airway segments with direction, upper and lower limits, and ideally minimum enroute altitudes;
- a build script in `scripts/` that writes the same shapes, so the tools don't change;
- a `data-meta.ts` record with the licence.
