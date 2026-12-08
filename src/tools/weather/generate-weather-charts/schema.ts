import { z } from "zod";

export const chartInput = z.object({
  title: z.string().min(1).max(120).describe('Chart title, e.g. "SIGWX FL100-450 EUR"'),
  url: z
    .url()
    .max(500)
    .describe("https URL of the chart image on ippc.no, vedur.is or aviationweather.gov"),
  validTime: z
    .string()
    .max(60)
    .optional()
    .describe('Validity as printed on the chart, e.g. "12 UTC 07 DEC 2026"'),
  source: z.string().max(80).optional().describe('Issuer, e.g. "WAFC London"'),
  description: z.string().max(1000).optional().describe("Caption shown under the chart"),
});

export const generateWeatherChartsInput = z.object({
  charts: z.array(chartInput).min(1).max(8).describe("Charts to include, in display order (1-8)"),
});

export type ChartInput = z.output<typeof chartInput>;
export type GenerateWeatherChartsInput = z.output<typeof generateWeatherChartsInput>;
