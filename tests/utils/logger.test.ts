import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { logLevelFrom, logger, setLogLevel, toolLogger } from "../../src/utils/logger";

describe("logger", () => {
  let logSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    // Reset to default level
    setLogLevel("debug");
  });

  afterEach(() => {
    logSpy.mockRestore();
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });

  describe("log levels", () => {
    it("logger.debug outputs via console.log", () => {
      logger.debug("debug message");
      expect(logSpy).toHaveBeenCalledOnce();
      const entry = JSON.parse(logSpy.mock.calls[0][0]);
      expect(entry.level).toBe("debug");
      expect(entry.message).toBe("debug message");
    });

    it("logger.info outputs via console.log", () => {
      logger.info("info message");
      expect(logSpy).toHaveBeenCalledOnce();
      const entry = JSON.parse(logSpy.mock.calls[0][0]);
      expect(entry.level).toBe("info");
      expect(entry.message).toBe("info message");
    });

    it("logger.warn outputs via console.warn", () => {
      logger.warn("warn message");
      expect(warnSpy).toHaveBeenCalledOnce();
      const entry = JSON.parse(warnSpy.mock.calls[0][0]);
      expect(entry.level).toBe("warn");
      expect(entry.message).toBe("warn message");
    });

    it("logger.error outputs via console.error", () => {
      logger.error("error message");
      expect(errorSpy).toHaveBeenCalledOnce();
      const entry = JSON.parse(errorSpy.mock.calls[0][0]);
      expect(entry.level).toBe("error");
      expect(entry.message).toBe("error message");
    });

    it("outputs include a timestamp", () => {
      logger.info("ts check");
      const entry = JSON.parse(logSpy.mock.calls[0][0]);
      expect(entry.timestamp).toBeDefined();
      // Should be ISO format
      expect(new Date(entry.timestamp).toISOString()).toBe(entry.timestamp);
    });
  });

  describe("log level filtering", () => {
    it("suppresses debug when level is info", () => {
      setLogLevel("info");
      logger.debug("should be suppressed");
      logger.info("should appear");
      expect(logSpy).toHaveBeenCalledOnce();
      const entry = JSON.parse(logSpy.mock.calls[0][0]);
      expect(entry.message).toBe("should appear");
    });

    it("suppresses debug and info when level is warn", () => {
      setLogLevel("warn");
      logger.debug("no");
      logger.info("no");
      logger.warn("yes");
      expect(logSpy).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledOnce();
    });

    it("only allows error when level is error", () => {
      setLogLevel("error");
      logger.debug("no");
      logger.info("no");
      logger.warn("no");
      logger.error("yes");
      expect(logSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledOnce();
    });

    it("allows all levels when set to debug", () => {
      setLogLevel("debug");
      logger.debug("d");
      logger.info("i");
      logger.warn("w");
      logger.error("e");
      expect(logSpy).toHaveBeenCalledTimes(2); // debug + info
      expect(warnSpy).toHaveBeenCalledOnce();
      expect(errorSpy).toHaveBeenCalledOnce();
    });
  });

  describe("context fields", () => {
    it("includes module in output", () => {
      logger.info("test", { module: "navigation" });
      const entry = JSON.parse(logSpy.mock.calls[0][0]);
      expect(entry.module).toBe("navigation");
    });

    it("includes tool in output", () => {
      logger.info("test", { tool: "get_metar" });
      const entry = JSON.parse(logSpy.mock.calls[0][0]);
      expect(entry.tool).toBe("get_metar");
    });

    it("includes correlationId in output", () => {
      logger.info("test", { correlationId: "req-123" });
      const entry = JSON.parse(logSpy.mock.calls[0][0]);
      expect(entry.correlationId).toBe("req-123");
    });

    it("includes extra context fields", () => {
      logger.info("test", { module: "weather", airport: "KJFK", count: 5 });
      const entry = JSON.parse(logSpy.mock.calls[0][0]);
      expect(entry.airport).toBe("KJFK");
      expect(entry.count).toBe(5);
    });
  });

  describe("error formatting", () => {
    it("formats Error objects with message and stack", () => {
      const err = new Error("something broke");
      logger.error("failure", undefined, err);
      const entry = JSON.parse(errorSpy.mock.calls[0][0]);
      expect(entry.error).toBe("something broke");
      expect(entry.stack).toBeDefined();
      expect(entry.stack).toContain("something broke");
    });

    it("formats string errors", () => {
      logger.error("failure", undefined, "a string error");
      const entry = JSON.parse(errorSpy.mock.calls[0][0]);
      expect(entry.error).toBe("a string error");
      expect(entry.stack).toBeUndefined();
    });

    it("formats number errors as string", () => {
      logger.warn("oops", undefined, 404);
      const entry = JSON.parse(warnSpy.mock.calls[0][0]);
      expect(entry.error).toBe("404");
    });
  });

  describe("child loggers", () => {
    it("child logger merges base context", () => {
      const child = logger.child({ module: "routing", tool: "analyze_route" });
      child.info("route found");
      const entry = JSON.parse(logSpy.mock.calls[0][0]);
      expect(entry.module).toBe("routing");
      expect(entry.tool).toBe("analyze_route");
      expect(entry.message).toBe("route found");
    });

    it("child logger call context overrides base context", () => {
      const child = logger.child({ module: "routing" });
      child.info("overridden", { module: "weather" });
      const entry = JSON.parse(logSpy.mock.calls[0][0]);
      expect(entry.module).toBe("weather");
    });

    it("child logger supports all levels", () => {
      const child = logger.child({ module: "test" });
      child.debug("d");
      child.info("i");
      child.warn("w");
      child.error("e");
      expect(logSpy).toHaveBeenCalledTimes(2);
      expect(warnSpy).toHaveBeenCalledOnce();
      expect(errorSpy).toHaveBeenCalledOnce();
    });

    it("child logger passes errors through", () => {
      const child = logger.child({ module: "test" });
      child.error("fail", undefined, new Error("child err"));
      const entry = JSON.parse(errorSpy.mock.calls[0][0]);
      expect(entry.error).toBe("child err");
    });
  });

  describe("toolLogger factory", () => {
    it("creates a child logger with tool and module context", () => {
      const log = toolLogger("get_metar", "weather");
      log.info("fetching METAR");
      const entry = JSON.parse(logSpy.mock.calls[0][0]);
      expect(entry.tool).toBe("get_metar");
      expect(entry.module).toBe("weather");
    });

    it("defaults module to 'tools' when not specified", () => {
      const log = toolLogger("now");
      log.info("current time");
      const entry = JSON.parse(logSpy.mock.calls[0][0]);
      expect(entry.tool).toBe("now");
      expect(entry.module).toBe("tools");
    });
  });

  describe("logLevelFrom", () => {
    it("reads AERO_LOG_LEVEL, then LOG_LEVEL, and falls back to info for anything else", () => {
      expect(logLevelFrom({ AERO_LOG_LEVEL: "WARN", LOG_LEVEL: "debug" })).toBe("warn");
      expect(logLevelFrom({ LOG_LEVEL: "debug" })).toBe("debug");
      expect(logLevelFrom({ AERO_LOG_LEVEL: "verbose" })).toBe("info");
      expect(logLevelFrom({})).toBe("info");
    });

    it("ignores an empty AERO_LOG_LEVEL and inherited property names", () => {
      expect(logLevelFrom({ AERO_LOG_LEVEL: "", LOG_LEVEL: "error" })).toBe("error");
      expect(logLevelFrom({ AERO_LOG_LEVEL: "constructor" })).toBe("info");
      expect(logLevelFrom({ AERO_LOG_LEVEL: "toString" })).toBe("info");
    });
  });
});
