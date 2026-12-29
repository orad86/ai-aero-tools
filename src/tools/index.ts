// Public tool registry: the 58 generic aviation tools.
// Deployment-specific tools (a flight store, messaging, ...) are never imported here.

import {
  createToolRegistry,
  filterToolDomains,
  type CreateToolsOptions,
  type ToolDomainConfig,
  type ToolRegistry,
} from "./registry";

import {
  getMetarTafTool,
  getWeatherForecastTool,
  calculateForecastAccuracyTool,
  checkPrecipitationTool,
  calculateCloudBaseTool,
  calculateRvrConversionTool,
  getWindsAloftTool,
  analyzeSigwxChartsTool,
  getWeatherChartTool,
  detectWeatherHazardsTool,
  getBriefingChangesTool,
  generateWeatherChartsTool,
} from "./weather";
import {
  getWaypointTool,
  getNavaidTool,
  getAirwayTool,
  findAirwaysByWaypointTool,
  findEnrouteRouteTool,
  findCvfrRouteTool,
  findAirwayExitFixesTool,
  findAirwayEntryFixesTool,
  calculateMinimumSafeAltitudeTool,
  generateNavLogTool,
  getOceanicTracksTool,
} from "./navigation";
import {
  getAirportTool,
  findNearbyAirportsTool,
  getNotamsTool,
  getAirportTrafficTool,
  getRunwayInUseTool,
  getAirspaceDensityTool,
} from "./airspace";
import {
  calculateWeightBalanceTool,
  getAircraftPerformanceTool,
  getAircraftPositionTool,
} from "./aircraft";
import { getAviationNewsTool, getSunriseSunsetTool } from "./utilities";
import { getCfrSectionTool, searchCfrRegulationsTool, searchKnowledgeBaseTool } from "./reference";
import {
  generateFlightBriefingTool,
  generateFlightPlanTool,
  generateGeneralDeclarationTool,
} from "./documents";
import {
  calculateE6bTool,
  calculatePetTool,
  calculatePnrTool,
  calculateGlideRangeTool,
  detectOverwaterSegmentsTool,
  checkFlightComplianceTool,
  detectIcingRiskTool,
  compareDiversionsTool,
  calculateOptimalAltitudeTool,
  calculateFuelProfileTool,
  findWeatherDeviationTool,
  compareSpeedProfilesTool,
  calculateFlightDutyPeriodTool,
  calculateColdTemperatureCorrectionTool,
  checkPlanAssumptionsTool,
} from "./flight-planning";
import { renderNotamMapTool, renderRouteMapTool, renderVerticalProfileTool } from "./visualization";

export type {
  CreateToolsOptions,
  ToolDomain,
  ToolDomainConfig,
  ToolHandler,
  ToolModule,
  ToolRegistration,
  ToolRegistry,
} from "./registry";
export { createToolRegistry, filterToolDomains } from "./registry";

