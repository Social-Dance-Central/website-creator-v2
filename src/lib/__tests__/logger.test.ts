import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { logger } from "@/lib/logger";

// ---------------------------------------------------------------------------
// logger — emits one parseable JSON object per call: { level, time, msg, ... }
// ---------------------------------------------------------------------------

/** Parse the single string argument the console method was called with. */
function parseCall(spy: ReturnType<typeof vi.spyOn>): Record<string, unknown> {
  const arg = spy.mock.calls[0]?.[0] as string;
  return JSON.parse(arg) as Record<string, unknown>;
}

describe("logger.info", () => {
  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("emits a JSON object with level, msg and an ISO timestamp", () => {
    logger.info("hello world");
    const record = parseCall(console.info as ReturnType<typeof vi.spyOn>);
    expect(record).toMatchObject({ level: "info", msg: "hello world" });
    expect(typeof record.time).toBe("string");
    expect(() => new Date(record.time as string).toISOString()).not.toThrow();
  });

  it("merges context fields into the JSON object", () => {
    logger.info("hello", { key: "value" });
    const record = parseCall(console.info as ReturnType<typeof vi.spyOn>);
    expect(record).toMatchObject({ level: "info", msg: "hello", key: "value" });
  });

  it("omits context keys when no context is provided", () => {
    logger.info("no context");
    const record = parseCall(console.info as ReturnType<typeof vi.spyOn>);
    expect(Object.keys(record).sort()).toEqual(["level", "msg", "time"]);
  });
});

describe("logger.warn", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("emits level warn", () => {
    logger.warn("something odd");
    const record = parseCall(console.warn as ReturnType<typeof vi.spyOn>);
    expect(record).toMatchObject({ level: "warn", msg: "something odd" });
  });

  it("includes context fields", () => {
    logger.warn("bad state", { code: 42 });
    const record = parseCall(console.warn as ReturnType<typeof vi.spyOn>);
    expect(record).toMatchObject({ level: "warn", msg: "bad state", code: 42 });
  });
});

describe("logger.error", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("emits level error", () => {
    logger.error("it broke");
    const record = parseCall(console.error as ReturnType<typeof vi.spyOn>);
    expect(record).toMatchObject({ level: "error", msg: "it broke" });
  });

  it("includes context fields", () => {
    logger.error("db error", { error: "unique violation" });
    const record = parseCall(console.error as ReturnType<typeof vi.spyOn>);
    expect(record).toMatchObject({ level: "error", msg: "db error", error: "unique violation" });
  });

  it("serialises Error values with their message and stack instead of {}", () => {
    logger.error("Image upload failed", { error: new Error("Upload failed (HTTP 403).") });
    const record = parseCall(console.error as ReturnType<typeof vi.spyOn>);
    // Regression: JSON.stringify(new Error()) is "{}" (message/stack are
    // non-enumerable) — the replacer must surface the real message.
    const err = record.error as { message: string; name: string };
    expect(err.message).toBe("Upload failed (HTTP 403).");
    expect(err.name).toBe("Error");
  });
});

describe("logger.debug", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("emits level debug in DEV mode", () => {
    // Vitest sets import.meta.env.DEV = true by default in test mode
    vi.spyOn(console, "debug").mockImplementation(() => undefined);

    logger.debug("trace point");

    const debugSpy = console.debug as ReturnType<typeof vi.spyOn>;
    if (import.meta.env.DEV) {
      const record = parseCall(debugSpy);
      expect(record).toMatchObject({ level: "debug", msg: "trace point" });
    } else {
      expect(debugSpy).not.toHaveBeenCalled();
    }
  });

  it("includes context in debug output when in DEV mode", () => {
    vi.spyOn(console, "debug").mockImplementation(() => undefined);

    logger.debug("trace point", { step: 1 });

    const debugSpy = console.debug as ReturnType<typeof vi.spyOn>;
    if (import.meta.env.DEV) {
      const record = parseCall(debugSpy);
      expect(record).toMatchObject({ level: "debug", msg: "trace point", step: 1 });
    }
  });
});
