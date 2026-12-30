# Tool guide

What each public tool returns, how it works, its sources and its limits, with examples. The parameters of every tool (types, bounds, defaults) are in the generated [tool reference](tools-reference.md); the flight-planning calculators have their own guide, [flight-planning-tools.md](flight-planning-tools.md), and so do [calculate_e6b](e6b-tool.md) and the [visualization tools](visualization-tools.md).

Every tool returns `{ success: true, data }` or `{ success: false, error }`, and never throws. Call it through the `handlers` map (`await handlers.get_metar_taf({ icao: "LLBG" })`) or through MCP.

## Weather & Environment

Every value comes from a named source; nothing is estimated where a source has no data.

<a id="retries"></a>**Retries:** a request to aviationweather.gov, Open-Meteo or SkyLink, or for a chart, that ends in a connection error, a timeout or HTTP 429, 502, 503 or 504 is made once more, after its `Retry-After` (at most 5 s) or 1 s. It is not repeated when the first try took over 20 s. Data that is still missing after that is reported as missing.

### `get_metar_taf`

Latest METAR and current TAF from NOAA's Aviation Weather Center (aviationweather.gov), raw and decoded.

| Parameter        | Type             | Notes                                                                                                                                                                                  |
| ---------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `icao`           | 4 letters/digits | Uppercased                                                                                                                                                                             |
| `metarHistoryHr` | 1–24, default 1  | Earlier METARs in `metarHistory`, observed within this many hours of the latest. The latest is always returned, even when just over an hour old (hourly stations report at :51 or :53) |

Returns `{ icao, station, metar, metarHistory, taf, notes, source }`.

- `metar`: `raw`, `observedAtUtc`, `directionDeg`, `isVariable`, `speedKt`, `gustKt`, `visibilitySm`, `isOrMore` (for "10+"), `temperatureC`, `dewpointC`, `altimeterHpa`, `verticalVisibilityFt`, `weather`, `clouds` (`cover`, `baseFt`, `cloudType`), `ceilingFt` (lowest BKN/OVC layer or vertical visibility, 14 CFR 1.1) and `flightCategory` (AC 00-45H).
- `taf`: `raw`, issue and validity times, and `periods` (`fromUtc`, `toUtc`, `changeIndicator`, `changeCompleteUtc` (BECMG only: when the change is complete), `probabilityPct`, the same wind and visibility fields, `verticalVisibilityFt`, `weather`, `clouds`, `ceilingFt`, `windShearHeightFt`).
- Fails only when the station has neither report; a missing one is named in `notes`.

```ts
await handlers.get_metar_taf({ icao: "LLBG" });
```

### `get_weather_forecast`

Hourly model forecast from Open-Meteo (best-match models) for up to 10 airports or points. Model output, not a TAF.

| Parameter            | Type                                                   | Notes                                                           |
| -------------------- | ------------------------------------------------------ | --------------------------------------------------------------- |
| `locations`          | 1–10 of `{ icao }` or `{ latitude, longitude, name? }` | An ICAO is resolved from the bundled airport database           |
| `startUtc`, `endUtc` | ISO-8601?                                              | Default the next 6 hours; at most 48 hours, up to 16 days ahead |

Returns per location `hours[]`: `timeUtc`, `temperatureC`, `dewpointC`, `windDirectionDeg`, `windSpeedKt`, `windGustKt`, `visibilitySm`, `cloudCoverLowPct` / `MidPct` / `HighPct`, `precipitationMm`, `pressureMslHpa`, `freezingLevelFt`, `weatherCode` and `weather` (WMO code 4677 text); and a `summary`: the strongest wind and gust, lowest visibility, most precipitation and lowest freezing level (each with its time), and `weatherHazards` (thunderstorm, freezing precipitation, fog, snow). Cloud layers and ceilings are not given: the model has cover per level band, not cloud bases.

```ts
await handlers.get_weather_forecast({ locations: [{ icao: "LLBG" }, { icao: "LCLK" }] });
```

### `calculate_forecast_accuracy`

How the surface wind forecast one day ahead compared with the METARs at an airport, over past months or years. Use it to judge how far to trust the next model forecast there.

**It scores a weather model, not the TAF.** The forecast is what Open-Meteo's best-match models had predicted 24 hours before each hour ([Previous Runs API](https://open-meteo.com/en/docs/previous-runs-api), from January 2024). The observations are the routine METARs in the [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/) archive.

| Parameter              | Type          | Notes                                                                          |
| ---------------------- | ------------- | ------------------------------------------------------------------------------ |
| `icao`                 | string        | An airport that issues METARs                                                  |
| `startDate`, `endDate` | `YYYY-MM-DD`? | UTC, both included. Default the two years up to yesterday; at most 3 years     |
| `minSampleCount`       | number?       | Default 100: groups with fewer hours are flagged                               |
| `minDirectionWindKt`   | number?       | Default 5: direction is compared only when both winds are at least this strong |

Each full hour is compared with the METAR nearest to it (05:50 stands for 06:00). Returns `overall` and `blocks[]`, one per `season` (`dec_feb`, `mar_may`, `jun_aug`, `sep_nov`, the same in both hemispheres) and 6-hour UTC block (`hoursUtc`, e.g. `12-18`), each with:

- `sampleCount` and `hasFewSamples`;
- `meanForecastSpeedKt` and `meanObservedSpeedKt`;
- `speedBiasKt`, forecast minus observed: **negative means the forecast was too low**;
- `speedMeanAbsoluteErrorKt`, the mean size of the error, whichever way;
- `directionBiasDeg` (positive: the forecast was clockwise of the wind), `directionMeanAbsoluteErrorDeg`, `directionSampleCount` and `hasFewDirectionSamples`.

`hoursInPeriod`, `hoursWithoutForecast` and `hoursWithoutMetar` show how much could be compared. An airport that closes at night has few METARs then.

Limits: wind only, no gusts. The figures are averages, so one day can be much further off. Hours next to each other are alike, so 100 hours are far fewer than 100 independent cases. The models behind the forecast change over the years. The METAR archive drops many connections, so the tool opens its connection in up to 8 short attempts, then reports an error; results are kept in memory for a day.

```ts
await handlers.calculate_forecast_accuracy({ icao: "LLBG" });
// 2024-12-29 to 2026-12-28: 17,453 hours, speedBiasKt -2.7; jun_aug 12-18 UTC: forecast 5.7 kt, observed 9.5 kt
```

### `check_precipitation`

Precipitation in the latest RainViewer radar composite within a radius of a point. Every radar pixel within the radius (zoom 7, about 1.2 km) is classified against RainViewer's colour table (rain or snow, dBZ range) and its coverage mask.

| Parameter   | Type              | Notes              |
| ----------- | ----------------- | ------------------ |
| `latitude`  | ±85               | Web Mercator limit |
| `longitude` | ±180              |                    |
| `radiusNm`  | 1–100, default 25 |                    |

Returns `frameTimeUtc`, `radarCoveragePct` (0 means no radar there, not "dry"), `hasPrecipitation`, `precipitationPct`, `intensityPct` (`light` <30, `moderate` 30–40, `heavy` >40–50, `extreme` >50 dBZ: the ATC terms of FAA InFO 07008 / AIM), `snowPct`, `unclassifiedPct`, `maxReflectivityDbz`, `maxIntensity`, `nearestPrecipitation` and `nearestHeavyPrecipitation` (`distanceNm`, `bearingDeg`, `intensity`), `notes` and `attribution`. RainViewer's free API is for personal and educational use and shows the last 2 hours only.

```ts
await handlers.check_precipitation({ latitude: 32.0, longitude: 34.9, radiusNm: 25 });
```

### `calculate_cloud_base`

