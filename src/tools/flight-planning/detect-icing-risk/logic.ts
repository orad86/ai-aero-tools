import { round } from "../../../utils/geodesy";
import { icingInLayer, stronger, type IcingLayer } from "./layers";
import type { DetectIcingRiskInput, IcingIntensity } from "./schema";
import { firstAltitudeColderThan, temperatureAt } from "./temperature";

export interface IcingRiskResult {
  overallRisk: IcingIntensity | "none";
  icingLayers: IcingLayer[];
  freezingLevelFt: number;
  cruiseTemperatureC?: number;
  isAircraftCapable: boolean;
  exitAltitudes: { belowFt?: number; aboveFt?: number };
  recommendations: string[];
  warnings: string[];
}

/** Icing is rare colder than this (FAA-H-8083-28, ch. 18). */
const RARE_ICING_C = -20;

function pirepLayers(input: DetectIcingRiskInput, layers: IcingLayer[]): IcingLayer[] {
  return input.pireps
    .filter(
      (pirep) =>
        !layers.some(
          (layer) => pirep.altitudeFt >= layer.baseFt && pirep.altitudeFt <= layer.topFt,
        ),
    )
    .map((pirep) => ({
      baseFt: Math.max(0, pirep.altitudeFt - 1000),
      topFt: pirep.altitudeFt + 1000,
      intensity: pirep.intensity,
      iceType: pirep.iceType,
      reason: `PIREP: ${pirep.intensity} ${pirep.iceType} icing${pirep.location ? ` near ${pirep.location}` : ""}`,
    }));
}

/**
 * Freezing rain or drizzle is ice below the cloud as well: drops that stay liquid in sub-freezing air
 * (FAA-H-8083-28, ch. 18, freezing precipitation). Reported as a band from the surface to the freezing
 * level when no cloud layer already carries it.
 */
function freezingPrecipitationLayer(
  input: DetectIcingRiskInput,
  layers: IcingLayer[],
): IcingLayer[] {
  const type = input.precipitationType;
  if (type !== "freezing_rain" && type !== "freezing_drizzle") return [];
  if (layers.some((layer) => layer.iceType === "sld")) return [];
  return [
    {
      baseFt: 0,
      topFt: Math.max(input.freezingLevelFt, 1000),
      intensity: type === "freezing_rain" ? "severe" : "moderate",
      iceType: "sld",
      reason: `${type === "freezing_rain" ? "Freezing rain" : "Freezing drizzle"} reported: supercooled large drops below the cloud (band approximate)`,
    },
  ];
}

/** Severe icing and SLD are beyond every certification basis in common use (14 CFR 25 App C). */
function capability(
  input: DetectIcingRiskInput,
  risk: IcingRiskResult["overallRisk"],
  hasSld: boolean,
) {
  const warnings: string[] = [];
  if (risk === "severe") warnings.push("Severe icing: no aircraft is certified for it. Avoid.");
  if (hasSld)
    warnings.push(
      "Supercooled large drops: outside most icing certifications. Avoid or exit at once.",
    );
  const needsFiki = risk === "moderate" || risk === "light";
  if (needsFiki && input.iceProtection !== "fiki")
    warnings.push(
      `${risk} icing forecast: flight into known icing needs an aircraft certified for it (FIKI).`,
    );
  const isCapable = risk !== "severe" && !hasSld && (!needsFiki || input.iceProtection === "fiki");
  return { isCapable, warnings };
}

function exitAltitudes(input: DetectIcingRiskInput, layers: IcingLayer[]) {
  if (layers.length === 0) return {};
  const belowFt = input.freezingLevelFt > 1000 ? input.freezingLevelFt - 1000 : undefined;
  const clearAboveFt = Math.max(...layers.map((layer) => layer.topFt)) + 1000;
  const coldFt = firstAltitudeColderThan(input, RARE_ICING_C);
  return { belowFt, aboveFt: coldFt === undefined ? clearAboveFt : Math.min(coldFt, clearAboveFt) };
}

function adviceFor(
  input: DetectIcingRiskInput,
  exits: { belowFt?: number; aboveFt?: number },
  hasIcing: boolean,
) {
  if (!hasIcing) return [];
  const advice: string[] = [];
  if (exits.belowFt !== undefined)
    advice.push(`Descend below ${String(exits.belowFt)} ft (above freezing) if terrain allows.`);
  if (exits.aboveFt !== undefined)
    advice.push(`Climb above ${String(exits.aboveFt)} ft to get clear of the icing.`);
  advice.push(
    "Plan an escape route before entering cloud, and watch ice accumulation continuously.",
  );
  if (input.iceProtection !== "none")
    advice.push("Turn ice protection on before entering visible moisture.");
  return advice;
}

/**
 * Rule-of-thumb icing assessment: cloud layers in the 0 to -40 °C band, graded by temperature,
 * cloud type and precipitation, plus PIREPs. A planning aid, not a forecast.
 */
export function detectIcingRisk(input: DetectIcingRiskInput): IcingRiskResult {
  const cloudIcing = input.cloudLayers.flatMap((cloud) => icingInLayer(cloud, input) ?? []);
  const layers = [
    ...cloudIcing,
    ...pirepLayers(input, cloudIcing),
    ...freezingPrecipitationLayer(input, cloudIcing),
  ].sort((first, second) => first.baseFt - second.baseFt);
  const overallRisk = layers.reduce<IcingIntensity | "none">(
    (worst, layer) => (worst === "none" ? layer.intensity : stronger(worst, layer.intensity)),
    "none",
  );
  const { isCapable, warnings } = capability(
    input,
    overallRisk,
    layers.some((layer) => layer.iceType === "sld"),
  );
  if (input.airmets.length > 0)
    warnings.push(`${String(input.airmets.length)} icing AIRMET/SIGMET in force.`);
  const exits = exitAltitudes(input, layers);
  return {
    overallRisk,
    icingLayers: layers,
    freezingLevelFt: input.freezingLevelFt,
    cruiseTemperatureC:
      input.cruiseAltitudeFt === undefined
        ? undefined
        : round(temperatureAt(input, input.cruiseAltitudeFt), 1),
    isAircraftCapable: isCapable,
    exitAltitudes: exits,
    recommendations: adviceFor(input, exits, layers.length > 0),
    warnings,
  };
}
