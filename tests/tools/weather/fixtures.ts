// aviationweather.gov records shaped like the live API (December 2026).

export const NOW_S = Math.floor(Date.now() / 1000);

export const metarRecord = (overrides: Record<string, unknown> = {}) => ({
  icaoId: "LLBG",
  receiptTime: "2026-12-07T16:24:03.074Z",
  obsTime: NOW_S - 600,
  reportTime: "2026-12-07T16:20:00.000Z",
  temp: 15,
  dewp: 7,
  wdir: 220,
  wspd: 9,
  visib: "6+",
  altim: 1017,
  rawOb: "METAR LLBG 071620Z 22009KT 9999 SCT040 15/07 Q1017 NOSIG",
  lat: 32.011,
  lon: 34.887,
  elev: 35,
  name: "Tel Aviv/Ben Gurion Arpt, C, IL",
  clouds: [{ cover: "SCT", base: 4000 }],
  fltCat: "VFR",
  ...overrides,
});

export const tafPeriod = (overrides: Record<string, unknown> = {}) => ({
  timeFrom: NOW_S - 3600,
  timeTo: NOW_S + 6 * 3600,
  timeBec: null,
  fcstChange: null,
  probability: null,
  wdir: 270,
  wspd: 15,
  wgst: null,
  wshearHgt: null,
  visib: "6+",
  altim: null,
  vertVis: null,
  wxString: null,
  clouds: [{ cover: "FEW", base: 2000, type: null }],
  ...overrides,
});

export const tafRecord = (periods: unknown[] = [tafPeriod()]) => ({
  icaoId: "LLBG",
  issueTime: "2026-12-07T11:00:00.000Z",
  validTimeFrom: NOW_S - 3600,
  validTimeTo: NOW_S + 24 * 3600,
  rawTAF: "TAF LLBG 071100Z 0712/0818 27015KT 9999 FEW020",
  name: "Tel Aviv/Ben Gurion Arpt, C, IL",
  fcsts: periods,
});