Base of convective (cumuliform) cloud from the surface temperature–dew point spread: 400 ft per °C (2.5 °C per 1,000 ft, FAA-H-8083-25 Pilot's Handbook of Aeronautical Knowledge, Weather Theory). No network.

| Parameter          | Type    | Notes                  |
| ------------------ | ------- | ---------------------- |
| `temperatureC`     | −60–60  |                        |
| `dewpointC`        | −80–60  | At most `temperatureC` |
| `fieldElevationFt` | number? | Adds `cloudBaseFtMsl`  |

Returns `spreadC`, `cloudBaseFtAgl`, `cloudBaseFtMsl`, `method` and `notes` (a spread of 1 °C or less says the air is near saturation; stratiform and frontal cloud do not follow the rule).

```ts
await handlers.calculate_cloud_base({ temperatureC: 25, dewpointC: 15, fieldElevationFt: 135 });
// spread 10 °C → 4,000 ft AGL, 4,140 ft MSL
```

### `calculate_rvr_conversion`

Converts between reported meteorological visibility and RVR by ICAO Doc 9365 (Manual of All-Weather Operations) Appendix E, Table E-1: CMV (converted meteorological visibility, a value equivalent to an RVR) = visibility × factor. No network.

| Lighting in operation (`lighting`)                            | Day | Night          |
| ------------------------------------------------------------- | --- | -------------- |
| `high_intensity`: high intensity approach and runway lighting | 1.5 | 2.0            |
| `other`: any other lighting installation                      | 1.0 | 1.5            |
| `none`                                                        | 1.0 | not applicable |

Give `visibilityM` for `cmvM`, `requiredRvrM` for `minimumVisibilityM` (RVR ÷ factor, rounded up to the metre), or both for `meetsMinimum`. Not permitted (`isConversionPermitted: false`, with `reasons`) for a required RVR below 800 m or with no lighting at night. Every result lists the `conditions` the tool cannot see: not for take-off, and not when RVR is reported ("RVR more than …" does not count as reported). Doc 9365 does not define night; `get_sunrise_sunset` gives civil twilight. Method, examples and validation: [rvr-conversion.md](rvr-conversion.md).

```ts
await handlers.calculate_rvr_conversion({
  visibilityM: 1000,
  requiredRvrM: 1500,
  lighting: "high_intensity",
  period: "night",
});
// factor 2.0, cmvM 2000, minimumVisibilityM 750, meetsMinimum true
```

### `get_winds_aloft`

Forecast wind and temperature at a flight level from NOAA GFS through Open-Meteo. The flight level's ICAO standard-atmosphere pressure is bracketed by two GFS pressure levels and the wind components and temperature are interpolated in ln(p).

| Parameter     | Type                                           | Notes                                                    |
| ------------- | ---------------------------------------------- | -------------------------------------------------------- |
| `points`      | 1–20 of `{ latitude, longitude, identifier? }` |                                                          |
| `flightLevel` | 10–530                                         | e.g. 340                                                 |
| `timeUtc`     | ISO-8601?                                      | Default the current hour; 24 hours back to 16 days ahead |

A request that fails in passing is retried once (see [Retries](#retries)). Returns per point `windDirectionDeg` (true), `windSpeedKt`, `temperatureC`, `isaDeviationC`; a `summary` (vector-mean wind, strongest wind); `chart`, the URL of a wind/temperature chart that shows the points, for reference (WAFC London on ippc.no when every point is on it, otherwise NOAA AWC; `get_weather_chart` returns the image); `method` and `source`.

```ts
await handlers.get_winds_aloft({
  points: [{ latitude: 32.0, longitude: 34.9, identifier: "LLBG" }],
  flightLevel: 340,
});
```

### `analyze_sigwx_charts`

Returns the WAFS significant-weather (SIGWX) chart for a route **as an image for the calling model to read**, with a reading guide that names the route, and the official SIGMETs in force near it. No key: the model that calls the tool does the reading (until 3.1.0 an OpenAI model read it here). Whatever the model reports is an interpretation of the official chart, not official data.

| Parameter        | Type                                                                                            | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `routePoints`    | 1–50 of `{ latitude, longitude, identifier? }`                                                  |                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `chartArea`      | `eur` (default) / `middle_east` / `nat` / `a` `b1` `c` `d` `e` `f` `g` `h` `i` `j` `m` / `auto` | `eur`: the AWC EUR FL100–450 chart, falling back to WAFC London EUR via en.vedur.is; `middle_east`: AWC MEA chart; `nat`: AWC North Atlantic FL100–450; a WAFS area letter: AWC's high-level chart of that ICAO area (FL250 and up; h North Atlantic, i North Pacific, m Pacific, d Asia, e Asia–Australia); `auto`: the smallest high-level area holding every route point, named in a note (the call fails when none holds them all) |
| `validTimeUtc`   | ISO-8601?                                                                                       | Picks the nearest 00/06/12/18 en.vedur.is chart when falling back; compare with the chart's printed valid time                                                                                                                                                                                                                                                                                                                         |
| `sigmetRadiusNm` | 0–200, default 50                                                                               |                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `includeImage`   | boolean, default true                                                                           | `false`: URL and metadata only, for clients that cannot show images                                                                                                                                                                                                                                                                                                                                                                    |

A chart file whose `Last-Modified` is more than 30 hours old is skipped as stale (the next candidate is tried; the tool fails if none is current). Returns `chart` (`url`, `area`, `levels`, `issuer`, `slotUtc`, `lastModifiedUtc`, `isImageIncluded`), `images` (one `ToolImage`: `mimeType`, base64 `data`, `title`), `readingGuide`, `sigmets` (official SIGMETs in force within `sigmetRadiusNm` of the route track, sampled every 10 nm) and `notes`. Through MCP or `toAnthropicToolResult` the image arrives as an image block.

```ts
await handlers.analyze_sigwx_charts({
  routePoints: [
    { latitude: 32.0, longitude: 34.9, identifier: "LLBG" },
    { latitude: 37.9, longitude: 23.9, identifier: "LGAV" },
  ],
});
```

### `get_weather_chart`

Fetches official WAFS charts and returns them as images for the calling model to read, with a reading guide (what to look for, how wind barbs and temperatures are drawn).

| Parameter      | Type                                                                  | Notes                                                                                            |
| -------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `chart`        | `sigwx` / `winds_aloft`                                               |                                                                                                  |
| `routePoints`  | up to 50 of `{ latitude, longitude, identifier? }`                    | Chooses the wind chart that shows every point                                                    |
| `area`         | `a` `b1` `c` `d` `e` `f` `g` `h` `i` `j` `m`?                         | `winds_aloft`: a NOAA AWC WAFS area instead of choosing (c = Europe, Africa and the Middle East) |
| `flightLevels` | 1–3 of 10–630                                                         | Required for `winds_aloft`; each uses the nearest published chart level, noted when it differs   |
| `chartArea`    | `eur` (default) / `middle_east` / `nat` / a WAFS area letter / `auto` | `sigwx`: as in `analyze_sigwx_charts`                                                            |
| `validTimeUtc` | ISO-8601?                                                             | Default the current time                                                                         |
| `includeImage` | boolean, default true                                                 | `false`: URLs and metadata only                                                                  |

**Which wind chart.** WAFC London's EUR/NAT chart (ippc.no; FL050–FL390 at ten levels; fixed 00/06/12/18 UTC T+24 charts) when every point lies on it. Its south-east edge is around Crete and Rhodes, so a route touching Cyprus or Israel is not on it. Otherwise the smallest NOAA AWC WAFS area that holds every point (Mercator areas before the polar ones): FL050, 100, 180, 240, 300, 340, 390, 450 and 630, forecasts F06–F36 from the latest run. The run is inferred from the time (files appear about 4 hours after it) and confirmed from the file's `Last-Modified`; the forecast hour whose valid time is nearest `validTimeUtc` is used, with a note when it is more than 3 hours away. Read the valid time printed on the chart.

Returns `charts[]` (`title`, `url`, `kind`, `source`, `area`, `flightLevel`, `requestedFlightLevel`, `runUtc`, `validUtc`, `lastModifiedUtc`, `isImageIncluded`), `images`, `readingGuide` and `notes`. Images stop at 3.5 MB in total per response (a chart is 0.2–0.6 MB); later charts keep their URL with a note. Charts are cached for 10 minutes. Image types are read from the bytes: AWC's SIGWX ".gif" files are PNGs and ippc.no labels its PNGs `image/tiff`.

```ts
await handlers.get_weather_chart({
  chart: "winds_aloft",
  routePoints: [
    { latitude: 32.0, longitude: 34.9, identifier: "LLBG" },
    { latitude: 37.9, longitude: 23.9, identifier: "LGAV" },
  ],
  flightLevels: [100, 340],
});
```

### `detect_weather_hazards`

Weather hazards at and around an airport, from official reports only (NOAA Aviation Weather Center). No risk score and no recommendations: each hazard carries its source and raw text.

| Parameter        | Type                | Notes                         |
| ---------------- | ------------------- | ----------------------------- |
| `icao`           | 4 letters/digits    |                               |
| `radiusNm`       | 10–300, default 100 | For SIGMETs and pilot reports |
| `pirepHistoryHr` | 1–12, default 3     |                               |

Hazard sources:

- **METAR:** thunderstorm, freezing precipitation or fog, hail, ice pellets, squall, funnel cloud, volcanic ash, dust or sand storm (with + / − / VC); cumulonimbus; IFR or LIFR conditions; a runway wind-shear group; gusts.
- **TAF:** the same phenomena, IFR / LIFR conditions and low-level wind shear per period, for periods that have not ended.
- **`worse_than_forecast`:** the METAR's flight category is worse than every TAF period in force at its time.
- **SIGMETs** (international and US) whose area is within `radiusNm` of the station.
- **Pilot reports** of moderate or greater turbulence or icing (MOD, SEV, EXTM, HVY) within `radiusNm`, both reported layers of each, with the layer's base and top when given and the distance from the station.

Returns `{ icao, station, metar, taf, hazards[] (type, source, description, intensity, timeUtc, validToUtc, distanceNm, baseFt, topFt, raw), countsBySource, pirepsConsidered, summary, unavailable, source }`. A source that fails is listed in `unavailable`; the others still report.

```ts
await handlers.detect_weather_hazards({ icao: "LLBG" });
```

### `get_briefing_changes`

What changed since an earlier briefing: TAFs, SIGMETs and NOTAMs, plus reports that are missing or overdue. The tool stores nothing. aviationweather.gov gives the TAFs and SIGMETs in force at a past time; NOTAM sources don't, so NOTAMs are compared with the IDs of an earlier answer.

| Parameter         | Type                         | Notes                                                                                              |
| ----------------- | ---------------------------- | -------------------------------------------------------------------------------------------------- |
| `icaos`           | 1–12 codes                   | Airports                                                                                           |
| `sinceUtc`        | ISO 8601                     | Time of the earlier briefing, at most 30 days ago                                                  |
| `firIcaos`        | up to 12 codes?              | FIRs whose NOTAMs are compared too                                                                 |
| `routePoints`     | points?                      | SIGMETs are looked for along these legs too. Default: `flight.routePoints`, else the airports only |
| `sigmetRadiusNm`  | default 100                  | Distance from the airports and the route                                                           |
| `previousNotams`  | `{ icao, ids[], source? }[]` | `notamIds` of an earlier answer. Without it NOTAMs are not compared                                |
| `flight`          | as in `get_notams`           | New NOTAMs that can't match the flight move to `newDropped` with the reason                        |
| `preferredSource` | `auto`, `skylink`, …         | As in `get_notams`                                                                                 |
| `maxResults`      | 1–500, default 50            | New NOTAMs returned, most relevant first; `newCount` counts them all                               |

Returns `{ sinceUtc, checkedAtUtc, hasChanges, changeCounts, tafs, sigmets, notams, notamIds, reportIssues, unavailable, notes, source }`.

- **`hasChanges`** is `true` when anything changed, `false` when everything was compared and nothing did, and `null` when nothing was found but something could not be compared (see `unavailable` and `notes`).
- **`tafs`**, one per airport: `status`, `isSignificant`, issue times, the hours compared, `differences` and the raw texts.
  - `status` is `unchanged`, `reissued`, `amended`, `cancelled`, `new`, `missing` (there was one, now there is none), `none` (neither time) or `not_compared` (the source failed).
  - `differences` lists only what meets the ICAO Annex 3 criteria for amending a TAF (Appendix 5, 1.3), from now to the end of the hours both TAFs cover: `fromUtc`, `toUtc`, `kind` (`prevailing`, or `temporary` for TEMPO and PROB groups), `element` (`wind`, `visibility`, `ceiling`, `weather`), `previous` and `current`. While a BECMG is under way both states are possible, so a difference counts only when no state of one TAF matches a state of the other. Hours only the new TAF covers are in its raw text.
- **`sigmets.changes`**: `new`; `renewed` (same FIR and hazard within 100 NM of the earlier area, or the same volcano or cyclone: this tool's own rule; `previousRaw` has the earlier one); `ended` (gone before its end time); `expired`. `unchangedCount` counts the rest.
- **`notams`**: `new` (category, `replacesId`, and `relevance` with a `flight`; no `geo`), `newCount`, `isTruncated`, `newDropped`, `gone` and `comparedIcaos`. `gone` stays empty for a location whose answer is incomplete or came from another source than before.
- **`notamIds`**: every NOTAM listed now, for the next call. A location that failed keeps its earlier IDs.
- **`reportIssues`**: a METAR older than 75 minutes, a TAF older than its issue cycle (3 hours when valid under 12 hours, else 6) plus an hour, or none at all. A station may also be closed at that hour, or issue no TAF.

```ts
const first = await handlers.get_briefing_changes({
  icaos: ["LLBG", "LGAV"],
  firIcaos: ["LCCC"],
  sinceUtc: "2026-12-29T06:00:00Z",
});
// Later: what changed since the first check
await handlers.get_briefing_changes({
  icaos: ["LLBG", "LGAV"],
  firIcaos: ["LCCC"],
  sinceUtc: first.data.checkedAtUtc,
  previousNotams: first.data.notamIds,
});
```

### `generate_weather_charts`

Lays out chart images (SIGWX, wind charts) as an HTML fragment with titles, validity, captions and sources, images embedded as data URLs. Only https URLs on `ippc.no`, `vedur.is` and `aviationweather.gov` (and their subdomains) are fetched, through `safeFetch` with a 4 MB cap and an image-type check (PNG, GIF, JPEG, WebP). Any other URL is not fetched and goes to `skippedCharts`; a chart that fails to load becomes a link.

| Parameter | Type                                                       | Notes |
| --------- | ---------------------------------------------------------- | ----- |
| `charts`  | 1–8 of `{ title, url, validTime?, source?, description? }` |       |

Returns `{ formattedHtml, charts[] (title, url, validTime, isEmbedded, lastModifiedUtc, note), skippedCharts[] (title, url, reason) }`. `formattedHtml` can go into the briefing's `weatherCharts`.

```ts
await handlers.generate_weather_charts({
  charts: [
    {
      title: "SIGWX EUR FL100-450",
      url: "https://aviationweather.gov/data/products/fax/F24_sigwx_mid_eur.gif",
    },
  ],
});
```

### `generate_flight_briefing`

A complete printable pre-flight briefing for a flight given inline (the `flight` object of [`generate_flight_plan`](#generate_flight_plan)). **Every section is in it by default**, in this order, and only `excludeSections` leaves one out: flight identification, route summary (departure and destination side by side, alternates, cruise, route, ICAO message), navigation log, weight and balance, fuel summary, weather (METAR/TAF), weather charts, NOTAMs, crew notes (an empty box to write in when none are given) and the ICAO flight plan form.

What the caller passes is used as it comes; what it does not pass, the briefing fetches or computes. From the aircraft type, date/time and route alone it plans the nav log, fuel and times, and weight and balance on the type's profile (once `loading` gives the people, baggage and fuel), as the original ai-aero-tools did:

- **Weather and NOTAMs**: the `get_metar_taf` / `get_notams` output when given, else fetched per airport (departure, destination, alternates, and up to 8 en-route alternates from the flight's Field 18 `RALT/`, e.g. `RALT/EINN BIKF CYQX`; ZZZZ and names without a code skipped). A failed fetch goes into that airport's `notes`, printed in its block; the briefing still renders. An empty NOTAM list that may be incomplete reads "No NOTAMs found …; the list may be incomplete", never "No NOTAMs in force or upcoming". A NOTAM that has not started yet is headed "UPCOMING, from" and its start time. NOTAMs from Notamify carry a note that they cover today and tomorrow only.
- **Navigation log**: `navLog` when given, else planned from the flight: `routeString` expanded from the bundled data (airways into their fixes, Item 15 coordinates read; speed/level changes, `DCT` and SID/STAR names skipped, and a point not in the data skipped with a note), `cruiseLevel` (`F`, `A`, `S`, `M`; not `VFR`), `cruiseTasKt` (or `cruiseMach` at the forecast temperature), and GFS winds and temperatures (`get_winds_aloft`'s source) along the route and at the alternate (up to 19 route points when they lie no more than 150 NM apart on average; otherwise a position about every 150 NM, at most 59, fetched 20 at a time, one request after another), at FL050, 100, 180, 240 and 300 below the cruise level, the cruise level and the alternate's level, interpolated by altitude; each leg flown in the forecast nearest its midpoint. Without winds (a forecast more than 16 days ahead, or the fetch failed after one retry on HTTP 429 or 503) it is planned in still air, with a note on the page; a level that fails alone is replaced by the nearest one, with a note. Every figure in `performance` is used as given: the cruise power setting (`powerSetting` label, `tasKt`, `fuelFlowPph`; its TAS replaces the flight's filed speed for planning, with a note when they differ), climb (`tasKt`, `rateFpm`, `fuelFlowPph`), descent (`tasKt`, `rateFpm` or `angleDeg`, `fuelFlowPph`), step climbs (`cruiseSegments`, as `generate_nav_log` takes them; their levels' winds are fetched too) and airport elevations. A level change in the route string (`DOGAL/N0490F370`) without `cruiseSegments` is planned at `cruiseLevel` throughout, with a note and a `missingData` item. For the rest the original tool's defaults stand in, each named in a "Defaults used" note and in `missingData`: 1,500 fpm climb at 75 % of cruise TAS (85 % above 300 kt), descent on a 3° path at 90 % (95 %), climb fuel 1.3 × and descent fuel 0.5 × cruise, elevations from aviationweather.gov (0 ft when unknown). The alternate is flown direct at `fuelPlan.alternateCruiseLevel`, or by default at about 100 ft per nm of the alternate leg (at least 3,000 ft, never above the cruise level), named in a note and in `missingData`. When a leg is too short to climb and descend at its level, the alternate is planned lower; failing that the alternate, then climb and descent, are dropped, each with a note.
- **Fuel**: `compliance.fuel` (via `check_flight_compliance`, any of its fuel policies: FAR 91 / 121 / 135, 121.645(b) flag, ICAO / EASA) when given, with its verdict, taxi fuel and notes; else the fuel along the nav log at `performance.cruise.fuelFlowPph`, or the type's typical cruise fuel flow (flagged as unverified: jets from EUROCONTROL's table in the EMEP/EEA Guidebook 2023, others from the original reference table). Contingency defaults to 5 % and the final reserve to 30 min (VFR) or 45 min (IFR), each named in a note. Fuel on board is `fuelPlan.fuelOnboardLbs`, else `loading.fuelGal`, else the flight's endurance (E/) at the cruise fuel flow. Each line shows its time at the cruise fuel flow.
- **Weight and balance**: `weightBalance` when given, else computed from `loading` (the input of `calculate_weight_balance`). With no `aircraftModel` or `aircraft`, the profile is the built-in one for `flight.aircraftType` (verified for the C152, C172, C182 and PA-28, typical for the other 24 types; weights only for the B744 and B748), and an omitted empty weight takes the profile's typical one. Without `tripFuelGal`, the landing condition uses the nav log's trip fuel.
- **Weather charts**: `weatherCharts` when given, else, when every airport is in Europe or the Middle East, the SIGWX chart for each area the flight's airports are in (EUR: B, E, L, U; Middle East: H, O, LL, LC) and the WAFS wind/temperature chart nearest the cruise level (WAFC London for Europe; NOAA AWC area C when an airport is in the Middle East). Otherwise (a long-haul flight such as EGLL–KJFK) the high-level SIGWX chart and the AWC wind chart of the smallest WAFS area holding the departure, destination and alternate (area H for EGLL–KJFK); when no area holds them all, the section says so. Charts are fetched from the allowlisted chart hosts and embedded. A chart that does not load, or is more than 30 hours old, is shown as a link with the reason.

- **Oceanic and diversions**: only when `pet`, `oceanicTrack` or `countriesCrossed` is given, after the fuel section. The track (its points, levels, validity, and reminders labelled as such: validity against the estimate for its first oceanic point, the message remarks), the ETP table, and the countries overflown (land boundaries, not FIRs). Nothing in it is computed.

A section that cannot be computed stays in the document with a "Not computed: needs …" box, and is listed in `incompleteSections` and `notes`.

**`missingData`** lists what the user could supply, each item `{ section, ask, isRequired }`, where `ask` is a phrase for the agent to put to the user ("the loading of the C650: weight in pounds at each station used (pilot, copilot, …) and fuel in US gallons"). `isRequired` items left a section incomplete. The others replaced a typical or default value: the type's fuel flow, the alternate's level, the empty weight, an airport elevation, the fuel on board, an IFR alternate, flight plan fields. They are also printed in the section's "Check" box. The agent asks the user for them and generates the briefing again with the answers.

| Parameter          | Type                               | Notes                                                                                                                                                                                                                                                   |
| ------------------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flight`           | flight object                      | Required; see `generate_flight_plan`                                                                                                                                                                                                                    |
| `fuelPlan`         | object?                            | `fuelOnboardLbs?`, `alternateCruiseLevel?`, `contingencyPercent?` (5), `finalReserveMin?` (30 VFR, 45 IFR)                                                                                                                                              |
| `performance`      | object?                            | `cruise { powerSetting?, tasKt?, fuelFlowPph? }`, `cruiseSegments?`, `climb { tasKt?, rateFpm?, fuelFlowPph? }`, `descent { tasKt?, rateFpm? or angleDeg?, fuelFlowPph? }`, `departureElevationFt?`, `destinationElevationFt?`, `alternateElevationFt?` |
| `loading`          | `calculate_weight_balance` input?  | `stationLoads`, `fuelGal`; `aircraftModel` or `aircraft` (default: the profile of `flight.aircraftType`); `emptyWeightLbs`, `emptyArmIn` (default: typical); `profileOverrides?`; `taxiFuelGal?`, `tripFuelGal?`                                        |
| `metarTaf`         | `get_metar_taf` outputs?           | Up to 12 (departure, destination, alternates, RALT/ en-route alternates); airports not listed are fetched                                                                                                                                               |
| `notams`           | `get_notams` outputs?              | Up to 12; airports not listed are fetched                                                                                                                                                                                                               |
| `navLog`           | `generate_nav_log` output?         | Embedded instead of the briefing's own nav log; `totals` and `fuel` used when present                                                                                                                                                                   |
| `compliance`       | `check_flight_compliance` output?  | Verdict, failed checks and regulatory fuel                                                                                                                                                                                                              |
| `weightBalance`    | `calculate_weight_balance` output? | Embedded instead of the W&B computed from `loading`                                                                                                                                                                                                     |
| `weatherCharts`    | `generate_weather_charts` output?  | Embedded instead of the charts the briefing fetches                                                                                                                                                                                                     |
| `pet`              | `calculate_pet` output?            | Its `etps`, as a table in the oceanic and diversions section (the critical scenario of each pair in bold)                                                                                                                                               |
| `oceanicTrack`     | a `get_oceanic_tracks` track?      | `id`, `direction`, `waypoints`, levels, and the message's `validFromUtc`, `validToUtc`, `issuedBy`, `remarks` when known                                                                                                                                |
| `countriesCrossed` | `find_enroute_route` output?       | Each country overflown, with its entry distance                                                                                                                                                                                                         |
| `crewNotes`        | text?                              | Up to 5,000 characters                                                                                                                                                                                                                                  |
| `excludeSections`  | section names?                     | `flight_summary`, `route_summary`, `nav_log`, `weight_balance`, `fuel`, `oceanic`, `weather`, `weather_charts`, `notams`, `crew_notes`, `flight_plan_form`; an excluded section is neither fetched nor computed                                         |

Returns `{ flight, icaoMessage, missingFields, airports, compliance, sections, incompleteSections, missingData, navLog { totals, source }, fuel, weightBalance { isWithinLimits, takeoffWeightLbs, source }, notes, generatedAtUtc, formattedHtml }` (`source` is `given` or `computed`). Each airport: `role`, `icao`, `name` (bundled database), `weather { metar, taf, source }`, `notams { source, isPossiblyIncomplete, notams[] }` with each NOTAM's `category` and `notes`.

- **NOTAM categories** come from the ICAO NOTAM Code (Doc 8126): runway, movement area, threshold, aerodrome, rescue and fire fighting, fuel (MR, MA, MT, FA, FF, FU), ILS/MLS (I) and en-route navaids (N) with an out-of-service condition (LC, AS, AU, AW, AC) are `critical`; taxiways, aprons and stands are `operational`; `K` checklists are `informational`; an `XX` subject or condition falls back to rules on the text (closed runway or aerodrome, unserviceable ILS/VOR/NDB/DME). Critical and operational NOTAMs are shown in full, informational ones up to 20, with a count of the rest.
- **Embedded documents** are sanitized (`sanitizeEmbeddedHtml`): scripts, event handlers, frames, remote images and CSS that loads URLs are removed; their own page header and footer are stripped.
- The ICAO flight plan form and message are built from `flight` (`icaoMessage` is null with `missingFields` when a mandatory field is missing).

```ts
const { data } = await handlers.generate_flight_briefing({
  flight: {
    aircraftId: "4XCGB",
    flightRules: "V",
    flightType: "G",
    aircraftType: "C172",
    wakeTurbulence: "L",
    departureIcao: "LLHZ",
    destinationIcao: "LLHA",
    offBlockTime: "0800",
    flightDate: "2026-12-10",
    cruiseTasKt: 110,
    cruiseLevel: "A035",
    routeString: "DCT",
  },
  fuelPlan: { finalReserveMin: 45 },
  performance: { cruise: { powerSetting: "65 % / 2400 rpm", tasKt: 110, fuelFlowPph: 51 } },
  loading: {
    emptyWeightLbs: 1680,
    emptyArmIn: 39.6,
    stationLoads: [{ station: "frontSeats", weightLbs: 340 }],
    fuelGal: 40,
  },
  crewNotes: "Two circuits at Haifa before the full-stop landing.",
});
// data.sections (all ten), data.incompleteSections ([] here), data.missingData, data.formattedHtml
// The C172's verified C172S profile is used; leave out fuelPlan and loading and the briefing still
// plans the nav log and fuel (typical 54 pph) and asks for the loading in missingData.
```

---

## Navigation & Routing

**Bundled data, no network** (except the terrain tiles of `calculate_minimum_safe_altitude` and the track feed of `get_oceanic_tracks`; `generate_nav_log` uses no data at all). The airway graph and the waypoint database are frozen snapshots: their source, airac.net, is discontinued. The graph has fixes and airways worldwide but is most complete for Europe, the Middle East, North Africa and Asia. The supplement (`airway-supplement.json`, rebuilt each AIRAC cycle) adds what the snapshot lacks, from FAA NASR (public domain): every US airway with its minimum enroute and maximum authorised altitudes, the North American Routes (NARs) between the North Atlantic entry and exit points and the coast, and the oceanic routes; and, from the UK and Irish AIP, the North Atlantic entry points and the free-route airspace (each area's legal direct legs between published FRA points, within its levels). Elsewhere (Canada's domestic airways, for example) airways can be missing or disconnected, so a route can be longer than the one ATC would give (a note says so when it is more than 25 % longer than the great circle). Outside the US the graph has upper limits only. Entries at exactly 0°N 0°E (placeholders for a missing position) are dropped on load.

**Point kinds.** The waypoint database's own type labels are unreliable, so each entry's `kind` follows the ICAO naming rules: five-letter name-codes are fixes (Annex 11, Appendix 2), two- or three-letter identifiers are navaids (`ndb` or `vhf_navaid`; the data does not tell VOR, DME and TACAN apart), and a four-character identifier in the airport database is an `airport`. Israeli CVFR points have kind `cvfr`. Many identifiers exist in several places: a radius search or a `latitude`/`longitude` ranks them, and a route takes the copy nearest the neighbouring point (and says so in `notes`).

**Magnetic values** come from the World Magnetic Model WMM2025 (NOAA NCEI / BGS, public domain), valid 2025.0–2030.0; outside that window, and in the WMM blackout zone near the magnetic poles (horizontal field below 2,000 nT), they are `null`. Magnetic = true − variation (east positive). A leg's variation is taken at its midpoint.

**Metadata.** Every result has `notes` and `metadata: { sources: DataProvenance[], magneticModel }`; staleness warnings are repeated in `notes`.

```ts
type DataProvenance = {
  dataSource: string; // e.g. "bundled_airway_graph"
  dataBuiltAt: string; // ISO 8601
  airacCycle: string | null; // AIRAC cycle the data was built in, e.g. "2604"
  staleData: { cyclesBehind: number; warning: string } | null; // set when > 2 cycles old
};
```

### `find_enroute_route`

Shortest airway route through two or more points: A\* over the bundled airway graph, leg by leg. An endpoint that is not on the graph (an airport, usually), or whose same-named graph fix is more than 5 nm away (the graph is keyed by bare identifier), joins an airway fix within 200 nm by a direct leg. The candidates at each end are the eight nearest and the eight that lead best toward the other end; of the pairs that share a connected piece of the graph, the eight cheapest by great circle are searched and the shortest route wins. A North Atlantic entry or exit point that only North American Routes link to the coast (DOVEY, for example) may also be joined direct from a nearby fix, as a clearance into oceanic airspace is. Where no airway connects the two sides (an ocean), each side is flown on its airways toward the other and the gap is flown direct. No SIDs or STARs.

Oceanic tracks: pass the track's points as waypoints, by name or as coordinates, e.g. a NAT track `["EGLL", "DOGAL", "54N020W", "54N030W", "53N040W", "51N050W", "PORTI", "KJFK"]` (`get_oceanic_tracks` gives the tracks in force). A leg to or from a coordinate point is flown direct, as cleared; the North American Routes and the airways take over at the North American coast (`JANJO N708B MIILS DCT KAYCC …`). On the European side the boundary points join the UK and Irish free-route airspace: the route is flown `DCT` between published FRA points, as a flight plan would be (`DOGAL DCT SLANY DCT FADZU DCT ARPAK N80 …`, crossing between areas at a point on their common boundary), and then on airways. Every Shanwick boundary point routes to and from the main European airports within 25 % of the great circle. A note says when a route uses free-route legs: the Route Availability Document (RAD), cross-border directs, role conditions by level and other states' free-route airspace (Brest, for example) are not checked, so validate the route with the flight planning system (IFPS). `airwayTypes` without `fra` leaves free-route legs out. The North Pacific fixed routes (R220, R580, A590 …) are in the graph; R220 ends at NIPPI, and the Japanese side is not linked to it.

| Parameter          | Type                                                              | Notes                                                                                                                                                                                      |
| ------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `waypoints`        | 2–20 identifiers                                                  | Airport ICAO codes, fixes, navaids or coordinates (`55N020W`, `5530N02000W`, ARINC `5520N`), in order; not the same point twice in a row                                                   |
| `cruiseAltitudeFt` | 1,000–60,000?                                                     | Leaves out segments whose published upper limit is lower, or (US airways) whose minimum enroute altitude is higher. If that leaves no path, the leg ignores the limits and `notes` says so |
| `cruiseLevel`      | `F350`, `A045`, `S1130`, `M0840`?                                 | Instead of `cruiseAltitudeFt`. China metric levels are flown at their published flight levels (AIP China ENR 1.7: `S1130` = FL371)                                                         |
| `airwayTypes`      | array of `jet`, `victor`, `tango`, `rnav`, `nar`, `fra`, `other`? | `nar`: North American Routes; `fra`: UK and Irish free-route legs. Segments of unknown type are kept                                                                                       |
| `avoidCountries`   | 1–30 ISO 3166-1 alpha-2 codes?                                    | Countries to stay out of, e.g. `["RU", "BY"]`: their land plus `avoidBufferNm` (below)                                                                                                     |
| `avoidBufferNm`    | 0–50, default 12                                                  | Margin around each avoided country, NM; 12 is the territorial sea a state's airspace covers                                                                                                |

Returns `{ routeString, legs, waypoints, totalDistanceNm, isDirectFallback, countriesCrossed, notes, metadata }`.

- `routeString`: ICAO flight-plan form (Doc 4444, Appendix 2, Item 15): point, airway or `DCT`, point, listing a point only where the airway changes; it starts and ends with the given ends (drop airport codes when filing).
- `legs[]`: `from`, `to`, `via` (airway or `DCT`), `distanceNm` (great circle), `trueCourseDeg` (initial, 001–360), `magneticVariationDeg`, `magneticCourseDeg`.
- `waypoints[]`: every point in order, airway fixes included, as `{ identifier, latitude, longitude }`.
- `isDirectFallback`: part of the route had no airway and is flown direct (an ocean, or no airway near a point). An unknown identifier is an error.
- `countriesCrossed[]`: each country whose land the route overflies, in order, as `{ code, name, entryDistanceNm, entry }` (the route is sampled every 5 nm; the sea between two coasts of one country counts once). Countries, not FIRs: use it as a first list of the states to plan for, and take FIR boundaries for `EET/` from the charts.

**Avoiding countries.** No public dataset of FIR boundaries allows reuse, so avoidance works on countries: Natural Earth 1:50m admin-0 polygons (public domain, about 1 km accuracy), each country's land plus `avoidBufferNm`. The search leaves out every airway segment and every join leg that comes within the margin; the margin is applied on a 0.1° grid and errs on the safe side by up to about 6 nm. The call fails, naming the leg, when the route still crosses an avoided country (a direct leg the search cannot bend), and when a given point lies inside one. Limits:

- Natural Earth draws de facto boundaries: Crimea is Russia, the Golan Heights Israel, Kashmir India. For a disputed area, avoid both countries.
- A closure can cover a whole FIR, over the high seas too, which a country's land and territorial sea do not: add intermediate waypoints where that matters.
- No closure is assumed or bundled. Look them up: EASA Conflict Zone Information Bulletins, FAA NOTAMs and SFARs (14 CFR part 91 subpart M), the state's own NOTAMs.

**Who decides what to avoid.** The caller: `avoidCountries` holds exactly what the agent or user passes, because these decisions belong to the authorities below and change with events.

1. **The state that owns the airspace.** Each state is sovereign over the airspace above its land and territorial sea (Chicago Convention, Art. 1) and may restrict or prohibit flight there (Art. 9). It says so by NOTAM and in its AIP.
2. **The state of the operator, for its own operators.** A state can bar its own operators from an area even where the airspace is open: the FAA by SFAR and flight-prohibition NOTAMs, the UK through the CAA and the Department for Transport, the EU through sanctions.
3. **Advice that does not bind by itself.** EASA's Conflict Zone Information Bulletins recommend against areas, and some national authorities make them binding. ICAO publishes risk guidance (Doc 10084) but closes no airspace.
4. **The operator and the pilot.** Within those rules, the operator assesses the risk (Doc 10084; for EU operators, EASA Air Ops), and the pilot in command has the final say (14 CFR 91.3).

**Who controls the airspace.** Control is not ownership. Air traffic services are given in flight information regions (FIRs), each run by an air navigation service provider a state designates. Over land a FIR usually follows the country. Over the high seas, ICAO regional agreements assign FIRs to states that provide the service without being sovereign there: Shanwick (UK and Ireland), Gander (Canada), New York and Oakland Oceanic (US), and Russian FIRs over the Arctic and the Pacific.

So avoiding a country covers that state's sovereign airspace (land plus the territorial sea that `avoidBufferNm` approximates), not the FIRs it controls over the high seas. Some closures and bans are drawn by FIR; where one is, add waypoints that keep the route clear of it.

```ts
await handlers.find_enroute_route({ waypoints: ["EDDF", "RKSI"], avoidCountries: ["RU", "BY"] });
// a route south of Russia; countriesCrossed has no RU or BY; notes name what was avoided
```

```ts
await handlers.find_enroute_route({ waypoints: ["LCLK", "LGAV"], cruiseAltitudeFt: 35000 });
// routeString: "LCLK DCT OTESA M601 EXELA UM601 RDS UL995 KEA UL607 ATV DCT LGAV"
```

### `get_oceanic_tracks`

The North Atlantic organised track system (NAT OTS) in force and the next set, from the FAA NOTAM Management Service's copy of the track messages (`nms.aim.faa.gov`, keyless, cached 10 minutes). Shanwick (EGGX) publishes the westbound tracks for the day, Gander (CZQX) the eastbound tracks for the night; each message comes in several parts, which the tool joins.

| Parameter   | Type                               | Notes                                   |
| ----------- | ---------------------------------- | --------------------------------------- |
| `direction` | `any`, `east`, `west`, default any | Only the tracks flown in that direction |

Returns `{ source, messages, trackCount, notes }`. Each message: `issuedBy` (`EGGX` / `CZQX`), `notamNumber`, `tmi` (track message identifier), `validFromUtc`, `validToUtc`, `tracks`, `remarks`. Each track: `id` (letter), `direction`, `waypoints` (entry point, coordinates such as `54N020W`, exit point), `eastFlightLevels`, `westFlightLevels`, `europeanRoutes`, `northAmericanRoutes`.

Route a track with `find_enroute_route({ waypoints: [departure, ...track.waypoints, destination] })`: the airways take you to the entry point and from the exit point, and the oceanic part is flown point to point. Check the validity window against the time you cross 30W.

The tracks change twice a day; the points and North American Routes they use change with the AIRAC cycle and come from the bundled data. The tool checks each track's named points and NARs against it and adds a note naming any it lacks, so a stale build shows the day a track needs what it does not have.

What the routes on each side cover (tested for every NAR point, `tests/tools/navigation/north-atlantic-routes.test.ts`):

- **Westbound**: every exit point with a published NAR (JANJO, NEEKO, PORTI …) routes on the NARs and US airways to the main US airports, within 25 % of the great circle. The northernmost points (RADUN, KETLA, CLAVY, LIBOR, MAXAR, NIFTY) end at Canadian fixes and need Canada's domestic airways, which have no open source.
- **Eastbound**: the US airports route to the entry points the same way, except where the NAR starts in Canada (CUDDY, URTAK, VESMI from BAREE, YBC, YDP) and from Boston and Newark to the coastal fix TOPPS (reached on a departure procedure and a direct clearance): those come out 25–70 % longer, with a note. Add intermediate waypoints there.
- **Canadian airports** (CYYZ, CYUL …) route on the NARs to the coast and then on the few Canadian airways the snapshot has: expect long routes, with a note.
- **Europe**: every Shanwick boundary point routes to and from the main European airports through the UK and Irish free-route airspace, within 25 % of the great circle; RAD restrictions are not checked (see `find_enroute_route` above).

Limits: North Atlantic only (no PACOTS or polar tracks). The feed is undocumented and may change shape; the tool fails with the reason when it does. Planning aid only: the official source is the track message itself, and its remarks (PBCS tracks, RCL timing) apply.

### `find_airway_exit_fixes`

Airway fixes near a departure airport where a route can join the airways, from the bundled graph, within 50 nm (widening to 100 and 150 nm when none is found). Not published SIDs: they are not in the data.

| Parameter         | Type              | Notes                                                                      |
| ----------------- | ----------------- | -------------------------------------------------------------------------- |
| `departureIcao`   | 4 letters/digits  |                                                                            |
| `destinationIcao` | 4 letters/digits? | Fixes must bring the flight at least 5 nm closer to it; ranks by alignment |
| `maxResults`      | 1–20, default 5   |                                                                            |

Returns `{ airport, fixes, notes, metadata }`. Each fix: `fix`, `latitude`, `longitude`, `distanceNm`, `bearingDeg` (true, from the airport), `magneticBearingDeg`, `alignmentDeflectionDeg` (angle to the destination's bearing; `null` without one), `airways`. Ranked by distance × (1 + deflection / 90°); fixes more than 120° off are dropped.

```ts
const exit = (
  await handlers.find_airway_exit_fixes({ departureIcao: "LCLK", destinationIcao: "LGAV" })
).data.fixes[0];
// exit.fix: "OTESA", airways ["M601", "R19"]
```

### `find_airway_entry_fixes`

Mirror of `find_airway_exit_fixes` for the destination: inputs `destinationIcao`, optional `departureIcao`, `maxResults`. Bearings are from the destination airport. Not published STARs.

```ts
await handlers.find_enroute_route({ waypoints: ["LCLK", exit.fix, entry.fix, "LGAV"] });
```

### `find_cvfr_route`

Israeli domestic VFR route through the published CVFR corridors (IAA AIP reporting points and VFR routes, edition 02-Oct-2025; graph in `src/data/cvfr-graph-il.ts`). Every point must be inside the Israeli FIR (LLLL). An airport joins one of its 6 nearest corridor points within 25 nm; every pair of candidates is tried and the shortest total wins.

| Parameter   | Type             | Notes                                               |
| ----------- | ---------------- | --------------------------------------------------- |
| `waypoints` | 2–20 identifiers | Airport ICAO codes or CVFR points (TAVOR, EVLYM, …) |

Returns the same shape as `find_enroute_route`; `via` is `CVFR` or `DCT`, and a CVFR leg's `distanceNm` is measured along the corridor (never less than the straight line between its points). `routeString` lists the points.

```ts
await handlers.find_cvfr_route({ waypoints: ["LLHZ", "TAVOR", "LLIB"] });
```

### `calculate_minimum_safe_altitude`

Highest terrain within a radius plus a fixed clearance, rounded up to the next 100 ft (as ICAO PANS-OPS, Doc 8168, rounds minimum sector altitudes). Terrain from Mapzen Terrarium tiles on AWS Open Data (Tilezen joerd: SRTM, GMTED2010, ETOPO1, NED, EU-DEM): every pixel whose centre is inside the circle, at the finest zoom (12 or less) that needs no more than 16 tiles. Terrain only, no obstacles; not a published MSA or grid MORA.

| Parameter               | Type                       | Notes                                                                      |
| ----------------------- | -------------------------- | -------------------------------------------------------------------------- |
| `latitude`, `longitude` | decimal degrees            | Centre                                                                     |
| `radiusNm`              | 1–50, default 25           |                                                                            |
| `clearanceFt`           | 1000 or 2000, default 1000 | 1,000 ft: PANS-OPS, 14 CFR 91.177; 2,000 ft: mountainous areas (14 CFR 95) |

Open water counts as sea level (Terrarium encodes the sea floor). Returns `highestTerrainFt`, `highestPoint` (`latitude`, `longitude`, `distanceNm`, `bearingDeg`), `minimumSafeAltitudeFt`, `gridResolutionM` (sample spacing; a summit between samples reads lower), `tileZoom`, `tileCount`, `method`, `notes`, `attribution`.

```ts
await handlers.calculate_minimum_safe_altitude({ latitude: 32.81, longitude: 35.04, radiusNm: 25 });
// highestTerrainFt 3911 (Mount Meron area), minimumSafeAltitudeFt 5000, gridResolutionM 128
```

### `get_waypoint`

Exact identifier lookup, or a radius search, over the waypoint database, every fix the FAA publishes, the airport database and (with `includeCvfr`) the Israeli CVFR points. An identifier none of them has is looked up on the bundled airways.

| Parameter               | Type                                           | Notes                                                                                                          |
| ----------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `identifier`            | 2–11 letters/digits?                           | Exact match only; coordinates (`55N020W`, `5530N02000W`, ARINC `5520N`) return one point of kind `coordinates` |
| `latitude`, `longitude` | decimal degrees?                               | Without `identifier`: radius search centre. With it: rank same-named points by distance                        |
| `radiusNm`              | 1–100, default 25                              | Radius search                                                                                                  |
| `maxResults`            | 1–50, default 10                               | Radius search                                                                                                  |
| `kind`                  | `airport`, `fix`, `ndb`, `vhf_navaid`, `cvfr`? |                                                                                                                |
| `region`                | database region?                               | `EUROPE`, `MIDDLE_EAST`, `AFRICA`, `ASIA`, `CENTRAL_ASIA`, `NORTH_AMERICA`, `SOUTH_AMERICA`                    |
| `includeCvfr`           | boolean, default false                         |                                                                                                                |

Returns `{ searchType, count, waypoints, notes, metadata }`; each point has `identifier`, `name`, `kind`, `latitude`, `longitude`, `region`, `country`, `magneticVariationDeg`, and `distanceNm` / `bearingDeg` when a position was given. An unknown identifier is an error; an empty radius search is not.

```ts
await handlers.get_waypoint({ identifier: "BALMA" });
await handlers.get_waypoint({ latitude: 32.0, longitude: 34.87, radiusNm: 10, includeCvfr: true });
```

### `get_navaid`

A radio navigation aid (kind `ndb` or `vhf_navaid`) by identifier. Inputs: `identifier`, optional `kind`, `region`, and `latitude` + `longitude` to rank same-named navaids. Returns `navaids[]` with position, region and `magneticVariationDeg`. No frequencies, ranges or VOR/DME/TACAN type: the data does not have them.

```ts
await handlers.get_navaid({ identifier: "BGN" });
```

### `get_airway`

An airway's fixes in order. Inputs: `identifier` (e.g. `UL53`), optional `throughFix` (fails unless the airway passes it). Returns `airwayType`, `fixCount` and `sections[]` (longest first; an airway with gaps has several), each fix with `sequence`, `identifier`, `latitude`, `longitude`, `distanceFromPreviousNm`, `maximumAltitudeFt` (upper limit of the segment from the previous fix).

```ts
await handlers.get_airway({ identifier: "UL53" });
```

### `find_airways_by_waypoint`

The airways through a fix or navaid. Input: `identifier`. Returns the fix position and `airways[]` (`identifier`, `airwayType`, `maximumAltitudeFt` (highest upper limit at the fix), `fixCount`).

```ts
await handlers.find_airways_by_waypoint({ identifier: "BALMA" });
```

### `generate_nav_log`

**Purpose**: navigation log (OFP style) for a route given as points. Pure calculation: no network, no bundled data.

**Nothing is assumed.** Performance comes from the aircraft's POH or AFM. Without `climb`, the log starts at cruise altitude; without `descent`, it ends there; without `winds`, ground speed equals TAS (wind levels may carry a `latitude` / `longitude`: each leg then uses the levels of the forecast position nearest its midpoint); without temperatures, OAT and ISA deviation are `null`; a reserve not asked for is not added. The notes say which of these apply.

**Input**

```ts
type NavLogInput = {
  routePoints: { identifier: string; latitude: number; longitude: number; via?: string }[]; // 2-300, in order; via = airway, CVFR or DCT reaching the point (default DCT)
  cruiseAltitudeFt: number; // 500-60,000
  cruise: { tasKt: number; fuelFlowPph?: number; powerSetting?: string }; // powerSetting: label for the figures, e.g. "65 % / 2400 rpm" or "LRC", shown with them
  cruiseSegments?: {
    fromWaypoint: string;
    altitudeFt?: number;
    tasKt?: number;
    fuelFlowPph?: number;
  }[]; // step climbs, in route order: from that route point on; each figure left out keeps the previous one
  climb?: { tasKt: number; rateFpm: number; fuelFlowPph?: number }; // needs departureElevationFt
  descent?: { tasKt: number; rateFpm?: number; angleDeg?: number; fuelFlowPph?: number }; // rateFpm or angleDeg (rate = TAS × 101.27 × tan angle; 3° ≈ 5.3 fpm per knot); needs destinationElevationFt
  departureElevationFt?: number;
  destinationElevationFt?: number;
  winds?: { altitudeFt: number; directionDeg: number; speedKt: number; temperatureC?: number }[]; // by altitude, e.g. from get_winds_aloft
  departureTimeUtc?: string; // ISO 8601, gives ETOs (HH:MM UTC, +1 once past the departure's UTC date)
  fuelOnboardLbs?: number;
  reserves?: { contingencyPercent?: number; finalReserveMin?: number }; // e.g. 5 % (EASA CAT.OP.MPA.150); 30 / 45 min (14 CFR 91.151 / 91.167), at cruise fuel flow
  alternate?: { routePoints: NavLogPoint[]; cruiseAltitudeFt: number; elevationFt?: number }; // points after the destination, ending at the alternate
  aircraftType?: string; // header only
};
```

Fuel flows are all-or-none: give `fuelFlowPph` for cruise and every phase given, or for none (then there are no fuel figures). `fuelOnboardLbs` and `reserves` need the cruise fuel flow.

**Method**

- **Legs:** great-circle distance and initial true course between consecutive points (Aviation Formulary); magnetic course from the WMM2025 variation at the leg midpoint (`null` outside 2025.0–2030.0).
- **Winds:** the wind at an altitude is interpolated between the nearest given levels as vectors, so 350° and 010° average to 360°, not 180°. Beyond the given levels the nearest one is used (and a note says so). Climb and descent use the wind at the middle of the climb or descent.
- **Wind triangle** (FAA-H-8083-25C ch. 16): WCA = asin(XW / TAS), GS = TAS·cos WCA − HW. A wind no heading can hold, or one that stops all progress, is an error. It uses the track at the middle of each piece flown (on a long great-circle leg the track turns; `trueCourseDeg` is the initial course).
- **Top of climb / descent:** climb time = (cruise − departure elevation) / rate; TOC is where that time runs out flying the route at the climb ground speed. TOD likewise, backwards from the destination. Legs are cut at TOC and TOD. A route too short for both is an error.
- **Step climbs:** each `cruiseSegments` entry starts at its route point, which must lie between TOC and TOD; from there the cruise uses its altitude (and that altitude's wind), TAS and fuel flow. The level change is instant: the fuel of the step climb itself is not planned, and a note says so. The climb goes to `cruiseAltitudeFt` and the descent starts from the last segment's altitude. The alternate is planned without them. The final reserve stays at `cruise.fuelFlowPph`.
- **Altitude** in each row is the altitude at its `to` point, from the climb or descent rate and the time flown; the HTML shows feet (no transition altitude is assumed).
- **Times** are added unrounded; rows show 0.1 min.

**Output**

```ts
{
  departure: string; destination: string; aircraftType: string | null; departureTimeUtc: string | null;
  routeString: string;            // ICAO Item 15 style
  cruiseAltitudeFt: number;
  legs: {
    from: string; to: string; via: string; phase: "climb" | "cruise" | "descent"; altitudeFt: number;
    distanceNm: number; cumulativeDistanceNm: number; remainingDistanceNm: number;
    trueCourseDeg: number; magneticVariationDeg: number | null; magneticCourseDeg: number | null;
    windDirectionDeg: number | null; windSpeedKt: number | null; windComponentKt: number | null; // + tailwind
    trueHeadingDeg: number; magneticHeadingDeg: number | null; tasKt: number; groundSpeedKt: number;
    oatC: number | null; isaDeviationC: number | null;
    eteMin: number; cumulativeEteMin: number; etoUtc: string | null;
    fuelBurnLbs: number | null; fuelRemainingLbs: number | null;
  }[];
  profile: {
    topOfClimb: { distanceFromDepartureNm; latitude; longitude; timeFromDepartureMin } | null;
    topOfDescent: { distanceFromDepartureNm; latitude; longitude; timeFromDepartureMin } | null;
  };
  totals: { distanceNm: number; eteMin: number; fuelBurnLbs: number | null; averageGroundSpeedKt: number };
  fuel: { tripLbs; contingencyLbs | null; alternateLbs | null; finalReserveLbs | null; requiredLbs; onboardLbs | null; extraLbs | null } | null; // taxi fuel not included
  alternate: { airport: string; routeString; cruiseAltitudeFt; legs; profile; totals } | null; // starts where the main route ends (time, fuel)
  notes: string[];
  metadata: { sources: []; magneticModel: string };
  formattedHtml: string;
}
```

**Example — chained from `find_enroute_route`**

```ts
const route = await handlers["find_enroute_route"]({ waypoints: ["LCLK", "LGAV"] });
const legs = route.data.legs;
const navLog = await handlers["generate_nav_log"]({
  routePoints: route.data.waypoints.map((point, index) => ({
    ...point,
    via: legs[index - 1]?.via,
  })),
  cruiseAltitudeFt: 35000,
  cruise: { tasKt: 450, fuelFlowPph: 5000 },
  climb: { tasKt: 330, rateFpm: 2000, fuelFlowPph: 7000 },
  descent: { tasKt: 380, rateFpm: 2000, fuelFlowPph: 2500 },
  departureElevationFt: 8,
  destinationElevationFt: 308,
  winds: [
    { altitudeFt: 10000, directionDeg: 300, speedKt: 20 },
    { altitudeFt: 30000, directionDeg: 350, speedKt: 60, temperatureC: -40 },
    { altitudeFt: 40000, directionDeg: 10, speedKt: 80, temperatureC: -56 },
  ],
  fuelOnboardLbs: 20000,
  reserves: { contingencyPercent: 5, finalReserveMin: 30 },
  alternate: {
    routePoints: [{ identifier: "LGTS", latitude: 40.5197, longitude: 22.9709 }],
    cruiseAltitudeFt: 24000,
    elevationFt: 22,
  },
});
// navLog.data.fuel.requiredLbs = trip + contingency + alternate + final reserve
```

## Airspace & Airports

Each tool works from its own arguments: no airport coordinates or runway lists from another tool.

Live traffic comes from community ADS-B data through one helper (`src/utils/adsb/`): adsb.lol (ODbL), then adsb.fi open data (non-commercial), then the OpenSky Network. The first source that answers is used, even with no aircraft; the next is asked only when one fails. Only aircraft seen by a community receiver appear.

### `get_airport`

One airport by ICAO code from aviationweather.gov (`/api/data/airport`). When the API has no record or does not answer, the bundled OurAirports entry gives position and type only, and `source` and `notes` say so.

| Parameter | Type             | Notes       |
| --------- | ---------------- | ----------- |
| `icao`    | 4 letters/digits | e.g. `LLBG` |

Returns `{ icao, iata, name, country, type, hasScheduledService, latitude, longitude, elevationFt, magneticVariationDeg, runways, frequencies, source, notes, metadata }`. `elevationFt` is converted from the API's metres. Runways: `id` (`08/26`), `designators` (`["08","26"]`), `lengthFt`, `widthFt`, `surface` (the API's code, undocumented by its schema). Frequencies: `service` (`ATIS`, `TWR`, …) and `mhz`. `magneticVariationDeg` is WMM2025 at the reference point.

```ts
const llbg = (await handlers.get_airport({ icao: "LLBG" })).data;
// llbg.elevationFt 115, llbg.runways[0] { id: "08/26", lengthFt: 13327, widthFt: 148, ... }
```

### `find_nearby_airports`

Airports within a radius of an airport or a point, from the bundled OurAirports data (no network), nearest first.

| Parameter                 | Type                                                    | Notes                                                                                                                           |
| ------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `icao`                    | 4 letters/digits?                                       | Search around this airport (left out of the results)                                                                            |
| `latitude`, `longitude`   | degrees?                                                | Or search around this point; give one of icao or the position                                                                   |
| `radiusNm`                | 1–500, default 50                                       |                                                                                                                                 |
| `maxResults`              | 1–50, default 10                                        |                                                                                                                                 |
| `minType`                 | `large_airport` \| `medium_airport` \| `small_airport`? | Smallest size kept; heliports and seaplane bases are then left out                                                              |
| `requireScheduledService` | boolean, default false                                  | OurAirports scheduled-service flag                                                                                              |
| `minRunwayLengthFt`       | 1–20,000?                                               | Longest open runway at least this long (e.g. 8,000 for a B747 en-route alternate); an airport with no runway listed is left out |

Returns `{ origin, radiusNm, airports, totalFound, notes, metadata }`. Each airport: `icao`, `name`, `type`, `hasScheduledService`, `longestRunwayFt` (null when OurAirports lists none open), `latitude`, `longitude`, `distanceNm`, `trueBearingDeg`, `magneticBearingDeg`. Runway lengths are as OurAirports lists them, not the AIP's declared distances (TORA, LDA): a note says so when `minRunwayLengthFt` is given.

### `get_notams`

NOTAMs in force and upcoming for an airport or FIR/UIR. Needs a key: SkyLink (`SKYLINK_NOTAM_API_KEY`) or Notamify (`NOTAMIFY_API_KEY`). Only sources with a key are tried; with both, the second is the fallback of the first. Without either, the tool fails and names both keys.

- **SkyLink** (`GET https://data.skylinkapi.com/v3.1/notams/{icao}?include_future=true`, key in `x-api-key`) relays the FAA SWIM NOTAM feed: international NOTAMs that reach the FAA system, so coverage is strongest in the US and may miss some notices elsewhere. An airport query also returns the NOTAMs of its FIR (LLBG brings LLLL's, EGLL brings EGTT's); a note says how many, and each NOTAM's `location` tells them apart. A FIR query (`LLLL`, `EGTT`, `KZNY`) returns the FIR's own. Expired NOTAMs are never returned. When SkyLink reports its feed as stale or unavailable, the answer is flagged; so is an empty one, because SkyLink answers the same for a code it doesn't know (LLHZ and KRHV on 2026-12-29, while their FIRs had NOTAMs): ask for the FIR too. If the answer is also empty, Notamify is asked. Answers are cached 5 minutes in memory, as SkyLink recommends, so repeated calls do not spend the quota. The free plan allows 2 requests per second: requests start at least 550 ms apart in one process (a 12-airport briefing waits about 7 s for its NOTAMs), and one that fails in passing is made once more (see [Retries](#retries)).
- **Notamify** (`api.notamify.com`) is asked for the NOTAMs of today and tomorrow, or up to the end of the `flight` when one is given (a note says so), with a plain-language summary. It sends 30 per page; up to 10 pages are read, and a longer list is flagged as possibly incomplete; answers are cached in the optional DynamoDB cache.

US domestic NOTAMs have no Q-line, so their `qcode` and `geo` are null.

| Parameter         | Type                                                | Notes                                                                                                                |
| ----------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `icao`            | 4 letters/digits                                    | Airport (`LLBG`) or FIR (`LLLL`)                                                                                     |
| `preferredSource` | `auto` \| `skylink` \| `notamify`, default `auto`   | Tried first when both keys are set; `auto` = SkyLink                                                                 |
| `flight`          | object?                                             | Filter by one flight, below; default no filter                                                                       |
| `categories`      | (`critical` \| `operational` \| `informational`)[]? | Keep only these; default all                                                                                         |
| `maxResults`      | 1–500?                                              | Cap the list: critical, then operational, then informational, each by start time; with `flight`, most relevant first |
| `compact`         | boolean, default `false`                            | Omit `geo` and cut `text` to 200 characters (`isTextTruncated`); not for the map tool                                |

Returns `{ icao, source, count, totalCount, countsByCategory, isTruncated, notams, isPossiblyIncomplete, notes }`. Each NOTAM: `id`, `location`, `qcode`, `category`, `startUtc`, `endUtc` (null when permanent), `isPermanent`, `isEndEstimated`, `isUpcoming` (not started yet; a note counts them), `schedule` (the D) hours or days it is active, as written; null when none), `text` (full ICAO text), `summary` (Notamify's plain-language excerpt; null from SkyLink) and `geo` (centre, radius, polygon and altitude bounds from the Q-line and E) text). `isPossiblyIncomplete` is true when the feed is stale or unavailable, SkyLink returned nothing at all, or the preferred source failed and the fallback found none.

- **Categories** are those of the briefing and `render_notam_map` (`notamCategory`, from the ICAO NOTAM Code of Doc 8126; see `generate_flight_briefing`): a runway, movement area, aerodrome, rescue service, fuel, ILS or navaid out of use is `critical`, checklists are `informational`, the rest `operational`.
- **Filtering by a flight**: `flight` takes `airportIcaos` (departure, destination, alternates), `routePoints` (departure to destination), `departureTimeUtc`, `arrivalTimeUtc` and `cruiseAltitudeFt`. A NOTAM is dropped only when its time, position or level can't match the flight:
  - **Time**: B) to C) and the D) schedule against the time the flight passes, interpolated at a constant ground speed. An estimated end counts as no end. Schedules read are daily hours, H24, weekdays and `EXC` weekdays; others (sunrise to sunset, dates) are kept as `not_ruled_out`.
  - **Position**: the Q-line circle and the areas in E) against the route. A missing radius (999) is not a position, so the NOTAM is kept.
  - **Level**: F) and G) first, then the Q-line, against cruise. Near the airports, and on a direct line to each alternate, every level up to cruise counts.
  - NOTAMs filed for one of the flight's airports are dropped on time only, never on position or level.
  - Margins, all of them this tool's own and not a published rule: `corridorNm` 25, `verticalMarginFt` 2000, `timeMarginMin` 60, `terminalRadiusNm` 150. The notes repeat the values used.
- **Output with a flight**: each NOTAM has `relevance` and a one-line `reason`, in this order: `airport_outage` (critical category, at one of the airports), `affects_route` (airspace, navaid, GNSS, restriction or warning on the way), `not_ruled_out` (its times or position could not be read: read it yourself), `other`. `dropped[]` lists the rest as `{ id, location, category, reason }`, and `countsByRelevance` counts those kept. Every NOTAM the source returned is in one or the other, before `categories` and `maxResults` cut the list. Ankara (LTAC) for an LLBG–LTAC flight at 36,000 ft on 2026-12-30: 76 of 233 kept.
- **One location per call**: the answer covers only the location asked for. Call again for each other airport and each FIR the flight crosses (an OFP or flight plan lists them); this tool has no FIR boundaries and does not know which are missing.
- **Shrinking a large answer**: a busy airport or FIR (LHBP with LHCC, EGLL with EGTT) can return hundreds of NOTAMs, more than a chat client reads. `categories`, `maxResults` and `compact` cut it down. `count` is what is returned; `totalCount` and `countsByCategory` always cover everything the source returned, so the agent knows what it left out, and a note says what was removed. Without these inputs every NOTAM is returned, in source order. The list is sorted only when `maxResults` or `flight` is given.

```ts
const { notams } = (await handlers.get_notams({ icao: "LLBG" })).data;
await handlers.render_notam_map({ notams });

// A busy FIR in a chat: what matters, short.
const { data } = await handlers.get_notams({
  icao: "LHBP",
  categories: ["critical", "operational"],
  maxResults: 30,
  compact: true,
});
// data.countsByCategory counts every NOTAM the source returned; data.isTruncated says the cap cut some.

// What matters to one flight.
const forFlight = await handlers.get_notams({
  icao: "LTAC",
  flight: {
    airportIcaos: ["LLBG", "LTAC", "LTAI"],
    routePoints: [
      { latitude: 32.01, longitude: 34.89 },
      { latitude: 36.0, longitude: 33.5 },
      { latitude: 40.13, longitude: 33.0 },
    ],
    departureTimeUtc: "2026-12-30T05:00:00Z",
    arrivalTimeUtc: "2026-12-30T07:00:00Z",
    cruiseAltitudeFt: 36000,
  },
});
// forFlight.data.notams[0].relevance, .reason; forFlight.data.dropped
```

### `get_airport_traffic`

Live aircraft around an airport (position from the bundled database).

| Parameter    | Type              | Notes                                                  |
| ------------ | ----------------- | ------------------------------------------------------ |
| `icao`       | 4 letters/digits  |                                                        |
| `radiusNm`   | 1–250, default 20 |                                                        |
| `maxResults` | 1–100, default 50 | Aircraft listed, nearest first; the counts include all |

Returns `{ airport, radiusNm, source, observedAtUtc, counts, arrivalsBySector, departuresBySector, aircraft, isTruncated, notes }`. Each aircraft: `callsign`, `registration`, `icao24`, `aircraftType`, `latitude`, `longitude`, `baroAltitudeFt` (pressure altitude), `geoAltitudeFt`, `isOnGround`, `groundSpeedKt`, `trackDeg`, `verticalRateFpm`, `squawk`, `positionAgeSec`, `distanceNm`, `bearingFromCenterDeg`, `movement`.

`movement` is inferred from the report: `arriving` = descending at 300 fpm or more below 10,000 ft pressure altitude (above the airport elevation in `get_runway_in_use`, which knows it) and heading toward the airport (or within 3 NM of it); `departing` = climbing likewise and heading away; `other` = airborne otherwise; `unknown` = no vertical rate, track or altitude; `on_ground`.

### `get_runway_in_use`

Runway directions in use from live traffic, next to the direction the surface wind favours. Runways come from aviationweather.gov; a runway designator's magnetic heading (× 10) is made true with WMM2025.

| Parameter | Type             | Notes                                                                                  |
| --------- | ---------------- | -------------------------------------------------------------------------------------- |
| `icao`    | 4 letters/digits |                                                                                        |
| `metar`   | string?          | Raw METAR for the wind (KT or MPS). Default: the latest METAR from aviationweather.gov |

Returns `{ airport, observedAtUtc, trafficSource, landing, takeoff, wind, windComponents, favoredByWind, basis, notes }`. `landing` / `takeoff`: per runway direction, `designators` (parallel runways together, e.g. `["09L","09R"]`), `trueHeadingDeg`, `aircraftCount`, `aircraft`. An arrival counts when it is descending within 10 NM, its track within 15° of the runway heading, and it is on the approach side within 3 NM of the extended centreline through the reference point (a lateral limit, because a large airport's thresholds can lie 1-3 NM from that point); a departure likewise when climbing, track within 20°, on the departure side. The 10,000 ft terminal band is counted from the airport elevation. `windComponents`: `headwindKt` (negative = tailwind) and `crosswindKt` per direction, strongest headwind first. `favoredByWind` is null below 3 kt or with variable wind. `basis` is `traffic`, `wind` or `none`. When no traffic source answers, the tool still returns the wind part, with a note.

### `get_airspace_density`

Live aircraft count in a circle.

| Parameter                        | Type              | Notes                                                                                        |
| -------------------------------- | ----------------- | -------------------------------------------------------------------------------------------- |
| `latitude`, `longitude`          | degrees           | Centre                                                                                       |
| `radiusNm`                       | 1–250, default 50 |                                                                                              |
| `minAltitudeFt`, `maxAltitudeFt` | -2,000–60,000?    | Pressure altitude limits; aircraft on the ground or without an altitude are then not counted |

Returns `{ center, radiusNm, areaSqNm, source, observedAtUtc, aircraftCount, airborneCount, onGroundCount, densityPer1000SqNm, altitudeBands, unknownAltitudeCount, notes }`. `altitudeBands`: `{ fromFt, toFt, count }` per 10,000 ft (the 0 band holds everything below 10,000 ft; the top band has `toFt: null`).

---

## Aircraft Tools

### `get_aircraft_performance`

Characteristics of an aircraft type from the bundled FAA Aircraft Characteristics Database (388 types): ICAO designator, engines, approach category and speed, wingspan, length, tail height, MTOW, MLW, wake category. An exact designator (`C172`, `B738`) gives that type; other text is a word search (`"boeing 737"`), designators that start with it first. With `API_NINJAS_KEY` set, the first match also gets `performanceVariants` from API Ninjas: every variant it lists for the type, each named in `matchedAircraft` (a designator such as `C172` covers the 172 Skyhawk, 172S, 172 RG Cutlass and more), with cruise and max speed, ceiling, range, takeoff and landing ground run, empty and gross weight. Without the key, a note says so. Each match also carries `typicalCruiseFuelFlowPph`, the type's typical cruise fuel flow (null when there is none; a note says it is typical, not the POH/AFM figure): for 172 jet types, EUROCONTROL's climb-cruise-descent fuel over a 3,000 NM stage per hour flown (EMEP/EEA Guidebook 2023 aviation calculator, © EUROCONTROL 2023; e.g. B744 21,130 pph, A388 28,040 pph), else the original ai-aero-tools reference table (props, G550).

| Parameter      | Type             | Notes                   |
| -------------- | ---------------- | ----------------------- |
| `aircraftType` | string, 2–60     | ICAO designator or name |
| `manufacturer` | string?          | Narrows a name search   |
| `maxResults`   | 1–20, default 10 |                         |

Returns `{ query, matches[], summaries[], notes[], metadata }` (`metadata` = dataset provenance).

```ts
await handlers.get_aircraft_performance({ aircraftType: "C172" });
```

### `calculate_weight_balance`

Ramp, takeoff, landing and zero-fuel weight and CG (CG = Σ moment / Σ weight, FAA-H-8083-1B ch. 2), each checked against the CG envelope at that weight; plus maximum ramp / takeoff / landing / zero-fuel weight, station and combined (baggage) limits, and usable fuel. Normal category (utility for the 152, its only category).

- **Verified built-in profiles** (`aircraftModel`; `aircraft.isVerified` true), from the manufacturer's handbook or type-certificate data sheet, each citing its source in `aircraft.source`. The ICAO designators `C172`, `C182`, `P28A` and `PA28` take the `C172S`, `C182T` and `PA-28-181` profiles:
  - `C152` / `C152-LR`: Cessna 152 POH (1985). 1,675 lbs ramp, 1,670 lbs takeoff and landing; forward limit 31.0 in at ≤1,350 lbs to 32.65 in at 1,670 lbs; aft 36.5 in; seats 39 in (33–41); baggage area 1 / child's seat (50–76 in) 120 lbs, area 2 (76–94 in) 40 lbs, 120 lbs together. Standard tanks 24.5 gal usable at 42.0 in; long-range (`C152-LR`) 37.5 gal at 39.5 in.
  - `C172S`: EASA TCDS IM.A.051. 2,550 lbs; forward limit 35.0 in at ≤1,950 lbs to 41.0 in at 2,550 lbs; aft 47.3 in; 53 gal usable at 48.0 in; front seats 34–46 in, rear 73 in; baggage area 1 (82–108 in) 120 lbs, area 2 (108–142 in) 50 lbs, 120 lbs together.
  - `C182T`: EASA TCDS IM.A.052 and the 182T NAV III Pilot's Information Manual. 3,100 lbs takeoff, 2,950 lbs landing; forward 33.0 / 35.5 / 40.9 in at 2,250 / 2,700 / 3,100 lbs; aft 46.0 in; 87 gal usable at 46.5 in; front seats 37 in (32–50), rear 74 in; baggage A (82–109 in) 120 lbs, B (109–124 in) and C (124–134 in) 80 lbs together, A + B + C 200 lbs.
  - `PA-28-181`: EASA TCDS IM.A.234. 2,550 lbs; 82.0–93.0 in at 2,050 lbs, 88.6–93.0 in at 2,550 lbs; 48 gal usable; baggage 200 lbs at 142.8 in.
- **Typical built-in profiles** (`aircraft.isVerified` false), the original ai-aero-tools reference values for `DA40`, `DA42`, `PA44`, `SR22`, `C208`, `BE58`, `PC12`, `C525`, `C560`, `C650`, `C750`, `CL35`, `GL5T`, `GLEX`, `G550`, `G650`, `E55P`, `B738`, `A320`, `A321`, `B77W` and `E190`. Not checked against the AFM: `notes` and the document say so, and the limits and arms should be checked before relying on them.
- **Weights only** (`B744`, `B748`, also typical): the maximum ramp, takeoff, landing and zero-fuel weights, usable fuel and a specification empty weight from Boeing's Airplane Characteristics for Airport Planning (747-400 D6-58326-1 Rev F; 747-8 D6-58326-3 Rev E), one weight variant each. Boeing publishes no CG envelope or station arms there, so the weight checks run and the CG is not checked: `isCgChecked` is false, CG values are `null`, there is no envelope chart, and a note asks for `cgEnvelope`, `fuelArmIn`, the station arms and `emptyArmIn` (from the load sheet or AFM) through `profileOverrides`. A custom `aircraft` may likewise leave out `cgEnvelope` and the arms; with `cgEnvelope` it needs `fuelArmIn` and every station's `armIn`.
- **Empty weight:** `emptyWeightLbs` and `emptyArmIn` come from the aircraft's own W&B record. Left out (both), a built-in profile's typical empty weight stands in, labelled "Basic empty weight (typical)" and named in `notes`.
- **Overrides:** `profileOverrides` changes the profile in use (built-in or your own) and keeps the rest: `stations` by id (`armIn`, `armRangeIn`, `maxWeightLbs`, `name`; a new id with `name` (and `armIn`) adds a station), `maxRampWeightLbs`, `maxTakeoffWeightLbs`, `maxLandingWeightLbs`, `maxZeroFuelWeightLbs`, `fuelArmIn`, `usableFuelGal`, `fuelDensityLbsPerGal`, `cgEnvelope` and `combinedLimits` (these two replace the profile's). `aircraft.overrides` lists every field changed, and `notes` says so.
- **Any other aircraft:** pass `aircraft`, your own profile from the POH: stations (`id`, `name`, `armIn`, optional `armRangeIn`, `maxWeightLbs`), `combinedLimits`, `fuelArmIn`, `usableFuelGal`, `fuelDensityLbsPerGal` (default 6.0), `cgEnvelope` (`weightLbs`, `forwardLimitIn`, `aftLimitIn`; linear between points, the lightest point's limits below it), maximum weights, `source`.

| Parameter                      | Type                                       | Notes                                                                                                                       |
| ------------------------------ | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `aircraftModel` / `aircraft`   | enum / object                              | Exactly one                                                                                                                 |
| `emptyWeightLbs`, `emptyArmIn` | number?                                    | From the aircraft's own W&B record; `emptyArmIn` needs `emptyWeightLbs` (default: the profile's typical empty weight)       |
| `stationLoads`                 | `{ station, weightLbs, armIn?, label? }[]` | `armIn` only where the station has `armRangeIn`, and inside it; one load per person keeps a persons-on-board count possible |
| `fuelGal`                      | number                                     | Usable fuel at takeoff                                                                                                      |
| `taxiFuelGal`                  | number, default 0                          | Adds to the ramp weight                                                                                                     |
| `tripFuelGal`                  | number?                                    | Gives the landing condition                                                                                                 |

Returns `aircraft` (`name`, `model`, `source`, `isVerified` of the built-in profile, `overrides`), `notes[]` (typical profile or empty weight, CG not checked), `isWithinLimits`, `isCgChecked`, `checks[]` (`name`, `status`, `details`), `warnings[]`, `conditions[]` (`condition`, `weightLbs`, `cgIn`, `forwardLimitIn`, `aftLimitIn`, `isWithinEnvelope`), `loads[]` (`item`, `station`, `weightLbs`, `armIn`, `momentLbIn`), the weight totals, `stations`, `limits` (the maximum weights and usable fuel the checks used), `envelopeChartSvg` and `formattedHtml`.

```ts
await handlers.calculate_weight_balance({
  aircraftModel: "C172S",
  emptyWeightLbs: 1680,
  emptyArmIn: 39.6,
  stationLoads: [
    { station: "frontSeats", weightLbs: 340 },
    { station: "rearSeats", weightLbs: 150 },
    { station: "baggageA", weightLbs: 30 },
  ],
  fuelGal: 40,
  taxiFuelGal: 1.4,
  tripFuelGal: 20,
});
// takeoff 2,440 lbs at 42.80 in (limits 39.90–47.30), landing 2,320 lbs at 42.53 in: within limits
```

### `get_aircraft_position`

Live position of one aircraft by exactly one of `callsign`, `registration` (with its dash, e.g. `4X-EKA`) or `icao24` (Mode S hex). Asks adsb.lol, then adsb.fi (both readsb format, any identifier), then OpenSky (ICAO 24-bit address only), and returns the first report with a position (one without a position only if no source has one); with several matches (a shared callsign) the freshest located report.

Returns `callsign`, `registration`, `icao24`, `aircraftType`, `latitude`, `longitude`, `baroAltitudeFt`, `geoAltitudeFt`, `isOnGround`, `groundSpeedKt`, `trackDeg`, `verticalRateFpm`, `squawk`, `positionAgeSec`, `source`, `matchCount`, `timestampUtc`. Fails with "not being received right now" when the sources answered without the aircraft, and names each source's error when none answered.

```ts
await handlers.get_aircraft_position({ callsign: "ELY5427" });
```

---

## Flight Planning & Risk

Pure calculators: they work only on their arguments and make no network calls, except `check_plan_assumptions`, which reads forecasts, NOTAMs and SIGMETs. Full parameter tables, methods, sources, limits and live examples: **[flight-planning-tools.md](flight-planning-tools.md)**.

### `calculate_e6b`

E6B flight computer: twelve calculations behind `calculation` (density/pressure/true altitude, TAS/CAS/Mach, crosswind, wind correction, time-speed-distance-fuel, 1-in-60, climb/descent, temperature). Mode reference: [e6b-tool.md](e6b-tool.md).

```ts
await handlers.calculate_e6b({
  calculation: "crosswind_component",
  runwayHeadingDeg: 270,
  windDirectionDeg: 310,
  windSpeedKt: 15,
});
```

### `calculate_pet`

Point of equal time along `routePoints` from outbound and inbound ground speeds.

```ts
await handlers.calculate_pet({
  routePoints,
  groundSpeedOutboundKt: 140,
  groundSpeedInboundKt: 160,
});
```

For an oceanic or remote flight, give the en-route alternates in route order (find them with `find_nearby_airports` and `minRunwayLengthFt`) and the failure scenarios. Each consecutive pair of alternates gets an equal-time point (ETP): the point along the route from which diverting direct to either takes the same time, at the scenario's ground speed toward each. Each scenario gives its position, distances, time and, with `fuelFlowPph`, the fuel to divert; `criticalScenario` is the one needing the most fuel (the most time when a flow is missing). The first scenario also gives the top-level departure ↔ destination PET. Ground speeds and fuel flows are the caller's: the tool assumes none.

```ts
await handlers.calculate_pet({
  routePoints, // EGLL 55N020W 55N030W 54N040W 52N050W KJFK
  alternates: [
    { identifier: "EINN", latitude: 52.702, longitude: -8.9248 },
    { identifier: "BIKF", latitude: 63.985, longitude: -22.6056 },
    { identifier: "CYQX", latitude: 48.9369, longitude: -54.5681 },
  ],
  scenarios: [
    { name: "all engines", groundSpeedOnwardKt: 430, groundSpeedBackKt: 530, fuelFlowPph: 21000 },
    { name: "engine out", groundSpeedOnwardKt: 360, groundSpeedBackKt: 440, fuelFlowPph: 19000 },
    { name: "depressurised", groundSpeedOnwardKt: 300, groundSpeedBackKt: 360, fuelFlowPph: 26000 },
  ],
});
// etps: EINN–BIKF near 55N030W (depressurised critical: 111 min, 47,928 lbs),
//       BIKF–CYQX near 54N040W (depressurised critical: 130 min, 56,308 lbs)
```

Each ETP is the point where the two times agree, found by stepping along the route and bisecting; when the times never cross (alternates out of route order, or one alternate nearer everywhere), the call fails and says so.

### `calculate_pnr`

Point of no return from fuel on board, fuel flows, ground speeds and the reserve; flags a PNR beyond the destination.

```ts
await handlers.calculate_pnr({
  routePoints,
  groundSpeedOutboundKt: 120,
  groundSpeedInboundKt: 100,
  fuelOnboardLbs: 300,
  fuelFlowOutboundPph: 50,
  fuelFlowInboundPph: 50,
  reserveFuelLbs: 45,
});
```

### `calculate_glide_range`

Engine-out glide range and which candidate airports are in reach (height above each field, wind triangle).

```ts
await handlers.calculate_glide_range({ latitude: 32.5, longitude: 34.95, altitudeFt: 14000, glideRatio: 9, bestGlideSpeedKt: 70, airports: [...] });
```

### `detect_overwater_segments`

Open-water crossings on a route from bundled coastlines, with distance from land.

```ts
await handlers.detect_overwater_segments({ routePoints, minWaterDistanceNm: 50 });
```

### `check_flight_compliance`

Fuel (91.151 / 91.167 and Part 135 / 121 counterparts) and IFR alternate (91.169) checks. Its output feeds the briefing's `compliance`.

Long-haul fuel policies (`operationType`):

- `part121_flag`, 14 CFR 121.645(b) (turbojet flag and supplemental operations outside the 48 states): trip, then 10 % of `enRouteTimeMin` (required) at `cruiseFuelFlowPph`, then the alternate, then 30 minutes holding at 1,500 ft at `holdingFuelFlowPph`. 121.645(c) (no alternate available: 2 hours) is not checked. The alternate check cites 121.621(a) and warns that the 1-2-3 rule is not all it needs (a flight of at most 6 hours, a ceiling 1,500 ft above the approach minimums).
- `icao`, ICAO Annex 6 Part I 4.3.6.3 / EASA CAT.OP.MPA.181 basic fuel scheme (turbine aeroplanes): `taxiFuelLbs`, trip, contingency (`contingencyPercent`, default 5, of trip fuel, at least 5 minutes holding), alternate, 30 minutes final reserve at `holdingFuelFlowPph`. Additional and discretionary fuel are not included. The alternate check warns that the State's and operator's alternate rules apply.

A larger `contingencyFuelLbs` replaces the rule's contingency. Without `holdingFuelFlowPph`, the holding reserve is at the cruise flow, and `notes` asks for it.

Alternate fuel is in the required total only when the rule asks for an alternate: never on a VFR flight, nor on an IFR flight that meets the 1-2-3 rule. If you give `alternateFuelLbs` anyway, `notes` says it was left out and that the fuel on board covers it too. If it does not, `warnings` gives the shortfall, while `isCompliant` stays about the legal minimum.

```ts
await handlers.check_flight_compliance({
  flightRules: "IFR",
  operationType: "part121_flag",
  destinationForecast: { ceilingFt: 1000, visibilitySm: 2 },
  alternateIcao: "KEWR",
  fuelOnboardLbs: 190000,
  tripFuelLbs: 150000,
  alternateFuelLbs: 12000,
  cruiseFuelFlowPph: 21000,
  holdingFuelFlowPph: 18000,
  enRouteTimeMin: 420,
}); // contingency 14,700 lbs (42 min at 21,000 pph), reserve 9,000 lbs, total 185,700 lbs
```

```ts
await handlers.check_flight_compliance({
  flightRules: "IFR",
  destinationForecast: { ceilingFt: 1200, visibilitySm: 4 },
  alternateIcao: "LLHA",
  fuelOnboardLbs: 600,
  tripFuelLbs: 300,
  alternateFuelLbs: 80,
  cruiseFuelFlowPph: 120,
});
```

### `detect_icing_risk`

Rule-of-thumb airframe icing from cloud layers, temperatures, precipitation and PIREPs, against the aircraft's ice protection.

```ts
await handlers.detect_icing_risk({
  freezingLevelFt: 6000,
  cloudLayers: [{ baseFt: 5000, topFt: 11000, coverage: "bkn" }],
  iceProtection: "none",
});
```

### `compare_diversions`

Scores and ranks diversion airports; suitable ones first, weighted by urgency.

```ts
await handlers.compare_diversions({ latitude, longitude, groundSpeedKt, fuelRemainingLbs, fuelFlowPph, reserveFuelLbs, minRunwayLengthFt, candidates: [...] });
```

### `calculate_optimal_altitude`

Compares cruise levels by wind-corrected ground speed and NM per pound.

```ts
await handlers.calculate_optimal_altitude({
  trueCourseDeg: 300,
  tasKt: 140,
  levels: [{ flightLevel: 50, windDirectionDeg: 270, windSpeedKt: 10, fuelFlowPph: 62 }],
});
```

### `calculate_fuel_profile`

Climb / cruise / descent fuel and time, top of climb and descent; finds the top altitude on a short route. `cruiseSegments` (`fromNm`, `fuelFlowPph`, optional `speedKt`, `altitudeFt`) plans step climbs: one cruise phase per segment, each level change taken as instant, the descent from the last altitude. A segment must start between top of climb and top of descent.

```ts
await handlers.calculate_fuel_profile({ routeDistanceNm: 185, cruiseAltitudeFt: 9000, departureElevationFt: 135, destinationElevationFt: 8, performance: {...} });
```

### `find_weather_deviation`

Lateral deviations around hazard circles (20 NM from severe thunderstorms) and an altitude alternative.

```ts
await handlers.find_weather_deviation({
  routePoints,
  cruiseFlightLevel: 100,
  hazards: [{ latitude, longitude, radiusNm: 15, hazardType: "convection", severity: "moderate" }],
});
```

### `compare_speed_profiles`

Trip time and fuel for each power setting, with the time-for-fuel trade-off and a recommendation.

```ts
await handlers.compare_speed_profiles({
  routeDistanceNm: 185,
  trueCourseDeg: 320,
  speedOptions: [{ name: "75%", tasKt: 140, fuelFlowPph: 60 }],
  fuelOnboardLbs: 240,
  reserveFuelLbs: 45,
});
```

### `calculate_flight_duty_period`

Flightcrew limits of 14 CFR Part 117 (US Part 121 passenger operations) for one flight duty period: the maximum flight time (Table A, or 13 / 17 hours with 3 / 4 pilots, 117.11) and FDP (Table B unaugmented, Table C augmented by rest facility class; 30 minutes less when not acclimated), each with its citation. With `plannedFlightTimeHr` and `plannedFdpHr` it checks them; with `history` it checks the cumulative limits of 117.23 (this FDP added to the totals given) and the rest of 117.25(e) and (b). An augmented FDP of more than 3 segments fails 117.17(d). The tool keeps no history: every figure not given is a `not_checked` check and an item of `missingData`, and `isWithinLimits` is `null` until all are given. Extensions (117.19) are named in a note, never planned. Not covered: split duty (117.15), reserve (117.21), deadhead rest and the 56-hour rest after long travel (117.25(d), (g)). The tables are as eCFR publishes them; `get_cfr_section` returns the text.

```ts
await handlers.calculate_flight_duty_period({
  reportTimeLocal: "07:30", // acclimated local time
  flightSegments: 1,
  pilots: 3,
  restFacilityClass: 1,
  plannedFlightTimeHr: 12.5,
  plannedFdpHr: 14,
  history: { flightTimeLast672HoursHr: 80, fdpLast168HoursHr: 40, restBeforeFdpHr: 14 },
});
// maxFlightTimeHr 13 (117.11(a)(2)), maxFdpHr 17 (117.17(a), Table C); 672-hour flight time 92.5 of 100,
// 168-hour FDP 54 of 60, rest 14 of 10: pass; isWithinLimits null (three totals not given)
```

### `calculate_cold_temperature_correction`

Raises published minimum altitudes for a cold aerodrome, by ICAO PANS-OPS (Doc 8168 Vol III 4.3.3): `Correction = H × (15 − t0) / (273 + t0 − 0.5 × L0 × (H + Hss))`, the equation ICAO's Table 2-4-1 is computed from, rounded up to the next 10 ft. H is the altitude's height above the aerodrome; t0 the aerodrome temperature adjusted to sea level. For a sea-level aerodrome it gives the table's values exactly (all 84 cells of Table 2-4-1 b) are tested); at a higher aerodrome it gives the specific, smaller correction. No correction at or above ISA, or for an altitude not above the aerodrome. The notes list which altitudes PANS-OPS corrects (initial, intermediate, DA/MDA, missed approach), the 20 % of MOC guidance, baro-VNAV limits, and when a height or setting source is outside the equation's 5 % accuracy range. It assumes a standard lapse rate, so inversions are not modelled. Derivation and validation: [cold-temperature-correction.md](cold-temperature-correction.md).

```ts
await handlers.calculate_cold_temperature_correction({
  aerodromeTemperatureC: -20,
  aerodromeElevationFt: 2000,
  altitudes: [
    { label: "FAF", altitudeFt: 3500 },
    { label: "MDA", altitudeFt: 2460 },
  ],
});
// isaDeviationC -31; FAF +190 → 3,690 ft, MDA +60 → 2,520 ft
```

### `check_plan_assumptions`

Checks what a plan depends on against the TAF, NOTAMs and SIGMETs as issued now. Every limit is the caller's. Kinds, statuses and limits: [flight-planning-tools.md](flight-planning-tools.md#check_plan_assumptions).

```ts
await handlers.check_plan_assumptions({
  assumptions: [
    {
      type: "weather_minima",
      label: "Alternate stays above planning minima",
      icao: "LCLK",
      minCeilingFt: 1000,
      minVisibilityM: 5000,
      fromUtc: "2026-12-30T06:00:00Z",
      toUtc: "2026-12-30T08:00:00Z",
    },
    { type: "other", label: "The slot at LGAV holds" },
  ],
});
// → { checkedAtUtc, statusCounts: { holds, at_risk, broken, unknown },
//     results: [{ type, label, status, summary, limits, evidence, notes }], notes, source }
```

---

### `generate_flight_plan`

The ICAO flight plan of a flight given inline: the FPL message (Doc 4444, Appendix 3) and the printable form, with Field 19 when `includeSupplementary` (default true). The message is built only when every mandatory field is given; otherwise `icaoMessage` is null and `missingFields` lists what is missing. The form follows the paper form's layout: priority, addressee and originator boxes, Field 9 split into number, type and wake category, Field 15 with its speed / level changes line, Field 19 check boxes (emergency radio, survival equipment, jackets, dinghy cover), and the filed-by / accepted-by block.

The `flight` object (shared by the three document tools), by ICAO field:

| Field | Parameters                                                                                                                                                                                                             |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 7–9   | `aircraftId` (2–7 letters/digits, no hyphen), `flightRules` (`I` `V` `Y` `Z`), `flightType` (`S` `N` `G` `M` `X`), `numberOfAircraft?`, `aircraftType` (ICAO designator or `ZZZZ`), `wakeTurbulence` (`L` `M` `H` `J`) |
| 10    | `equipment?` (e.g. `SDFGY`), `surveillance?` (e.g. `S`)                                                                                                                                                                |
| 13    | `departureIcao` (or `ZZZZ` with `DEP/`), `offBlockTime?` (HHMM UTC), `flightDate?` (YYYY-MM-DD; adds `DOF/`)                                                                                                           |
| 15    | `cruiseTasKt?` or `cruiseMach?` (not both), `cruiseLevel?` (`F085`, `A045`, `S1130`, `M0610`, `VFR`), `routeString?`                                                                                                   |
| 16    | `destinationIcao`, `totalEetMin?`, `alternateIcao?`, `secondAlternateIcao?`                                                                                                                                            |
| 18    | `otherInformation?` (ICAO indicators, e.g. `PBN/B2 RMK/TRAINING`; no hyphens or brackets), `registration?` (adds `REG/` when it differs from `aircraftId`)                                                             |
| 19    | `supplementary?`: `enduranceMin`, `personsOnBoard` (or `TBN`), `emergencyRadios`, `survivalEquipment`, `lifeJackets`, `dinghies`, `aircraftColorAndMarkings`, `remarks`, `pilotInCommand`                              |

Field 18 is put in ICAO order, with `DOF/` and `REG/` added when they are not already there; `ZZZZ` in Fields 9, 13 or 16 needs `TYP/`, `DEP/`, `DEST/` or `ALTN/`.

Returns `{ aircraftId, departureIcao, destinationIcao, icaoMessage, missingFields, otherInformation, notes, formattedHtml }`.

```ts
const { data } = await handlers.generate_flight_plan({
  flight: {
    aircraftId: "4XCGB",
    flightRules: "V",
    flightType: "G",
    aircraftType: "C172",
    wakeTurbulence: "L",
    equipment: "SDFGY",
    surveillance: "S",
    departureIcao: "LLHZ",
    offBlockTime: "0800",
    flightDate: "2026-12-10",
    cruiseTasKt: 110,
    cruiseLevel: "A035",
    routeString: "DCT",
    destinationIcao: "LLHA",
    totalEetMin: 35,
    alternateIcao: "LLHZ",
  },
});
// data.icaoMessage:
// (FPL-4XCGB-VG
// -C172/L-SDFGY/S
// -LLHZ0800
// -N0110A035 DCT
// -LLHA0035 LLHZ
// -DOF/261210)
```

### `generate_general_declaration`

An ICAO Annex 9 (Appendix 1) General Declaration for a flight given inline.

| Parameter                        | Type                                                                            | Notes                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `flight`                         | flight object                                                                   | see `generate_flight_plan`                                                       |
| `direction`                      | `outward` \| `inward`                                                           |                                                                                  |
| `flightDate`                     | YYYY-MM-DD?                                                                     | Required unless `flight.flightDate`; must agree with it                          |
| `flightNumber`                   | text?                                                                           | Default `flight.aircraftId`                                                      |
| `arrivalTimeUtc`                 | ISO time?                                                                       | Else estimated as off-block + `totalEetMin`, with a note                         |
| `placesInRoute`                  | ICAO codes?                                                                     |                                                                                  |
| `operator`                       | `{ name, address }`                                                             |                                                                                  |
| `crew`                           | `{ surname, givenNames, nationality, position, licenseNumber? }[]`              | Exactly one `PIC`; positions `PIC` `SIC` `FO` `FE` `FA` `other`                  |
| `passengers`                     | `{ totalOnBoard, embarkingHere, throughOnSameFlight, disembarkingHere }`        | Outward: embarking + through = total; inward: through + disembarking = total     |
| `passengerManifest`              | `{ name, nationality, passportNumber? }[]`?                                     | Length must equal `totalOnBoard`                                                 |
| `cargo`                          | `{ nature }`                                                                    | `NIL` when none                                                                  |
| `health`                         | `{ hasIllnessOnBoard, illnessDetails?, otherHealthConditions?, disinsection? }` | `illnessDetails` required when ill; disinsection performed needs date and method |
| `authorizedAgentName`, `remarks` | text?                                                                           | Remarks up to 500 characters                                                     |

A given `arrivalTimeUtc` that is not after the off-block time gets a note. Returns the declaration as data (`direction`, `flightNumber`, `flightDate`, `aircraft`, `route`, `operator`, `crew`, `crewCount`, `passengers`, `passengerManifest`, `cargo`, `health`, `authorizedAgentName`, `remarks`), `notes` to check before signing (estimated arrival time, registration taken from `aircraftId`, a `pilotInCommand` who is not in the crew, a passenger flight with no passengers) and `formattedHtml`.

---

## Knowledge & Intelligence

The current text of 14 CFR, and aviation news from publishers' feeds.

### `search_cfr_regulations`

The current text of 14 CFR (Title 14 only) from the eCFR search API (`date=current`). eCFR can return two versions of a section even then; the newest one already in effect is kept, and amendments not yet in effect are left out with a note.

| Parameter    | Type             | Notes                        |
| ------------ | ---------------- | ---------------------------- |
| `query`      | text, 2–200      | e.g. `VFR fuel requirements` |
| `part`       | 1–1399?          | Only this part, e.g. 91      |
| `maxResults` | 1–20, default 10 |                              |

Returns `{ query, part, results, notes }`. Each result: `citation` (`14 CFR 91.151`, or `14 CFR Part 43, Appendix F`), `part`, `section`, `appendix`, `heading`, `partHeading`, `excerpt` (plain text, ≤ 500 characters), `effectiveDate`. No reader links: www.ecfr.gov sends automated clients to a bot check; read the full text with `get_cfr_section`.

```ts
const { results } = (
  await handlers.search_cfr_regulations({ query: "VFR fuel requirements", part: 91 })
).data;
// results[0].citation "14 CFR 91.151", heading "Fuel requirements for flight in VFR conditions."
```

### `get_cfr_section`

The full current text of one 14 CFR section or appendix, from the eCFR versioner API (`/api/versioner/v1/full/{date}/title-14.xml`, at the date Title 14 is up to date as of, from `titles.json`, kept for an hour).

| Parameter  | Type                       | Notes                                                              |
| ---------- | -------------------------- | ------------------------------------------------------------------ |
| `section`  | text?                      | e.g. `91.151` (no § sign)                                          |
| `part`     | 1–1399?                    | The part an appendix belongs to; needed with `appendix`            |
| `appendix` | text?, 1–150               | As `search_cfr_regulations` names it, e.g. `Appendix D to Part 91` |
| `maxChars` | 1000–100000, default 20000 | Longer text is cut and `isTruncated` set                           |

Give `section`, or `part` with `appendix`. Returns `citation`, `part`, `section`, `appendix`, `heading` (as printed), `text` (one paragraph or table row per line, cells separated by `|`), `isTruncated`, `source` (amendment citations, or null), `upToDateAsOf` and `notes`. A section eCFR does not have fails with its number and a pointer to `search_cfr_regulations`.

```ts
const { text } = (await handlers.get_cfr_section({ section: "91.155" })).data;
// "Class B | 3 statute miles | Clear of Clouds." …
```

### `get_aviation_news`

Recent articles from publishers' RSS feeds, newest first, as the feeds give them (nothing is scored or classified). Each feed is fetched with `User-Agent: ai-aero-tools/<version>`, a 20 s timeout and a 3 MB cap, and kept for 10 minutes.

| Parameter     | Type              | Notes                                                                                                          |
| ------------- | ----------------- | -------------------------------------------------------------------------------------------------------------- |
| `keywords`    | 1–10 words?       | Articles whose title or summary contains any of them, whole words                                              |
| `sources`     | ids?              | `avweb`, `aopa`, `faa`, `flying`, `simple_flying`, `aerotime`, `the_aviationist`, `flightradar24`; default all |
| `maxAgeHours` | 1–720, default 48 |                                                                                                                |
| `maxResults`  | 1–50, default 10  |                                                                                                                |

Returns `{ articles, totalMatches, sources, notes }`. Each article: `title`, `summary` (plain text, ≤ 300 characters), `url`, `source`, `publishedUtc`, `hasPublishedTime` (false when the feed gives a date only, e.g. the FAA). `sources[]`: `id`, `name`, `status` (`ok` / `failed`), `itemCount`, `error`. Fails only when no chosen feed answers.

## Utilities & Timekeeping

### `get_sunrise_sunset`

Sunrise, sunset, civil twilight and solar noon computed locally with the NOAA solar position algorithm (Meeus): no network. Within a minute of sunrise-sunset.org in the tests; NOAA gives about ten minutes beyond 72° of latitude.

| Parameter               | Type        | Notes                                      |
| ----------------------- | ----------- | ------------------------------------------ |
| `latitude`, `longitude` | degrees     |                                            |
| `date`                  | YYYY-MM-DD? | The day at that place; default today (UTC) |

Returns `{ latitude, longitude, date, sunriseUtc, sunsetUtc, civilTwilightStartUtc, civilTwilightEndUtc, solarNoonUtc, dayLengthMin, method, notes }`. Times are ISO 8601 UTC; near the date line some fall on the previous or next UTC day (Auckland's 7 December sunrise is 6 December 16:54Z). Under the midnight sun or in polar night the times are null, with a note. Night per 14 CFR 1.1 runs from the end of evening civil twilight to the start of morning civil twilight.

## Visualization

Pure renderers: each returns `svg`, `html` (a page with the image and the planning-only disclaimer) and `notes`. The maps draw OpenStreetMap tiles (`includeBasemap`, default true): linked by default, embedded with `AERO_MAP_EMBED_TILES=true`. Shared parameters: `title` (1–100 characters), `widthPx` (300–1600), `heightPx` (200–1200). Details and examples: [visualization-tools.md](visualization-tools.md).

### `render_route_map`

**Purpose**: The route on a Web Mercator map, legs as great circles, alternates dashed from the destination.

**Input**

```ts
type RenderRouteMapInput = {
  routePoints: { latitude: number; longitude: number; identifier?: string }[]; // 2–200
  alternates?: { latitude: number; longitude: number; identifier?: string }[]; // 1–5
  title?: string; // default "Route Map"
  widthPx?: number; // default 800
  heightPx?: number; // default 600
  includeBasemap?: boolean; // default true
};
```

**Output** – `{ svg, html, totalDistanceNm, legs: { from, to, distanceNm, trueCourseDeg }[], basemap: { tileCount, isEmbedded, failedTileCount } | null, notes }`.

**Example**

```ts
const map = await handlers.render_route_map({
  routePoints: [
    { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
    { latitude: 32.4, longitude: 34.9, identifier: "BALMA" },
    { latitude: 32.8094, longitude: 35.0431, identifier: "LLHA" },
  ],
}); // totalDistanceNm 48.9
```

### `render_vertical_profile`

**Purpose**: Altitude against distance, with terrain, weather bands, airspace blocks, WMO wind barbs and the least terrain clearance.

**Input**

```ts
type Band = { startDistanceNm: number; endDistanceNm: number; floorFt: number; ceilingFt: number };
type RenderVerticalProfileInput = {
  profilePoints: { distanceNm: number; altitudeFt: number; identifier?: string }[]; // 2–500, distance not decreasing
  terrain?: { distanceNm: number; elevationFt: number }[];
  winds?: { distanceNm: number; altitudeFt: number; directionDeg: number; speedKt: number }[];
  weatherZones?: (Band & { kind: "clouds" | "icing" | "turbulence" | "convection" })[];
  airspaceZones?: (Band & { name: string })[];
  title?: string; // default "Vertical Profile"
  widthPx?: number; // default 900
  heightPx?: number; // default 500
};
```

**Output** – `{ svg, html, totalDistanceNm, maxAltitudeFt, terrainClearance: { minimumFt, atDistanceNm } | null, notes }`. Clearance is checked strictly between the first and last profile points, both lines interpolated linearly.

**Example**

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
    { distanceNm: 70, elevationFt: 3900 },
    { distanceNm: 110, elevationFt: 30 },
  ],
  winds: [{ distanceNm: 55, altitudeFt: 6000, directionDeg: 270, speedKt: 35 }],
}); // terrainClearance { minimumFt: 2100, atDistanceNm: 70 }
```

### `render_notam_map`

**Purpose**: NOTAM areas from `get_notams` (Q-line circles, E) polygons, extra circles and points) with numbered badges matching a table under the map.

**Input**

```ts
type RenderNotamMapInput = {
  notams: GetNotamsNotam[]; // get_notams output, unchanged; 1–300
  colorBy?: "category" | "location"; // default "category" (critical / operational / informational by ICAO NOTAM code)
  includeFirWide?: boolean; // default false: radius-999 NOTAMs are listed; true marks their centres
  title?: string; // default "NOTAM Map"
  widthPx?: number; // default 1000
  heightPx?: number; // default 700
  includeBasemap?: boolean; // default true
};
```

**Output** – `{ svg, html, mappedCount, firWideCount, withoutGeometryCount, byCategory: { critical, operational, informational }, basemap, notes }`. `byCategory` counts the mapped NOTAMs.

**Example**

```ts
const { notams } = (await handlers.get_notams({ icao: "LLBG" })).data;
const map = await handlers.render_notam_map({ notams, colorBy: "location" });
```

---
