// @vitest-environment node
/**
 * Tests for server/web/middleware/request-id.ts
 */
import { describe, it, expect, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { requestId } from "../request-id.js";

function makeResMock() {
  return { setHeader: vi.fn() };
}

function makeReqMock(headers: Record<string, string> = {}): Request {
  return {
    headers,
    requestId: undefined,
  } as unknown as Request;
}

describe("requestId middleware", () => {
  it("sets a UUID on req.requestId when no x-request-id header is present", () => {
    const req = makeReqMock();
    const res = makeResMock();
    const next: NextFunction = vi.fn() as unknown as NextFunction;
    requestId(req, res as unknown as Response, next);
    expect(req.requestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(next).toHaveBeenCalled();
  });

  it("uses the incoming x-request-id header if provided", () => {
    const req = makeReqMock({ "x-request-id": "my-trace-id" });
    const res = makeResMock();
    const next: NextFunction = vi.fn() as unknown as NextFunction;
    requestId(req, res as unknown as Response, next);
    expect(req.requestId).toBe("my-trace-id");
  });

  it("sets the x-request-id response header to the same id", () => {
    const req = makeReqMock({ "x-request-id": "passed-id" });
    const res = makeResMock();
    const next: NextFunction = vi.fn() as unknown as NextFunction;
    requestId(req, res as unknown as Response, next);
    expect(res.setHeader).toHaveBeenCalledWith("x-request-id", "passed-id");
  });

  it("sets the response header with the generated UUID when none provided", () => {
    const req = makeReqMock();
    const res = makeResMock();
    const next: NextFunction = vi.fn() as unknown as NextFunction;
    requestId(req, res as unknown as Response, next);
    const headerValue = res.setHeader.mock.calls[0]?.[1] as string;
    expect(headerValue).toBe(req.requestId);
  });

  it("calls next()", () => {
    const req = makeReqMock();
    const res = makeResMock();
    const next: NextFunction = vi.fn() as unknown as NextFunction;
    requestId(req, res as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(1);
  });
});
