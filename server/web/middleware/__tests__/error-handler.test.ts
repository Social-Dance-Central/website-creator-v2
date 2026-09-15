// @vitest-environment node
/**
 * Tests for server/web/middleware/error-handler.ts
 */
import { describe, it, expect, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";

// Spy on the shared logger so we can assert the structured error line. The
// handler resolves the logger via getLogger() at call time, so a mocked module
// return value is what it uses.
const errorLog = vi.fn();
vi.mock("../../../shared/logger.js", () => ({
  getLogger: () => ({ error: errorLog }),
}));

import { errorHandler } from "../error-handler.js";

function makeResMock() {
  const res = {
    status: vi.fn(),
    json: vi.fn(),
  };
  // chain: res.status(...).json(...)
  res.status.mockReturnValue(res);
  return res;
}

function makeReqMock(overrides: Partial<Request> = {}): Request {
  return {
    method: "GET",
    path: "/test",
    requestId: "req-id-123",
    ...overrides,
  } as unknown as Request;
}

const next: NextFunction = vi.fn() as unknown as NextFunction;

describe("errorHandler middleware", () => {
  it("returns 500 with generic message for Error instances", () => {
    const res = makeResMock();
    const req = makeReqMock();
    errorHandler(new Error("secret detail"), req, res as unknown as Response, next);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: "Internal server error",
      requestId: "req-id-123",
    });
  });

  it("uses statusCode from error when below 500 (client error) and expose is true", () => {
    const res = makeResMock();
    const req = makeReqMock();
    const err = Object.assign(new Error("Not found"), { statusCode: 404, expose: true });
    errorHandler(err, req, res as unknown as Response, next);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      error: "Not found",
      requestId: "req-id-123",
    });
  });

  it("keeps the generic message for a 4xx error that is not marked expose:true", () => {
    const res = makeResMock();
    const req = makeReqMock();
    const err = Object.assign(new Error("internal detail leaked from a wrapped upstream error"), { statusCode: 404 });
    errorHandler(err, req, res as unknown as Response, next);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      error: "Internal server error",
      requestId: "req-id-123",
    });
  });

  it("handles non-Error (plain object) with statusCode", () => {
    const res = makeResMock();
    const req = makeReqMock();
    errorHandler({ statusCode: 422, message: "bad input" }, req, res as unknown as Response, next);
    expect(res.status).toHaveBeenCalledWith(422);
    // non-Error → message falls back to "Internal server error"
    expect(res.json).toHaveBeenCalledWith({
      error: "Internal server error",
      requestId: "req-id-123",
    });
  });

  it("truncates an overlong 4xx message before sending it to the client", () => {
    const res = makeResMock();
    const req = makeReqMock();
    const longMessage = "x".repeat(400);
    const err = Object.assign(new Error(longMessage), { statusCode: 400, expose: true });
    errorHandler(err, req, res as unknown as Response, next);
    expect(res.status).toHaveBeenCalledWith(400);
    const jsonArg = res.json.mock.calls[0]?.[0] as { error: string };
    expect(jsonArg.error).toBe(`${"x".repeat(300)}…`);
  });

  it("only forwards the first line of a multi-line 4xx message", () => {
    const res = makeResMock();
    const req = makeReqMock();
    const err = Object.assign(new Error("Invalid input\nat internal/module.js:42:1"), { statusCode: 400, expose: true });
    errorHandler(err, req, res as unknown as Response, next);
    expect(res.json).toHaveBeenCalledWith({
      error: "Invalid input",
      requestId: "req-id-123",
    });
  });

  it("handles non-Error with no statusCode → defaults to 500", () => {
    const res = makeResMock();
    const req = makeReqMock();
    errorHandler("something broke", req, res as unknown as Response, next);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: "Internal server error",
      requestId: "req-id-123",
    });
  });

  it("includes requestId from req in the response body", () => {
    const res = makeResMock();
    const req = makeReqMock({ requestId: "custom-id" } as Partial<Request>);
    errorHandler(new Error("oops"), req, res as unknown as Response, next);
    const jsonArg = res.json.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(jsonArg).toMatchObject({
      requestId: "custom-id",
    });
  });

  it("logs a structured error line with the error, status, method and path", () => {
    errorLog.mockClear();
    const res = makeResMock();
    const req = makeReqMock({ method: "POST", path: "/api/v1/forms" } as Partial<Request>);
    const err = new Error("boom");
    errorHandler(err, req, res as unknown as Response, next);
    expect(errorLog).toHaveBeenCalledTimes(1);
    const [fields, msg] = errorLog.mock.calls[0] as [Record<string, unknown>, string];
    // The raw Error is passed as `err` so pino's serializer preserves the stack.
    expect(fields).toMatchObject({ err, statusCode: 500, method: "POST", path: "/api/v1/forms" });
    expect(msg).toBe("request failed");
  });
});
