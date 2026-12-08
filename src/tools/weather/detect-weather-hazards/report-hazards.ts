// Hazards in the METAR and the TAF: reported or forecast phenomena, IFR / LIFR conditions, wind shear,
// gusts, and an observation that is worse than the TAF forecast for its time.

import type { DecodedMetar, DecodedTaf, TafPeriod } from "../../../utils/weather/aviation-weather";
import { describePhenomenon, findPhenomena } from "./phenomena";
import { hazard, type WeatherHazard } from "./types";

/**
 * Flight categories (NWS / FAA AC 00-45H, Aviation Weather Services): LIFR ceiling < 500 ft or visibility
 * < 1 SM; IFR ceiling 500 to < 1,000 ft or visibility 1 to < 3 SM; MVFR ceiling 1,000-3,000 ft or
 * visibility 3-5 SM; VFR otherwise.
 */
export const FLIGHT_CATEGORIES = ["VFR", "MVFR", "IFR", "LIFR"] as const;
export type FlightCategory = (typeof FLIGHT_CATEGORIES)[number];

export function flightCategory(
  ceilingFt: number | null,
  visibilitySm: number | null,
): FlightCategory {
  const ceiling = ceilingFt ?? Infinity;
  const visibility = visibilitySm ?? Infinity;
  if (ceiling < 500 || visibility < 1) return "LIFR";
  if (ceiling < 1000 || visibility < 3) return "IFR";
  if (ceiling <= 3000 || visibility <= 5) return "MVFR";
  return "VFR";
}

const rank = (category: string | null) =>
  FLIGHT_CATEGORIES.indexOf((category ?? "VFR") as FlightCategory);
const isInstrument = (category: string | null): category is "IFR" | "LIFR" =>
  category === "IFR" || category === "LIFR";

export function metarHazards(metar: DecodedMetar): WeatherHazard[] {
  const base = { source: "metar" as const, timeUtc: metar.observedAtUtc, raw: metar.raw };
  const found = findPhenomena(metar.weather).map((item) =>
    hazard({
      ...base,
      type: item.type,
      intensity: item.qualifier,
      description: `Reported: ${describePhenomenon(item)}`,
    }),
  );
  if (/\bCB\b|\d{3}CB\b/.test(metar.raw) && !found.some((item) => item.type === "thunderstorm")) {
    found.push(hazard({ ...base, type: "cumulonimbus", description: "Cumulonimbus reported" }));
  }
  if (isInstrument(metar.flightCategory)) {
    found.push(
      hazard({
        ...base,
        type: "ifr_conditions",
        intensity: metar.flightCategory,
        description: `${metar.flightCategory} conditions: ceiling ${metar.ceilingFt === null ? "none" : `${String(metar.ceilingFt)} ft`}, visibility ${metar.visibilitySm === null ? "not reported" : `${String(metar.visibilitySm)} SM`}`,
      }),
    );
  }
  if (/\bWS (ALL RWY|R\d{2}[LCR]?)\b/.test(metar.raw)) {
    found.push(
      hazard({
        ...base,
        type: "wind_shear",
        description: "Wind shear reported on the runway (WS group)",
      }),
    );
  }
  if (metar.gustKt !== null) {
    found.push(
      hazard({
        ...base,
        type: "gusts",
        description: `Wind ${String(metar.speedKt ?? 0)} kt gusting ${String(metar.gustKt)} kt`,
      }),
    );
  }
  return found;
}

function periodLabel(period: TafPeriod): string {
  const change = period.changeIndicator ?? "base forecast";
  return period.probabilityPct ? `${change} ${String(period.probabilityPct)}%` : change;
}

function periodHazards(period: TafPeriod, raw: string): WeatherHazard[] {
  const base = { source: "taf" as const, timeUtc: period.fromUtc, validToUtc: period.toUtc, raw };
  const label = periodLabel(period);
  const found = findPhenomena(period.weather).map((item) =>
    hazard({
      ...base,
      type: item.type,
      intensity: item.qualifier,
      description: `Forecast (${label}): ${describePhenomenon(item)}`,
    }),
  );
  const category = flightCategory(period.ceilingFt, period.visibilitySm);
  if (isInstrument(category)) {
    found.push(
      hazard({
        ...base,
        type: "ifr_conditions",
        intensity: category,
        description: `Forecast (${label}): ${category} conditions`,
      }),
    );
  }
  if (period.windShearHeightFt !== null) {
    found.push(
      hazard({
        ...base,
        type: "wind_shear",
        topFt: period.windShearHeightFt,
        description: `Forecast (${label}): low-level wind shear up to ${String(period.windShearHeightFt)} ft`,
      }),
    );
  }
  return found;
}

/** Hazards of the TAF periods that have not ended by `now`. */
export function tafHazards(taf: DecodedTaf, now: Date): WeatherHazard[] {
  return taf.periods
    .filter((period) => Date.parse(period.toUtc) > now.getTime())
    .flatMap((period) => periodHazards(period, taf.raw));
}

/** The METAR's flight category is worse than every TAF period in force at its observation time. */
export function worseThanForecast(metar: DecodedMetar, taf: DecodedTaf): WeatherHazard | null {
  const time = Date.parse(metar.observedAtUtc);
  const inForce = taf.periods.filter(
    (period) => Date.parse(period.fromUtc) <= time && time < Date.parse(period.toUtc),
  );
  if (inForce.length === 0 || metar.flightCategory === null) return null;
  const worstForecast = inForce
    .map((period) => flightCategory(period.ceilingFt, period.visibilitySm))
    .reduce<FlightCategory>(
      (worst, category) => (rank(category) > rank(worst) ? category : worst),
      "VFR",
    );
  if (rank(metar.flightCategory) <= rank(worstForecast)) return null;
  return hazard({
    type: "worse_than_forecast",
    source: "metar",
    intensity: metar.flightCategory,
    timeUtc: metar.observedAtUtc,
    raw: metar.raw,
    description: `Observed ${metar.flightCategory}, while the TAF forecasts at worst ${worstForecast} for this time`,
  });
}
