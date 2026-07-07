// @vitest-environment node
/**
 * Tests for server/web/middleware/error-handler.ts
 */
import { describe, it, expect, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";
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

  it("uses statusCode from error when below 500 (client error)", () => {
    const res = makeResMock();
    const req = makeReqMock();
    const err = Object.assign(new Error("Not found"), { statusCode: 404 });
    errorHandler(err, req, res as unknown as Response, next);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      error: "Not found",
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
});
