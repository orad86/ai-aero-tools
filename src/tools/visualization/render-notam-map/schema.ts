// The NOTAMs as get_notams returns them. geo keeps get_notams' own { lat, lon } points.

import { z } from "zod";

import { heightPx, includeBasemap, title, widthPx } from "../shared/schema";

/** The Q-line radius that means the whole FIR (ICAO Doc 8126). */
export const FIR_WIDE_RADIUS_NM = 999;

const geoPoint = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
const radiusNm = z.number().min(0).max(FIR_WIDE_RADIUS_NM);
const altBound = z.object({
  value: z.number(),
  unit: z.enum(["FT", "FL", "M"]),
  ref: z.enum(["AMSL", "AGL", "SFC"]),
});

const geo = z.object({
  center: geoPoint,
  radiusNm,
  polygon: z.array(geoPoint).max(500).optional(),
  extraCircles: z
    .array(z.object({ center: geoPoint, radiusNm }))
    .max(50)
    .optional(),
  extraPoints: z.array(geoPoint).max(200).optional(),
  altBounds: z.object({ lower: altBound.optional(), upper: altBound.optional() }).optional(),
});

const nullableText = (max: number) => z.string().max(max).nullish();

const notam = z.object({
  id: z.string().trim().min(1).max(40).describe("e.g. A1234/26"),
  location: nullableText(10),
  qcode: nullableText(10),
  startUtc: nullableText(40),
  endUtc: nullableText(40),
  isPermanent: z.boolean().optional(),
  text: z.string().max(10_000).default(""),
  summary: nullableText(2000),
  geo: geo.nullable().describe("Parsed geometry, as get_notams gives it; null when none"),
});

export type MapNotam = z.output<typeof notam>;
export type NotamGeometry = z.output<typeof geo>;

export const renderNotamMapInput = z.object({
  notams: z
    .array(notam)
    .min(1)
    .max(300)
    .describe(
      "NOTAMs as get_notams returns them (id, location, qcode, startUtc, endUtc, text, summary, geo)",
    ),
  colorBy: z
    .enum(["category", "location"])
    .default("category")
    .describe(
      "category: critical / operational / informational by ICAO NOTAM code; location: one colour per A) location",
    ),
  includeFirWide: z
    .boolean()
    .default(false)
    .describe(
      "Mark FIR-wide NOTAMs (Q-line radius 999) on the map at their centre (the circle would cover the FIR); otherwise they are only listed",
    ),
  title: title("NOTAM Map"),
  widthPx: widthPx(1000),
  heightPx: heightPx(700),
  includeBasemap,
});

export type RenderNotamMapInput = z.output<typeof renderNotamMapInput>;
