// Time, speed, distance and fuel; climb and descent planning; temperature conversion.

import { round } from "../../../utils/geodesy";
import {
  celsiusToFahrenheit,
  climbDescentPlanning,
  fahrenheitToCelsius,
} from "../../../utils/atmosphere";
import type { CalculateE6bInput } from "./schema";
import { requireInput, type ModeHandler } from "./require-input";

interface TimeSpeedDistance {
  timeHr: number;
  distanceNm: number;
  groundSpeedKt: number;
}

/** Solves distance = speed × time from any two of the three. */
function solveTimeSpeedDistance({
  timeHr,
  distanceNm,
  groundSpeedKt,
}: CalculateE6bInput): TimeSpeedDistance {
  if (distanceNm !== undefined && groundSpeedKt !== undefined && groundSpeedKt > 0) {
    return { timeHr: timeHr ?? distanceNm / groundSpeedKt, distanceNm, groundSpeedKt };
  }
  if (timeHr !== undefined && groundSpeedKt !== undefined) {
    return { timeHr, distanceNm: groundSpeedKt * timeHr, groundSpeedKt };
  }
  if (timeHr !== undefined && distanceNm !== undefined) {
    return { timeHr, distanceNm, groundSpeedKt: distanceNm / timeHr };
  }
  throw new Error(
    "fuel_endurance needs two of timeHr, distanceNm and groundSpeedKt (ground speed above 0). Example: distanceNm: 150, groundSpeedKt: 120",
  );
}

function fuelFigures(input: CalculateE6bInput, leg: TimeSpeedDistance): Record<string, number> {
  const { fuelFlowPerHr, fuelAvailable } = input;
  if (fuelFlowPerHr === undefined) return {};
  const figures: Record<string, number> = { fuelUsed: round(fuelFlowPerHr * leg.timeHr, 2) };
  if (fuelAvailable !== undefined) {
    const enduranceHr = fuelAvailable / fuelFlowPerHr;
    figures.enduranceHr = round(enduranceHr, 2);
    figures.enduranceMin = round(enduranceHr * 60, 1);
    figures.rangeNm = round(leg.groundSpeedKt * enduranceHr, 1);
  }
  return figures;
}

export const fuelEnduranceMode: ModeHandler = (input) => {
  const leg = solveTimeSpeedDistance(input);
  const fuel = fuelFigures(input, leg);
  const timeMin = round(leg.timeHr * 60, 1);
  const parts = [
    `GS ${String(round(leg.groundSpeedKt))} kt, ${String(round(leg.distanceNm, 1))} NM in ${String(timeMin)} min`,
  ];
  if (fuel.fuelUsed !== undefined) parts.push(`fuel used ${String(fuel.fuelUsed)}`);
  if (fuel.enduranceMin !== undefined) parts.push(`endurance ${String(fuel.enduranceMin)} min`);
  if (fuel.rangeNm !== undefined) parts.push(`range ${String(fuel.rangeNm)} NM`);
  return {
    timeHr: round(leg.timeHr, 2),
    timeMin,
    distanceNm: round(leg.distanceNm, 1),
    groundSpeedKt: round(leg.groundSpeedKt),
    ...fuel,
    explanation: `${parts.join("; ")}.`,
  };
};

export const climbDescentPlanningMode: ModeHandler = (input) => {
  const altitudeChangeFt = requireInput(input, "altitudeChangeFt", 3000);
  const plan = climbDescentPlanning({
    altitudeChangeFt,
    verticalRateFpm: input.verticalRateFpm,
    distanceNm: input.distanceNm,
    groundSpeedKt: input.groundSpeedKt,
  });
  const direction = altitudeChangeFt > 0 ? "climb" : "descent";
  return {
    direction,
    altitudeChangeFt: Math.abs(altitudeChangeFt),
    verticalRateFpm: plan.verticalRateFpm,
    timeMin: plan.timeMinutes,
    distanceNm: plan.distanceNm,
    gradientDeg: plan.gradientDeg,
    gradientFtPerNm: plan.gradientFtPerNm,
    explanation: `${String(Math.abs(altitudeChangeFt))} ft ${direction}: ${String(plan.verticalRateFpm)} fpm over ${String(plan.distanceNm)} NM in ${String(plan.timeMinutes)} min (gradient ${String(plan.gradientDeg)}°, ${String(plan.gradientFtPerNm)} ft/NM).`,
  };
};

export const temperatureConversionMode: ModeHandler = ({ temperatureC, temperatureF }) => {
  if (temperatureC !== undefined) {
    const fahrenheit = celsiusToFahrenheit(temperatureC);
    return {
      celsius: temperatureC,
      fahrenheit,
      explanation: `${String(temperatureC)}°C = ${String(fahrenheit)}°F`,
    };
  }
  if (temperatureF !== undefined) {
    const celsius = fahrenheitToCelsius(temperatureF);
    return {
      celsius,
      fahrenheit: temperatureF,
      explanation: `${String(temperatureF)}°F = ${String(celsius)}°C`,
    };
  }
  throw new Error(
    "temperature_conversion needs temperatureC or temperatureF. Example: temperatureC: 20",
  );
};
