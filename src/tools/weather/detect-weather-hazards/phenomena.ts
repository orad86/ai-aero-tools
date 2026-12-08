// Hazardous present-weather codes in METAR/TAF (WMO Manual on Codes No. 306, code table 4678; decoded in
// the FAA AIM, chapter 7, "Key to Aerodrome Forecast (TAF) and Aviation Routine Weather Report (METAR)").

interface Phenomenon {
  type: string;
  label: string;
  pattern: RegExp;
}

const PHENOMENA: readonly Phenomenon[] = [
  { type: "thunderstorm", label: "thunderstorm", pattern: /TS/ },
  { type: "freezing_precipitation", label: "freezing precipitation", pattern: /FZ(RA|DZ|UP)/ },
  { type: "freezing_fog", label: "freezing fog", pattern: /FZFG/ },
  { type: "hail", label: "hail", pattern: /G[RS]/ },
  { type: "ice_pellets", label: "ice pellets", pattern: /PL/ },
  { type: "squall", label: "squall", pattern: /SQ/ },
  { type: "funnel_cloud", label: "funnel cloud or tornado", pattern: /FC/ },
  { type: "volcanic_ash", label: "volcanic ash", pattern: /VA/ },
  { type: "dust_or_sand_storm", label: "duststorm or sandstorm", pattern: /[DS]S/ },
];

export interface FoundPhenomenon {
  type: string;
  label: string;
  /** "+" heavy, "-" light, "VC" in the vicinity, or null for moderate. */
  qualifier: string | null;
  code: string;
}

/** Hazardous phenomena in a present-weather string such as "-TSRA BR" or "VCSH +FZRA". */
export function findPhenomena(weather: string | null): FoundPhenomenon[] {
  if (!weather) return [];
  const found: FoundPhenomenon[] = [];
  for (const code of weather.split(/\s+/).filter(Boolean)) {
    const qualifier = /^(\+|-|VC)/.exec(code)?.[1] ?? null;
    const body = code.replace(/^(\+|-|VC)/, "");
    for (const phenomenon of PHENOMENA) {
      if (phenomenon.pattern.test(body) && !found.some((item) => item.type === phenomenon.type)) {
        found.push({ type: phenomenon.type, label: phenomenon.label, qualifier, code });
      }
    }
  }
  return found;
}

const QUALIFIER_TEXT: Record<string, string> = {
  "+": "heavy ",
  "-": "light ",
  VC: "in the vicinity: ",
};

export function describePhenomenon(item: FoundPhenomenon): string {
  return `${item.qualifier ? (QUALIFIER_TEXT[item.qualifier] ?? "") : ""}${item.label} (${item.code})`;
}
