import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { logger } from "@/lib/logger";

// ---------------------------------------------------------------------------
// logger — covers all four methods and their format/branch behaviour
// ---------------------------------------------------------------------------

describe("logger.info", () => {
  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls console.info with [INFO] prefix and the message", () => {
    logger.info("hello world");
    expect(console.info).toHaveBeenCalledWith("[INFO] hello world");
  });

  it("appends JSON-serialised context when provided", () => {
    logger.info("hello", { key: "value" });
    expect(console.info).toHaveBeenCalledWith('[INFO] hello {"key":"value"}');
  });

  it("omits the context suffix when context is undefined", () => {
    logger.info("no context");
    const call = (console.info as ReturnType<typeof vi.spyOn>).mock.calls[0][0] as string;
    expect(call).toBe("[INFO] no context");
    expect(call).not.toContain("{");
  });
});

describe("logger.warn", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls console.warn with [WARN] prefix", () => {
    logger.warn("something odd");
    expect(console.warn).toHaveBeenCalledWith("[WARN] something odd");
  });

  it("includes serialised context", () => {
    logger.warn("bad state", { code: 42 });
    expect(console.warn).toHaveBeenCalledWith('[WARN] bad state {"code":42}');
  });
});

describe("logger.error", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls console.error with [ERROR] prefix", () => {
    logger.error("it broke");
    expect(console.error).toHaveBeenCalledWith("[ERROR] it broke");
  });

  it("includes serialised context", () => {
    logger.error("db error", { error: "unique violation" });
    expect(console.error).toHaveBeenCalledWith('[ERROR] db error {"error":"unique violation"}');
  });

  it("serialises Error values with their message instead of an empty object", () => {
    logger.error("Image upload failed", { error: new Error("Upload failed (HTTP 403).") });
    const call = (console.error as ReturnType<typeof vi.spyOn>).mock.calls[0][0] as string;
    // Regression: JSON.stringify(new Error()) is "{}" (message/stack are
    // non-enumerable) — the replacer must surface the real message.
    expect(call).toContain('"message":"Upload failed (HTTP 403)."');
    expect(call).not.toBe("[ERROR] Image upload failed {\"error\":{}}");
  });
});

describe("logger.debug", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls console.debug in DEV mode", () => {
    // Vitest sets import.meta.env.DEV = true by default in test mode
    vi.spyOn(console, "debug").mockImplementation(() => undefined);

    logger.debug("trace point");

    // In a DEV environment the call should have been made
    const debugSpy = console.debug as ReturnType<typeof vi.spyOn>;
    if (import.meta.env.DEV) {
      expect(debugSpy).toHaveBeenCalledWith("[DEBUG] trace point");
    } else {
      expect(debugSpy).not.toHaveBeenCalled();
    }
  });

  it("includes context in debug output when in DEV mode", () => {
    vi.spyOn(console, "debug").mockImplementation(() => undefined);

    logger.debug("trace point", { step: 1 });

    const debugSpy = console.debug as ReturnType<typeof vi.spyOn>;
    if (import.meta.env.DEV) {
      expect(debugSpy).toHaveBeenCalledWith('[DEBUG] trace point {"step":1}');
    }
  });
});
