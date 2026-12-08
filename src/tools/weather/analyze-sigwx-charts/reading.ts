// LLM reading of a SIGWX chart image (OpenAI vision). The prompt asks only for what is drawn near the
// route; the reply is validated with zod and rejected if it does not match.

import { z } from "zod";

import { callWeatherModel } from "../../../utils/llm";

export const SIGWX_MODEL = "gpt-4o";

const featureTypes = [
  "cb",
  "turbulence",
  "icing",
  "jet_stream",
  "tropopause",
  "volcano",
  "tropical_cyclone",
  "radiation",
  "other",
] as const;

export const sigwxReading = z.object({
  chartTitle: z.string(),
  issuedTime: z.string(),
  validTime: z.string(),
  featuresNearRoute: z.array(
    z.object({
      type: z.enum(featureTypes),
      description: z.string(),
      flightLevels: z.string(),
      location: z.string(),
    }),
  ),
  summary: z.string(),
});

export type SigwxReading = z.infer<typeof sigwxReading>;

const SYSTEM_PROMPT =
  "You read WAFS significant weather (SIGWX) charts for flight planning. Report only what is drawn on the chart; " +
  "never infer weather that is not shown. Reply with JSON only.";

function userPrompt(routeText: string): string {
  return [
    "Read this SIGWX chart. Route or area of interest (latitude, longitude):",
    routeText,
    "",
    "1. Copy the chart title, issue time and valid time exactly as printed.",
    "2. List every feature drawn on or within about 150 nm of the route: CB areas (with coverage such as ISOL/OCNL/FRQ/EMBD and top), turbulence areas (with levels), icing, jet streams (speed, level), tropopause heights, volcano or cyclone symbols. Give each one's flight levels as printed and where it is relative to the route.",
    "3. If nothing is drawn near the route, return an empty list and say so in the summary.",
    "",
    'JSON shape: {"chartTitle": string, "issuedTime": string, "validTime": string, "featuresNearRoute": [{"type": "cb"|"turbulence"|"icing"|"jet_stream"|"tropopause"|"volcano"|"tropical_cyclone"|"radiation"|"other", "description": string, "flightLevels": string, "location": string}], "summary": string}',
  ].join("\n");
}

/** Reads the chart (a data URL) for the given route; throws when the reply is not the expected JSON. */
export async function readSigwxChart(
  imageDataUrl: string,
  routeText: string,
): Promise<SigwxReading> {
  const reply = await callWeatherModel({
    system: SYSTEM_PROMPT,
    user: userPrompt(routeText),
    imageUrl: imageDataUrl,
    model: SIGWX_MODEL,
    temperature: 0,
    maxTokens: 1200,
  });
  const json = reply.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("The chart reading was not valid JSON; try again.");
  }
  const result = sigwxReading.safeParse(parsed);
  if (!result.success)
    throw new Error(
      `The chart reading did not have the expected fields: ${z.prettifyError(result.error)}`,
    );
  return result.data;
}