/** The public tools, grouped by domain. */
export const PUBLIC_TOOL_DOMAINS: ToolDomainConfig[] = [
  {
    id: "weather",
    label: "Weather & Environment",
    description: "Observations, forecasts, and anomaly detection for situational awareness.",
    tools: [
      { tool: getMetarTafTool },
      { tool: getWeatherForecastTool },
      { tool: calculateForecastAccuracyTool },
      { tool: checkPrecipitationTool },
      { tool: calculateCloudBaseTool },
      { tool: calculateRvrConversionTool },
      { tool: getWindsAloftTool },
      { tool: analyzeSigwxChartsTool },
      { tool: getWeatherChartTool },
      { tool: detectWeatherHazardsTool },
      { tool: getBriefingChangesTool },
      { tool: generateWeatherChartsTool },
      { tool: generateFlightBriefingTool },
    ],
  },
  {
    id: "navigation",
    label: "Navigation & Routing",
    description:
      "Enroute airway search, North Atlantic tracks, airway exit/entry fixes near airports, nav logs, terrain clearance and navigation lookups. find_cvfr_route covers Israeli domestic VFR.",
    tools: [
      { tool: findEnrouteRouteTool },
      { tool: getOceanicTracksTool },
      { tool: findCvfrRouteTool },
      { tool: findAirwayExitFixesTool },
      { tool: findAirwayEntryFixesTool },
      { tool: generateNavLogTool },
      { tool: calculateMinimumSafeAltitudeTool },
      { tool: getWaypointTool },
      { tool: getNavaidTool },
      { tool: getAirwayTool },
      { tool: findAirwaysByWaypointTool },
    ],
  },
  {
    id: "airspace",
    label: "Airspace & Airports",
    description: "Airport data, nearby airports, NOTAMs and live traffic.",
    tools: [
      { tool: getAirportTool },
      { tool: findNearbyAirportsTool },
      { tool: getNotamsTool },
      { tool: getAirportTrafficTool },
      { tool: getRunwayInUseTool },
      { tool: getAirspaceDensityTool },
    ],
  },
  {
    id: "aircraft",
    label: "Aircraft Performance & Weight",
    description: "Aircraft locating, performance modelling, and weight & balance.",
    tools: [
      { tool: getAircraftPerformanceTool },
      { tool: getAircraftPositionTool },
      { tool: calculateWeightBalanceTool },
    ],
  },
  {
    id: "flight_planning",
    label: "Flight Planning & Risk",
    description:
      "Performance envelopes, contingencies, compliance, optimization, and flight plan documents.",
    tools: [
      { tool: calculateE6bTool },
      { tool: calculatePetTool },
      { tool: calculatePnrTool },
      { tool: calculateGlideRangeTool },
      { tool: detectOverwaterSegmentsTool },
      { tool: checkFlightComplianceTool },
      { tool: detectIcingRiskTool },
      { tool: compareDiversionsTool },
      { tool: calculateOptimalAltitudeTool },
      { tool: calculateFuelProfileTool },
      { tool: findWeatherDeviationTool },
      { tool: compareSpeedProfilesTool },
      { tool: calculateFlightDutyPeriodTool },
      { tool: calculateColdTemperatureCorrectionTool },
      { tool: checkPlanAssumptionsTool },
      { tool: generateFlightPlanTool },
      { tool: generateGeneralDeclarationTool },
    ],
  },
  {
    id: "intelligence",
    label: "Knowledge & Intelligence",
    description: "Regulations, aviation news, and a deployment's own knowledge base.",
    tools: [
      { tool: searchCfrRegulationsTool },
      { tool: getCfrSectionTool },
      { tool: getAviationNewsTool },
      { tool: searchKnowledgeBaseTool },
    ],
  },
  {
    id: "utilities",
    label: "Utilities",
    description: "Sunrise, sunset and twilight times.",
    tools: [{ tool: getSunriseSunsetTool }],
  },
  {
    id: "visualization",
    label: "Visualization",
    description: "Route, profile and NOTAM map renderers.",
    tools: [
      { tool: renderRouteMapTool },
      { tool: renderVerticalProfileTool },
      { tool: renderNotamMapTool },
    ],
  },
];

const registry = createToolRegistry(PUBLIC_TOOL_DOMAINS);

/** All public tool definitions (OpenAI function-calling format). */
export const tools = registry.tools;
/** Public tool name → handler. Use it to dispatch the tool calls a model returns. */
export const handlers = registry.handlers;
export const toolDomains = registry.toolDomains;

/**
 * A filtered set of the public tools, e.g.
 * `createTools({ domains: ["weather"], exclude: ["get_winds_aloft"], hideUnconfigured: true })`.
 */
export function createTools(options: CreateToolsOptions = {}): ToolRegistry {
  return createToolRegistry(filterToolDomains(PUBLIC_TOOL_DOMAINS, options));
}

/** Helper to format tool results into a consistent shape. */
export function formatToolResult(toolName: string, result: any) {
  if (
    result.tool &&
    result.success !== undefined &&
    (result.data !== undefined || result.error !== undefined)
  ) {
    return result;
  }
  if (result.error) {
    return { tool: toolName, success: false, error: result.error, data: null };
  }
  return { tool: toolName, success: true, data: result.data || result };
}

export * from "./weather";
export * from "./navigation";
export * from "./airspace";
export * from "./aircraft";
export * from "./utilities";
export * from "./reference";
export * from "./documents";
export * from "./flight-planning";
export * from "./visualization";
