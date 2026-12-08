// Icing in one cloud layer, from its temperature range, type and the precipitation.
// Rules of thumb from FAA AC 91-74B (Pilot Guide: Flight in Icing Conditions) and the
// Aviation Weather Handbook FAA-H-8083-28, ch. 18 (Icing).

import type { CloudLayer, DetectIcingRiskInput, IcingIntensity } from "./schema";
import { temperatureAt } from "./temperature";

export interface IcingLayer {
  baseFt: number;
  topFt: number;
  intensity: IcingIntensity;
  iceType: "rime" | "clear" | "mixed" | "sld";
  reason: string;
}

/** Below this, cloud is mostly ice crystals and airframe icing is rare. */
const GLACIATED_C = -40;
const CONVECTIVE = new Set(["CB", "TCU"]);
const RANK: Record<IcingIntensity, number> = { trace: 0, light: 1, moderate: 2, severe: 3 };

export function stronger(first: IcingIntensity, second: IcingIntensity): IcingIntensity {
  return RANK[first] >= RANK[second] ? first : second;
}

function byTemperature(coldestC: number): Pick<IcingLayer, "intensity" | "iceType" | "reason"> {
  if (coldestC >= -2)
    return { intensity: "light", iceType: "clear", reason: "Temperature near freezing" };
  if (coldestC >= -10)
    return {
      intensity: "moderate",
      iceType: "clear",
      reason: "Temperature in the peak icing range (-2 to -10 °C)",
    };
  if (coldestC >= -15)
    return { intensity: "light", iceType: "mixed", reason: "Temperature -10 to -15 °C" };
  if (coldestC >= -20)
    return { intensity: "light", iceType: "rime", reason: "Temperature -15 to -20 °C" };
  return {
    intensity: "trace",
    iceType: "rime",
    reason: "Cold cloud (-20 to -40 °C): mostly rime, mostly light",
  };
}

function withPrecipitation(
  base: Omit<IcingLayer, "baseFt" | "topFt">,
  input: DetectIcingRiskInput,
) {
  switch (input.precipitationType) {
    case "freezing_rain":
      return {
        intensity: "severe" as const,
        iceType: "sld" as const,
        reason: "Freezing rain: supercooled large drops",
      };
    case "freezing_drizzle":
    case "drizzle":
      return {
        intensity: stronger(base.intensity, "moderate"),
        iceType: "sld" as const,
        reason: "Drizzle in sub-freezing cloud: supercooled large drops",
      };
    case "sleet":
    case "mixed":
      return {
        ...base,
        intensity: stronger(base.intensity, "moderate"),
        reason: `${base.reason}; mixed precipitation`,
      };
    default:
      return base;
  }
}

/** Icing expected in one cloud layer, or null when it is too warm, too cold or too thin. */
export function icingInLayer(cloud: CloudLayer, input: DetectIcingRiskInput): IcingLayer | null {
  if (cloud.coverage === "few") return null;
  const insideC = input.temperatureProfile
    .filter((point) => point.altitudeFt >= cloud.baseFt && point.altitudeFt <= cloud.topFt)
    .map((point) => point.temperatureC);
  const temperatures = [
    temperatureAt(input, cloud.baseFt),
    temperatureAt(input, cloud.topFt),
    ...insideC,
  ];
  const warmestC = Math.max(...temperatures);
  const coldestC = Math.min(...temperatures);
  if (coldestC > 0 || warmestC < GLACIATED_C) return null;
  const layer = withPrecipitation(byTemperature(Math.max(coldestC, GLACIATED_C)), input);
  const isConvective = CONVECTIVE.has((cloud.cloudType ?? "").toUpperCase());
  return {
    baseFt: cloud.baseFt,
    topFt: cloud.topFt,
    ...layer,
    intensity: isConvective ? stronger(layer.intensity, "moderate") : layer.intensity,
    reason: isConvective ? `${layer.reason}; convective cloud` : layer.reason,
  };
}
