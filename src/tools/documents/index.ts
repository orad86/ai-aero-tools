// Flight documents: ICAO flight plan, General Declaration and flight briefing. Each takes the flight
// inline; the ops deployment adds versions that load a stored flight by flightId.

export * from "./generate-flight-plan";
export * from "./generate-general-declaration";
export * from "./generate-flight-briefing";
export { flightSchema, EXAMPLE_FLIGHT, type FlightInput } from "./shared/flight-schema";
export { icaoFlightPlanMessage, type IcaoMessage } from "./shared/icao-message";
export { composeField18, parseField18, FIELD_18_INDICATORS } from "./shared/field18";
