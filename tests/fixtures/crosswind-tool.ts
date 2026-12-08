// A small tool built with defineTool, used to exercise the tooling and the contract checks.
import { z } from "zod";

import { defineTool } from "../../src/tools/define-tool";

const input = z.object({
  runwayHeadingDeg: z.number().min(0).max(360).describe("Runway heading, degrees true"),
  windDirectionDeg: z.number().min(0).max(360).describe("Wind direction, degrees true"),
  windSpeedKt: z.number().min(0).max(250).describe("Wind speed, knots"),
  gustKt: z.number().min(0).max(250).optional().describe("Gust speed, knots"),
});

/** Crosswind and headwind components: speed × sin/cos of the wind angle (FAA-H-8083-25, chapter 11). */
export const crosswindTool = defineTool({
  name: "calculate_crosswind",
  description:
    "Crosswind and headwind components for a runway. Inputs: runway heading, wind direction and speed, optional gust. Returns crosswindKt (positive from the right), headwindKt (negative is a tailwind) and gustCrosswindKt.",
  input,
  example: { runwayHeadingDeg: 270, windDirectionDeg: 300, windSpeedKt: 20 },
  run: ({ runwayHeadingDeg, windDirectionDeg, windSpeedKt, gustKt }) => {
    const angle = ((windDirectionDeg - runwayHeadingDeg) * Math.PI) / 180;
    const round = (value: number) => Math.round(value * 10) / 10;
    if (windSpeedKt === 0 && gustKt === undefined)
      throw new Error("Calm wind: no components to compute.");
    return {
      crosswindKt: round(windSpeedKt * Math.sin(angle)),
      headwindKt: round(windSpeedKt * Math.cos(angle)),
      gustCrosswindKt: gustKt === undefined ? null : round(gustKt * Math.sin(angle)),
    };
  },
});
