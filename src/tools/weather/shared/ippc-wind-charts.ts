// The WAFC London wind/temperature chart nearest a flight level, published by Avinor (ippc.no).

import { CHART_URLS } from "../../../config/constants";

const SLOT_HOURS = [0, 6, 12, 18] as const;

export interface WindsAloftChart {
  url: string;
  chartFlightLevel: number;
  /** Valid hour of the fixed-time prognostic chart, UTC ("00", "06", "12" or "18"). */
  slotUtc: string;
  source: string;
  note: string;
}

/** Flight levels WAFC London publishes on ippc.no. */
export const IPPC_WIND_FLIGHT_LEVELS: readonly number[] = Object.keys(CHART_URLS.WINDS_ALOFT)
  .map((key) => Number.parseInt(key.slice(2), 10))
  .sort((first, second) => first - second);

/** Chart at the published level nearest `flightLevel`, for the 6-hourly slot nearest `time`. */
export function windsAloftChart(flightLevel: number, time: Date): WindsAloftChart | null {
  const chartFlightLevel = IPPC_WIND_FLIGHT_LEVELS.reduce(
    (best, level) => (Math.abs(level - flightLevel) < Math.abs(best - flightLevel) ? level : best),
    IPPC_WIND_FLIGHT_LEVELS[0] ?? flightLevel,
  );
  const hour = time.getUTCHours() + time.getUTCMinutes() / 60;
  const slot = SLOT_HOURS.reduce((best, slotHour) => {
    const distance = (candidate: number) =>
      Math.min(Math.abs(candidate - hour), 24 - Math.abs(candidate - hour));
    return distance(slotHour) < distance(best) ? slotHour : best;
  }, 0);
  const slotUtc = String(slot).padStart(2, "0");
  const key = `FL${String(chartFlightLevel).padStart(3, "0")}`;
  const slots = (CHART_URLS.WINDS_ALOFT as Record<string, Record<string, string> | undefined>)[key];
  const url = slots?.[slotUtc];
  if (!url) return null;
  return {
    url,
    chartFlightLevel,
    slotUtc,
    source: "WAFC London via Avinor (ippc.no)",
    note: "T+24 fixed-time prognostic chart; read its printed valid time. Covers Europe and the North Atlantic.",
  };
}
