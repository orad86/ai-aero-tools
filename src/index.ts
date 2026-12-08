// Root export: the public aviation tools, the registry helpers, adapters and utilities.
export {
  tools,
  handlers,
  toolDomains,
  createTools,
  createToolRegistry,
  filterToolDomains,
  formatToolResult,
  PUBLIC_TOOL_DOMAINS,
  getAirportTool,
  getMetarTafTool,
  getNotamsTool,
  getWeatherForecastTool,
  getAirportTrafficTool,
  getAircraftPositionTool,
  checkPrecipitationTool,
  getRunwayInUseTool,
  findNearbyAirportsTool,
  getWaypointTool,
  findEnrouteRouteTool,
  findAirwayExitFixesTool,
  findAirwayEntryFixesTool,
} from "./tools";
export type {
  CreateToolsOptions,
  ToolDomain,
  ToolDomainConfig,
  ToolHandler,
  ToolModule,
  ToolRegistration,
  ToolRegistry,
} from "./tools";

// Built-in weight-and-balance profiles (type-certificate data, cited per profile).
export { BUILT_IN_PROFILES, BUILT_IN_MODELS } from "./tools/aircraft";
export type { AircraftProfile, BuiltInModel } from "./tools/aircraft";

export type { ToolResult, AviationHourlyRow } from "./types";

// Declaring tools, and converting them for other tool-calling formats
export { defineTool, isDefinedTool, inputJsonSchema, formatInputError } from "./tools/define-tool";
export type { DefinedTool, ToolMeta, ToolSpec, JsonSchemaObject } from "./tools/define-tool";
export type { ToolResult as DefinedToolResult } from "./tools/define-tool";
export { REVIEWED_TOOLS, PENDING_REVIEW } from "./tools/review-status";
export * from "./adapters";

export { getWeatherData } from "./utils/weather/aviation-weather";
export { parseMetarWeather } from "./utils/weather/parse-metar";
export { deriveAircraftCategory } from "./utils/aircraft-category";
export { getNotams } from "./utils/notam-api";
export { convertOpenMeteoHourlyRowToAviation } from "./utils/aviation-units";
export {
  getCached,
  setCache,
  invalidateCache,
  isCacheDisabled,
  setCacheTable,
  cacheTableName,
} from "./utils/cache";
export { TIMEOUTS, LIMITS } from "./config/constants";

// Data provenance
export { DATASETS, dataProvenance, MAX_AIRAC_CYCLES_BEHIND } from "./data/data-meta";
export type { DatasetId, DatasetMeta, DataProvenance, StaleData } from "./data/data-meta";
export { airacCycleAt } from "./utils/airac-cycle";

// Utilities
export { safeFetch, safeFetchBuffer } from "./utils/safe-fetch";
export type { SafeFetchOptions } from "./utils/safe-fetch";
export {
  validateICAO,
  normalizeICAO,
  validateLatitude,
  validateLongitude,
  validateCoordinates,
  validateWaypointId,
  validateFlightLevel,
  isSafeRegex,
} from "./utils/validators";
export { escapeXml } from "./utils/escape-xml";
export { mapTileConfig, OSM_TILE_URL, OSM_ATTRIBUTION } from "./utils/map-tiles";
export type { MapTileConfig } from "./utils/map-tiles";
export { logger, toolLogger, setLogLevel } from "./utils/logger";
export type { LogLevel, LogContext } from "./utils/logger";
export { LRUCache } from "./utils/lru-cache";
