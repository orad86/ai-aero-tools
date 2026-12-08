// zod blocks shared by the airspace tools.

import { z } from "zod";

import { MAX_TRAFFIC_RADIUS_NM } from "../../../utils/adsb/area";

export { icaoSchema, latitudeSchema, longitudeSchema } from "../../navigation/shared/schema";

/** Radius of a live-traffic query, nautical miles (the ADS-B sources accept up to 250). */
export const trafficRadiusSchema = z.number().min(1).max(MAX_TRAFFIC_RADIUS_NM);
