// zod blocks shared by the navigation tools.

import { z } from "zod";

/** A waypoint, fix, navaid, CVFR point or airport identifier, upper-cased. */
export const identifierSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9]{2,11}$/, "2-11 letters or digits: a name, or coordinates such as 55N020W")
  .transform((value) => value.toUpperCase());

/** An airport ICAO code, upper-cased. */
export const icaoSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9]{4}$/, "a 4-character ICAO code")
  .transform((value) => value.toUpperCase());

export const latitudeSchema = z.number().min(-90).max(90);
export const longitudeSchema = z.number().min(-180).max(180);

export const maxResultsSchema = z.number().int().min(1).max(50);

/** An ATS route designator (ICAO Annex 11, Appendix 1), e.g. UL53, M10, L617, T123, upper-cased. */
export const airwaySchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{1,3}[0-9]{1,4}[A-Za-z]?$/, "an airway designator such as UL53")
  .transform((value) => value.toUpperCase());

/** Note for a route through UK or Irish free-route airspace. */
export const FREE_ROUTE_NOTE =
  "Free-route airspace: the DCT legs through UK and Irish free-route airspace join published FRA points (entry, intermediate, exit, arrival and departure connecting) inside each area's levels (UK FL245/FL255 and up, Ireland FL075 and up, the oceanic transition areas FL055 and up). Route Availability Document (RAD) restrictions, cross-border directs and other states' free-route airspace are not checked: validate the route with the flight planning system (IFPS).";

/** Note shared by the airway tools: which altitude limits the graph has. */
export const AIRWAY_LIMITS_NOTE =
  "Altitude limits: US airways (FAA NASR) carry their minimum enroute and maximum authorised altitudes; elsewhere the bundled airway graph has upper limits only. Check the AIP.";
