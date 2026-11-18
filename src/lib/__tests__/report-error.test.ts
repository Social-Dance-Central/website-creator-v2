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

  it("logs but does NOT forward a benign cross-origin frame SecurityError to Sentry", () => {
    const error = new Error(
      "Failed to read a named property 'removeEventListener' from 'Window': Blocked a frame with origin \"https://x\" from accessing a cross-origin frame.",
    );
    error.name = "SecurityError";
    reportError(error, { boundary: "preview" });

    expect(loggerError).toHaveBeenCalledTimes(1); // still logged locally
    expect(captureException).not.toHaveBeenCalled(); // but not paged
  });

  it("still forwards an unrelated SecurityError (not a cross-origin frame access)", () => {
    const error = new Error("The operation is insecure.");
    error.name = "SecurityError";
    reportError(error, { boundary: "preview" });
    expect(captureException).toHaveBeenCalledTimes(1);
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
