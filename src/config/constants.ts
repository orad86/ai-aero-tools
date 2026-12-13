// Shared constants for ai-aero-tools.

export const AWS_DEFAULTS = {
  REGION: "eu-north-1",
} as const;

export const TIMEOUTS = {
  API_REQUEST: 30000, // 30 seconds in ms
  NOTAM_CACHE: 43200000, // 12 hours in ms
} as const;

export const LIMITS = {
  HISTORY_LIMIT: 10,
} as const;

// Aviation weather chart URLs.

export const CHART_URLS = {
  // WAFC London SIGWX chart PGDE14 EGRR: ICAO area EUR, FL100-FL450, T+24 fixed-time prognostic,
  // one file per valid hour (00/06/12/18 UTC), replaced at each issuance. Served by the Icelandic Met
  // Office (en.vedur.is; www.vedur.is returns 404 since late 2026).
  SIGWX_EUR: {
    "00": "https://en.vedur.is/photos/flugkort/PGDE14_EGRR_0000.png",
    "06": "https://en.vedur.is/photos/flugkort/PGDE14_EGRR_0600.png",
    "12": "https://en.vedur.is/photos/flugkort/PGDE14_EGRR_1200.png",
    "18": "https://en.vedur.is/photos/flugkort/PGDE14_EGRR_1800.png",
  },

  // NOAA Aviation Weather Center SIGWX mid-level charts (latest T+24 only).
  SIGWX_AWC: {
    EUR: "https://aviationweather.gov/data/products/fax/F24_sigwx_mid_eur.gif",
    MIDDLE_EAST: "https://aviationweather.gov/data/products/fax/F24_sigwx_mid_mea.gif",
    /** ICAO area NAT, FL100-450 (WAFC Washington). */
    NAT: "https://aviationweather.gov/data/products/fax/F24_sigwx_mid_nat.gif",
    /** WAFS high-level charts (FL250 and up), one per ICAO area: append the area and ".gif" (e.g. h.gif). */
    HIGH_PREFIX: "https://aviationweather.gov/data/products/fax/F24_sigwx_hi_",
  },

  // NOAA AWC WAFS wind/temperature charts (WAFC Washington), GIF, public domain. One file per ICAO area,
  // flight level and forecast hour from the latest run (F06-F36, replaced at each run, about 4 h after
  // it). Listed on https://aviationweather.gov/fax/; the directory itself is not browsable.
  AWC_WIND: {
    BASE: "https://aviationweather.gov/data/products/fax",
    FLIGHT_LEVELS: [50, 100, 180, 240, 300, 340, 390, 450, 630],
    FORECAST_HOURS: [6, 12, 18, 24, 30, 36],
  },

  // Winds Aloft Charts — WAFC London wind/temperature prognostics (Avinor).
  // chartName is PWBE<hPa/10>; each FL is printed on the chart itself
  // (PWBE20 = "200 hPa/FL390", PWBE85 = "850 hPa/FL050"). slotUtc is the
  // valid hour of a T+24 fixed-time prognostic. The endpoint labels the body
  // image/tiff but serves a PNG. Do NOT add chartId: it is a per-issuance id
  // and a stale one returns an HTML error page. Only the ten published levels
  // are listed — the tool derives its available levels from these keys, so an
  // unpublished level would be advertised and then served a different chart.
  WINDS_ALOFT: {
    FL050: {
      "00": "https://www.ippc.no/ippc/displaytif?chartName=PWBE85&slotUtc=00",
      "06": "https://www.ippc.no/ippc/displaytif?chartName=PWBE85&slotUtc=06",
      "12": "https://www.ippc.no/ippc/displaytif?chartName=PWBE85&slotUtc=12",
      "18": "https://www.ippc.no/ippc/displaytif?chartName=PWBE85&slotUtc=18",
    },
    FL100: {
      "00": "https://www.ippc.no/ippc/displaytif?chartName=PWBE70&slotUtc=00",
      "06": "https://www.ippc.no/ippc/displaytif?chartName=PWBE70&slotUtc=06",
      "12": "https://www.ippc.no/ippc/displaytif?chartName=PWBE70&slotUtc=12",
      "18": "https://www.ippc.no/ippc/displaytif?chartName=PWBE70&slotUtc=18",
    },
    FL140: {
      "00": "https://www.ippc.no/ippc/displaytif?chartName=PWBE60&slotUtc=00",
      "06": "https://www.ippc.no/ippc/displaytif?chartName=PWBE60&slotUtc=06",
      "12": "https://www.ippc.no/ippc/displaytif?chartName=PWBE60&slotUtc=12",
      "18": "https://www.ippc.no/ippc/displaytif?chartName=PWBE60&slotUtc=18",
    },
    FL180: {
      "00": "https://www.ippc.no/ippc/displaytif?chartName=PWBE50&slotUtc=00",
      "06": "https://www.ippc.no/ippc/displaytif?chartName=PWBE50&slotUtc=06",
      "12": "https://www.ippc.no/ippc/displaytif?chartName=PWBE50&slotUtc=12",
      "18": "https://www.ippc.no/ippc/displaytif?chartName=PWBE50&slotUtc=18",
    },
    FL240: {
      "00": "https://www.ippc.no/ippc/displaytif?chartName=PWBE40&slotUtc=00",
      "06": "https://www.ippc.no/ippc/displaytif?chartName=PWBE40&slotUtc=06",
      "12": "https://www.ippc.no/ippc/displaytif?chartName=PWBE40&slotUtc=12",
      "18": "https://www.ippc.no/ippc/displaytif?chartName=PWBE40&slotUtc=18",
    },
    FL300: {
      "00": "https://www.ippc.no/ippc/displaytif?chartName=PWBE30&slotUtc=00",
      "06": "https://www.ippc.no/ippc/displaytif?chartName=PWBE30&slotUtc=06",
      "12": "https://www.ippc.no/ippc/displaytif?chartName=PWBE30&slotUtc=12",
      "18": "https://www.ippc.no/ippc/displaytif?chartName=PWBE30&slotUtc=18",
    },
    FL340: {
      "00": "https://www.ippc.no/ippc/displaytif?chartName=PWBE25&slotUtc=00",
      "06": "https://www.ippc.no/ippc/displaytif?chartName=PWBE25&slotUtc=06",
      "12": "https://www.ippc.no/ippc/displaytif?chartName=PWBE25&slotUtc=12",
      "18": "https://www.ippc.no/ippc/displaytif?chartName=PWBE25&slotUtc=18",
    },
    FL390: {
      "00": "https://www.ippc.no/ippc/displaytif?chartName=PWBE20&slotUtc=00",
      "06": "https://www.ippc.no/ippc/displaytif?chartName=PWBE20&slotUtc=06",
      "12": "https://www.ippc.no/ippc/displaytif?chartName=PWBE20&slotUtc=12",
      "18": "https://www.ippc.no/ippc/displaytif?chartName=PWBE20&slotUtc=18",
    },
    FL450: {
      "00": "https://www.ippc.no/ippc/displaytif?chartName=PWBE15&slotUtc=00",
      "06": "https://www.ippc.no/ippc/displaytif?chartName=PWBE15&slotUtc=06",
      "12": "https://www.ippc.no/ippc/displaytif?chartName=PWBE15&slotUtc=12",
      "18": "https://www.ippc.no/ippc/displaytif?chartName=PWBE15&slotUtc=18",
    },
    FL530: {
      "00": "https://www.ippc.no/ippc/displaytif?chartName=PWBE10&slotUtc=00",
      "06": "https://www.ippc.no/ippc/displaytif?chartName=PWBE10&slotUtc=06",
      "12": "https://www.ippc.no/ippc/displaytif?chartName=PWBE10&slotUtc=12",
      "18": "https://www.ippc.no/ippc/displaytif?chartName=PWBE10&slotUtc=18",
    },
  },
} as const;
