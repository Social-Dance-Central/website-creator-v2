import { beforeEach, describe, expect, it, vi } from "vitest";

const { captureException, loggerError } = vi.hoisted(() => ({
  captureException: vi.fn(),
  loggerError: vi.fn(),
}));
vi.mock("@sentry/react", () => ({ captureException }));
vi.mock("@/lib/logger", () => ({ logger: { error: loggerError } }));

import { reportError } from "../report-error";

describe("reportError", () => {
  beforeEach(() => {
    captureException.mockReset();
    loggerError.mockReset();
  });

  it("forwards the error to Sentry with the context as extra and the boundary as a tag", () => {
    const error = new Error("render crash");
    reportError(error, { boundary: "panel", componentStack: "\n  at Foo" });

    expect(captureException).toHaveBeenCalledWith(error, {
      extra: { boundary: "panel", componentStack: "\n  at Foo" },
      tags: { boundary: "panel" },
    });
    expect(loggerError).toHaveBeenCalledTimes(1);
  });

  it("omits the tag when no string boundary is given", () => {
    const error = new Error("x");
    reportError(error);
    expect(captureException).toHaveBeenCalledWith(error, { extra: undefined });
  });

  it("never throws, even when the logger and Sentry both do, and still captures", () => {
    loggerError.mockImplementation(() => {
      throw new Error("logger down");
    });
    captureException.mockImplementation(() => {
      throw new Error("sentry down");
    });
    expect(() => { reportError(new Error("x"), { boundary: "editor" }); }).not.toThrow();
    expect(captureException).toHaveBeenCalledTimes(1);
  });
});
