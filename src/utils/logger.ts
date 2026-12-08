// Structured logging utility for aviation tools
// Outputs JSON-structured log lines with severity, context, and correlation IDs

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogContext {
  /** Tool or module name */
  module?: string;
  /** Specific tool name (snake_case) */
  tool?: string;
  /** Correlation/request ID for tracing */
  correlationId?: string;
  /** Additional structured data */
  [key: string]: unknown;
}

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  module?: string;
  tool?: string;
  correlationId?: string;
  error?: string;
  stack?: string;
  [key: string]: unknown;
}

const LOG_LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

/** AERO_LOG_LEVEL (legacy LOG_LEVEL): debug, info, warn or error; anything else means info. */
export function logLevelFrom(env: NodeJS.ProcessEnv): LogLevel {
  // || so an empty AERO_LOG_LEVEL (from a .env template) falls through to LOG_LEVEL.
  const value = (env.AERO_LOG_LEVEL || env.LOG_LEVEL || "").toLowerCase();
  // Own keys only: `in` would also accept inherited names such as "constructor".
  return Object.prototype.hasOwnProperty.call(LOG_LEVEL_PRIORITY, value)
    ? (value as LogLevel)
    : "info";
}

let minLevel: LogLevel = logLevelFrom(process.env);
let forceStderr = false;

export function setLogLevel(level: LogLevel): void {
  minLevel = level;
}

/** Route all log output to stderr (required for MCP stdio transport). */
export function setLogToStderr(enabled: boolean): void {
  forceStderr = enabled;
}

function shouldLog(level: LogLevel): boolean {
  return LOG_LEVEL_PRIORITY[level] >= LOG_LEVEL_PRIORITY[minLevel];
}

function formatEntry(
  level: LogLevel,
  message: string,
  context?: LogContext,
  error?: unknown,
): LogEntry {
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level,
    message,
  };

  if (context) {
    const { module, tool, correlationId, ...rest } = context;
    if (module) entry.module = module;
    if (tool) entry.tool = tool;
    if (correlationId) entry.correlationId = correlationId;
    Object.assign(entry, rest);
  }

  if (error) {
    if (error instanceof Error) {
      entry.error = error.message;
      if (error.stack) entry.stack = error.stack;
    } else {
      entry.error = String(error);
    }
  }

  return entry;
}

function emit(entry: LogEntry): void {
  const line = JSON.stringify(entry);
  if (forceStderr) {
    process.stderr.write(line + "\n");
    return;
  }
  if (entry.level === "error") {
    console.error(line);
  } else if (entry.level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  debug(message: string, context?: LogContext): void {
    if (shouldLog("debug")) emit(formatEntry("debug", message, context));
  },

  info(message: string, context?: LogContext): void {
    if (shouldLog("info")) emit(formatEntry("info", message, context));
  },

  warn(message: string, context?: LogContext, error?: unknown): void {
    if (shouldLog("warn")) emit(formatEntry("warn", message, context, error));
  },

  error(message: string, context?: LogContext, error?: unknown): void {
    if (shouldLog("error")) emit(formatEntry("error", message, context, error));
  },

  /** Create a child logger with preset context fields */
  child(baseContext: LogContext) {
    return {
      debug: (msg: string, ctx?: LogContext) => logger.debug(msg, { ...baseContext, ...ctx }),
      info: (msg: string, ctx?: LogContext) => logger.info(msg, { ...baseContext, ...ctx }),
      warn: (msg: string, ctx?: LogContext, err?: unknown) =>
        logger.warn(msg, { ...baseContext, ...ctx }, err),
      error: (msg: string, ctx?: LogContext, err?: unknown) =>
        logger.error(msg, { ...baseContext, ...ctx }, err),
    };
  },
};

/**
 * Create a logger scoped to a specific tool.
 * Usage: const log = toolLogger("get_metar");
 */
export function toolLogger(toolName: string, moduleName?: string) {
  return logger.child({ tool: toolName, module: moduleName || "tools" });
}
