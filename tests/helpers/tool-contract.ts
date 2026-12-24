// Checks every reviewed public tool must pass (docs/conventions.md). Each returns a list of
// violations, so a failure names every problem at once.

import type { OpenAiToolDefinition } from "../../src/adapters";

/** Tool names that exist only in the ops deployment. Public descriptions must not mention them. */
export const OPS_ONLY_TOOL_NAMES = [
  "create_flight",
  "get_flight",
  "edit_flight",
  "update_flight",
  "delete_flight",
  "list_flights",
  "load_flight",
  "unload_flight",
  "save_flight",
  "get_active_flight",
  "add_flight_metadata",
  "get_flight_metadata",
  "list_flight_metadata",
  "update_flight_metadata",
  "delete_flight_metadata",
  "create_logbook_entry",
  "get_logbook_entry",
  "edit_logbook_entry",
  "delete_logbook_entry",
  "list_logbook_entries",
  "get_logbook_totals",
  "get_currency_status",
  "import_logbook_from_flight",
  "upload_document",
  "get_document",
  "replace_document",
  "delete_document",
  "list_documents",
  "load_document",
  "unload_document",
  "get_active_document",
  "analyze_document",
  "create_document",
  "schedule_task",
  "list_scheduled_tasks",
  "get_scheduled_task",
  "edit_scheduled_task",
  "cancel_scheduled_task",
  "create_monitor",
  "list_monitors",
  "get_monitor",
  "cancel_monitor",
  "send_email",
  "send_whatsapp",
  "search_web",
  "analyze_file",
  "search_wikipedia",
  "now",
  "jeppesen_rag_search",
  "getPilotHistory",
  "loadProfessionalGuidelines",
  "search_asrs",
  "list_aviation_sources",
];

export const INSTANCE_BOUND_PARAMS = ["flightId", "userId", "sessionId", "documentId"];

export const TOOL_NAME_PATTERN =
  /^(get|find|calculate|check|detect|compare|analyze|generate|render|search)_[a-z0-9]+(_[a-z0-9]+)*$/;

const WORKFLOW_COMMAND = /\b(you must call|MUST call|pass (it )?directly to)\b/i;

/** Acronyms written as words in camelCase names (docs/conventions.md). */
const CAMEL_CASE = /^[a-z][a-zA-Z0-9]*$/;

/** Boolean names (docs/conventions.md prefixes) carry no quantity, e.g. hasFuel. */
const BOOLEAN_PREFIX = /^(is|has|require|include|prefer)[A-Z]/;

/** A name ending in one of these words carries a physical quantity and needs a unit suffix (e.g. altitudeFt). */
const QUANTITY_WORDS = [
  "altitude",
  "distance",
  "speed",
  "fuel",
  "weight",
  "radius",
  "heading",
  "temperature",
  "elevation",
  "visibility",
  "rvr",
  "ceiling",
  "duration",
  "track",
  "course",
  "range",
  "endurance",
  "burn",
  "pressure",
];

type Schema = {
  type?: string | string[];
  properties?: Record<string, Schema>;
  items?: Schema | Schema[];
  anyOf?: Schema[];
  oneOf?: Schema[];
};

/** Every property name in a schema with its dotted path, including nested objects and array items. */
export function propertyPaths(
  schema: Schema | undefined,
  prefix = "",
): { name: string; path: string; isObject: boolean }[] {
  if (!schema || typeof schema !== "object") return [];
  const out: { name: string; path: string; isObject: boolean }[] = [];
  for (const [name, child] of Object.entries(schema.properties ?? {})) {
    const path = prefix ? `${prefix}.${name}` : name;
    out.push({ name, path, isObject: isObjectSchema(child) }, ...propertyPaths(child, path));
  }
  const nested = [
    ...(Array.isArray(schema.items) ? schema.items : schema.items ? [schema.items] : []),
    ...(schema.anyOf ?? []),
    ...(schema.oneOf ?? []),
  ];
  for (const child of nested) out.push(...propertyPaths(child, prefix ? `${prefix}[]` : "[]"));
  return out;
}

/** An object (or nullable object) schema: its name groups fields that carry their own units, e.g. fuel.tripLbs. */
function isObjectSchema(schema: Schema): boolean {
  const types = [schema.type, ...(schema.anyOf ?? []).map((option) => option.type)].flat();
  return types.includes("object");
}

export function contractViolations(definition: OpenAiToolDefinition): string[] {
  const { name, description = "", parameters } = definition.function;
  const violations: string[] = [];

  if (!TOOL_NAME_PATTERN.test(name))
    violations.push(`name "${name}" does not follow <verb>_<noun> with an allowed verb`);
  if (description.trim().length < 40) violations.push("description is shorter than 40 characters");
  if (WORKFLOW_COMMAND.test(description))
    violations.push("description commands the agent's workflow");
  for (const opsName of OPS_ONLY_TOOL_NAMES) {
    if (new RegExp(`\\b${opsName}\\b`).test(description))
      violations.push(`description mentions ops-only tool ${opsName}`);
  }

  for (const { name: param, path, isObject } of propertyPaths(parameters as Schema)) {
    if (INSTANCE_BOUND_PARAMS.includes(param)) violations.push(`${path}: instance-bound parameter`);
    if (!CAMEL_CASE.test(param)) violations.push(`${path}: not camelCase`);
    const lower = param.toLowerCase();
    const isQuantity = !isObject && !BOOLEAN_PREFIX.test(param);
    if (isQuantity && QUANTITY_WORDS.some((word) => lower.endsWith(word)))
      violations.push(`${path}: quantity without a unit suffix`);
  }
  return violations;
}
