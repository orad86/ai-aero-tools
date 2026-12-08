// Shared type definitions for ai-aero-tools

// Re-export common tool output types
export * from "./tool-output";

/**
 * Tool handler function type - executed by tools with any parameters
 */
export type ToolHandler = (params: any) => Promise<any>;

/**
 * Standard tool result interface
 * All tools should return this structure for consistency
 */
export interface ToolResult<T = unknown> {
  /** Whether the tool execution was successful */
  success: boolean;
  /** Data returned on success. Only present when success=true */
  data?: T;
  /** Error message on failure. Only present when success=false */
  error?: string;
}

export interface LoadGuidelinesInput {
  groupId: string;
}

export interface LoadGuidelinesOutput {
  groupId: string;
  guidelines: Array<{
    ruleId: string;
    rule: string;
    isActive: boolean;
  }>;
}

export interface PilotHistoryInput {
  userId: string;
  currentOrigin: string;
  currentDestination: string;
  currentDepartureTime: string;
}

export interface PilotHistoryRecord {
  assessmentId: string;
  origin: string;
  destination: string;
  departureTime: string;
  timestamp: string;
  safetyRank: number;
  postFlightEvaluation?: unknown;
  daysSince: number;
}

export interface PilotSafetyFactor {
  name: string;
  impact: "positive" | "negative";
  description: string;
  source: string;
  severity: "low" | "medium" | "high";
  score: number;
  mitigation?: string;
}

export interface PilotHistoryOutput {
  pilotHistory: PilotHistoryRecord[];
  safetyFactors: PilotSafetyFactor[];
}

export interface AviationHourlyRow {
  timeUtc: string;
  weather_code?: unknown;
  temperature_c?: number;
  wind_speed_kt?: number;
  wind_gust_kt?: number;
  wind_dir_deg?: number;
  visibility_sm?: number;
  pressure_inhg?: number;
  surface_pressure_inhg?: number;
  precipitation_in?: number;
  freezing_level_ft?: number;
  cloud_cover_pct?: number;
  cloud_cover_low_pct?: number;
  cloud_cover_mid_pct?: number;
  cloud_cover_high_pct?: number;
  temperature_850hPa_c?: number;
  temperature_700hPa_c?: number;
  relative_humidity_850hPa_pct?: number;
  relative_humidity_700hPa_pct?: number;
  wind_speed_850hPa_kt?: number;
  wind_dir_850hPa_deg?: number;
  wind_speed_700hPa_kt?: number;
  wind_dir_700hPa_deg?: number;
}
