/**
 * Common Tool Output Interface
 *
 * All tools in ai-aero-tools should follow this output structure for consistency.
 * This enables AI agents to reliably parse and use tool responses.
 */

/**
 * Standard tool output structure
 *
 * @template T - The type of data returned on success
 */
export interface ToolOutput<T = unknown> {
  /** Whether the tool execution was successful */
  success: boolean;

  /** The data returned on success. Only present when success=true */
  data?: T;

  /** Error message on failure. Only present when success=false.
   * Should be actionable - include what's missing and how to fix it. */
  error?: string;
}

/**
 * Output for tools that can generate printable documents (PDF-capable)
 *
 * Tools that implement this interface:
 * - calculate_weight_balance
 * - generate_flight_plan
 * - generate_flight_briefing
 * - generate_nav_log
 *
 * To create a PDF from formattedHtml:
 * 1. Call the tool to get data + formattedHtml
 * 2. Call create_document({ content: formattedHtml, format: 'html' })
 */
export interface DocumentToolOutput<T = unknown> extends ToolOutput<T & { formattedHtml: string }> {
  data?: T & {
    /** Complete HTML document ready for PDF conversion via create_document tool */
    formattedHtml: string;
  };
}

/**
 * Standard error message format guidelines:
 *
 * 1. State what's missing: "Missing required parameter: flightId"
 * 2. Explain what's expected: "Provide the ID of a flight created via create_flight tool"
 * 3. Give an example: "Example: { flightId: 'flight-abc123' }"
 * 4. Optionally list available options: "Available flights: flight-123 (KJFK-KLAX)"
 *
 * Example:
 * "Missing required parameter: aircraftType. Provide an ICAO aircraft type code.
 *  Available types: C172, C182, PA28, SR22.
 *  Example: { aircraftType: 'C172', loads: { pilot: 180 }, fuelGallons: 40 }"
 */

/**
 * Tool categories and their output patterns:
 *
 * 1. DOCUMENT TOOLS (have formattedHtml):
 *    - calculate_weight_balance: W&B data + formattedHtml
 *    - generate_flight_plan: Flight plan formats + formattedHtml
 *    - generate_flight_briefing: Briefing data + formattedHtml
 *    - generate_nav_log: Nav log data + formattedHtml
 *
 * 2. DATA TOOLS (structured data only):
 *    - get_metar_taf: METAR/TAF data
 *    - get_notams: NOTAM data
 *    - get_airport: Airport data
 *    - get_waypoint: Waypoint data
 *    - get_aircraft_position: Aircraft position data
 *    - get_aircraft_performance: Performance data
 *    - get_weather_forecast: Forecast data
 *    - find_enroute_route: Airway route between waypoints/airports
 *    - find_airway_exit_fixes / find_airway_entry_fixes: Airway fixes near the departure / destination
 *
 * 3. ACTION TOOLS (perform actions):
 *    - create_flight, edit_flight, delete_flight: Flight CRUD
 *    - create_document: PDF generation
 *    - send_email, send_sms: Communication
 *    - schedule_task: Task scheduling
 *
 * 4. UTILITY TOOLS:
 *    - now: Current time
 */

/**
 * An image a tool returns for the calling model to look at (a weather chart, for example). Tools put
 * images in `data.images`; the MCP and Anthropic adapters send each as an image block and leave a short
 * descriptor in the JSON text. OpenAI-format callers get the base64 in the JSON as is.
 */
export type ImageMimeType = "image/png" | "image/gif" | "image/jpeg" | "image/webp";

export const IMAGE_MIME_TYPES: readonly ImageMimeType[] = [
  "image/png",
  "image/gif",
  "image/jpeg",
  "image/webp",
];

export interface ToolImage {
  /** Image type read from the file's bytes. */
  mimeType: ImageMimeType;
  /** The image, base64-encoded (no data: prefix). */
  data: string;
  /** What the image shows, e.g. "WAFS wind/temperature FL100, area C". */
  title?: string;
}
