// Wind calculations: runway components and the wind triangle (FAA-H-8083-25 chapters 11 and 16),
// and the 1-in-60 off-course rule.

import {
  crosswindComponents,
  offCourseCorrection,
  windCorrection,
} from "../../../utils/atmosphere";
import { requireInput, type ModeHandler } from "./require-input";

const runwayNumber = (headingDeg: number) =>
  String(Math.round(headingDeg / 10) || 36).padStart(2, "0");

export const crosswindComponentMode: ModeHandler = (input) => {
  const runwayHeadingDeg = requireInput(input, "runwayHeadingDeg", 270);
  const windDirectionDeg = requireInput(input, "windDirectionDeg", 310);
  const windSpeedKt = requireInput(input, "windSpeedKt", 15);
  const { headwind, crosswind } = crosswindComponents(
    runwayHeadingDeg,
    windDirectionDeg,
    windSpeedKt,
  );
  const along = headwind >= 0 ? "headwind" : "tailwind";
  const side = crosswind >= 0 ? "from the right" : "from the left";
  return {
    headwindKt: headwind,
    crosswindKt: crosswind,
    runwayHeadingDeg,
    windDirectionDeg,
    windSpeedKt,
    explanation: `RWY ${runwayNumber(runwayHeadingDeg)}, wind ${String(windDirectionDeg)}°/${String(windSpeedKt)} kt: ${String(Math.abs(headwind))} kt ${along}, ${String(Math.abs(crosswind))} kt crosswind ${side}.`,
  };
};

export const windCorrectionMode: ModeHandler = (input) => {
  const trueCourseDeg = requireInput(input, "trueCourseDeg", 90);
  const tasKt = requireInput(input, "tasKt", 120);
  const windDirectionDeg = requireInput(input, "windDirectionDeg", 270);
  const windSpeedKt = requireInput(input, "windSpeedKt", 20);
  const { wca, gs, th } = windCorrection(trueCourseDeg, tasKt, windDirectionDeg, windSpeedKt);
  return {
    windCorrectionAngleDeg: wca,
    groundSpeedKt: gs,
    trueHeadingDeg: th,
    trueCourseDeg,
    tasKt,
    windDirectionDeg,
    windSpeedKt,
    explanation: `TC ${String(trueCourseDeg)}°, TAS ${String(tasKt)} kt, wind ${String(windDirectionDeg)}°/${String(windSpeedKt)} kt: WCA ${wca >= 0 ? "+" : ""}${String(wca)}°, TH ${String(th)}°, GS ${String(gs)} kt.`,
  };
};

export const offCourseCorrectionMode: ModeHandler = (input) => {
  const distanceOffCourseNm = requireInput(input, "distanceOffCourseNm", 2);
  const distanceFlownNm = requireInput(input, "distanceFlownNm", 60);
  const distanceRemainingNm = requireInput(input, "distanceRemainingNm", 40);
  const result = offCourseCorrection(distanceOffCourseNm, distanceFlownNm, distanceRemainingNm);
  return {
    trackErrorDeg: result.trackErrorDeg,
    correctionToDestinationDeg: result.correctionToDestDeg,
    totalCorrectionDeg: result.totalCorrectionDeg,
    distanceOffCourseNm,
    distanceFlownNm,
    distanceRemainingNm,
    explanation: `${String(distanceOffCourseNm)} NM off course after ${String(distanceFlownNm)} NM: track error ${String(result.trackErrorDeg)}°, correction to destination ${String(result.correctionToDestDeg)}°, total correction ${String(result.totalCorrectionDeg)}° (1-in-60 rule).`,
  };
};
