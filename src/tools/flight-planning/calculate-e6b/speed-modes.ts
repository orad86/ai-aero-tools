// Airspeed conversions: CAS to TAS and back with the subsonic compressible equations (ISA pressure at
// the pressure altitude, actual temperature), and Mach from the speed of sound.

import {
  casFromTas,
  machFromCas,
  machNumber,
  speedOfSoundKt,
  tasFromCas,
} from "../../../utils/atmosphere";
import { requireInput, type ModeHandler } from "./require-input";

export const trueAirspeedMode: ModeHandler = (input) => {
  const casKt = requireInput(input, "casKt", 120);
  const pressureAltitudeFt = requireInput(input, "pressureAltitudeFt", 8000);
  const oatC = requireInput(input, "oatC", -5);
  const tasKt = tasFromCas(casKt, pressureAltitudeFt, oatC);
  // From CAS, not from the rounded TAS.
  const mach = Math.round(machFromCas(casKt, pressureAltitudeFt) * 1000) / 1000;
  return {
    tasKt,
    casKt,
    mach,
    pressureAltitudeFt,
    oatC,
    explanation: `CAS ${String(casKt)} kt at PA ${String(pressureAltitudeFt)} ft and OAT ${String(oatC)}°C gives TAS ${String(tasKt)} kt (Mach ${String(mach)}).`,
  };
};

export const calibratedAirspeedMode: ModeHandler = (input) => {
  const tasKt = requireInput(input, "tasKt", 145);
  const pressureAltitudeFt = requireInput(input, "pressureAltitudeFt", 8000);
  const oatC = requireInput(input, "oatC", -5);
  const casKt = casFromTas(tasKt, pressureAltitudeFt, oatC);
  return {
    casKt,
    tasKt,
    pressureAltitudeFt,
    oatC,
    explanation: `TAS ${String(tasKt)} kt at PA ${String(pressureAltitudeFt)} ft and OAT ${String(oatC)}°C gives CAS ${String(casKt)} kt.`,
  };
};

export const machNumberMode: ModeHandler = (input) => {
  const tasKt = requireInput(input, "tasKt", 250);
  const oatC = requireInput(input, "oatC", -30);
  const mach = machNumber(tasKt, oatC);
  const speedOfSound = speedOfSoundKt(oatC);
  return {
    mach,
    tasKt,
    speedOfSoundKt: speedOfSound,
    oatC,
    explanation: `TAS ${String(tasKt)} kt at OAT ${String(oatC)}°C is Mach ${String(mach)} (speed of sound ${String(speedOfSound)} kt).`,
  };
};
