// Altitude calculations: rules of thumb on the ISA model (FAA-H-8083-25C ch. 11; see src/utils/atmosphere.ts).

import { round } from "../../../utils/geodesy";
import {
  densityAltitude,
  inhgToHpa,
  isaTemperatureC,
  pressureAltitude,
  trueAltitude,
} from "../../../utils/atmosphere";
import { requireInput, requireQnhHpa, type ModeHandler } from "./require-input";

const signed = (value: number) => `${value >= 0 ? "+" : ""}${String(value)}`;

export const densityAltitudeMode: ModeHandler = (input) => {
  const pressureAltitudeFt = requireInput(input, "pressureAltitudeFt", 5000);
  const oatC = requireInput(input, "oatC", 30);
  const isaTemperature = round(isaTemperatureC(pressureAltitudeFt), 1);
  const isaDeviationC = round(oatC - isaTemperatureC(pressureAltitudeFt), 1);
  const densityAltitudeFt = densityAltitude(pressureAltitudeFt, oatC);
  return {
    densityAltitudeFt,
    pressureAltitudeFt,
    isaTemperatureC: isaTemperature,
    isaDeviationC,
    explanation: `At PA ${String(pressureAltitudeFt)} ft with OAT ${String(oatC)}°C (ISA${signed(isaDeviationC)}°C), density altitude is ${String(densityAltitudeFt)} ft.`,
  };
};

export const pressureAltitudeMode: ModeHandler = (input) => {
  const fieldElevationFt = requireInput(input, "fieldElevationFt", 1200);
  const qnhHpa = round(requireQnhHpa(input, inhgToHpa), 2);
  const pressureAltitudeFt = pressureAltitude(fieldElevationFt, qnhHpa);
  return {
    pressureAltitudeFt,
    fieldElevationFt,
    qnhHpa,
    explanation: `Field elevation ${String(fieldElevationFt)} ft with QNH ${String(qnhHpa)} hPa gives pressure altitude ${String(pressureAltitudeFt)} ft.`,
  };
};

export const trueAltitudeMode: ModeHandler = (input) => {
  const indicatedAltitudeFt = requireInput(input, "indicatedAltitudeFt", 10_000);
  const oatC = requireInput(input, "oatC", -20);
  const qnhHpa = round(requireQnhHpa(input, inhgToHpa), 2);
  const trueAltitudeFt = trueAltitude(indicatedAltitudeFt, oatC, qnhHpa);
  return {
    trueAltitudeFt,
    indicatedAltitudeFt,
    oatC,
    qnhHpa,
    explanation: `Indicated ${String(indicatedAltitudeFt)} ft with OAT ${String(oatC)}°C and QNH ${String(qnhHpa)} hPa gives true altitude ${String(trueAltitudeFt)} ft.`,
  };
};
