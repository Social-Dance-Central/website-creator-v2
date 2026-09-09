// @vitest-environment node
/**
 * End-to-end proof of the branch's core outcome: a client's `x-request-id` maps
 * to every server log line for that request. Exercises the REAL logger +
 * middleware chain (requestId → requestContext → requestLogger → route →
 * errorHandler) through supertest, capturing actual pino output, and asserts the
 * same requestId appears on the response header, the access log, and the error
 * log (with a stack) — including across Express's async error path.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Writable } from "node:stream";
import express from "express";
import request from "supertest";
import { setRootLogger } from "../../../shared/logger.js";
import { requestId } from "../request-id.js";
import { requestContext } from "../request-context.js";
import { requestLogger } from "../request-logger.js";
import { errorHandler } from "../error-handler.js";

const lines: Record<string, unknown>[] = [];
const capture = new Writable({
  write(chunk: Buffer, _enc, cb) {
    for (const raw of chunk.toString().split("\n")) {
      const trimmed = raw.trim();
      if (trimmed) lines.push(JSON.parse(trimmed) as Record<string, unknown>);
    }
    cb();
  },
});

function makeApp() {
  const app = express();
  app.use(requestId);
  app.use(requestContext);
  app.use(requestLogger);
  app.use(express.json());
  const api = express.Router();
  api.get("/readiness", (_req, res) => { res.json({ ok: true }); });
  app.use("/api/v1", api);
  app.get("/ok", (_req, res) => { res.json({ ok: true }); });
  // Async throw → Express 5 forwards the rejection to the error handler; the
  // AsyncLocalStorage request context must survive that hop for correlation.
  app.get("/boom", async () => {
    await Promise.resolve();
    throw new Error("kaboom");
  });
  app.use(errorHandler);
  return app;
}

describe("request-id log correlation (e2e)", () => {
  beforeAll(() => {
    setRootLogger("web-test", capture);
  });
  afterAll(() => {
    setRootLogger("web-test"); // detach the capture stream
  });

  it("keeps mounted route prefixes and excludes query strings in access logs", async () => {
    lines.length = 0;
    const res = await request(makeApp()).get("/api/v1/readiness?token=private-query");

    expect(res.status).toBe(200);
    expect(lines.find((line) => line.msg === "request completed")).toMatchObject({
      path: "/api/v1/readiness", statusCode: 200,
    });
    expect(JSON.stringify(lines)).not.toContain("private-query");
  });

  it("redacts the raw body attached to malformed JSON errors", async () => {
    lines.length = 0;
    // Truncation produces a parser error without echoing the private value in
    // its message, letting this check isolate the attached raw body regression.
    const body = JSON.stringify({
      formData: { notes: "private-form-value", padding: "x".repeat(100) },
    }).slice(0, -1);
    const res = await request(makeApp()).post("/api/v1/submit-form")
      .set("Content-Type", "application/json").send(body);

    expect(res.status).toBe(400);
    const errorLine = lines.find((line) => line.msg === "request failed");
    expect(errorLine).toMatchObject({
      requestId: res.headers["x-request-id"], statusCode: 400,
      err: { body: "[Redacted]" },
    });
    expect((errorLine?.err as { stack: string }).stack).toContain("SyntaxError");
    expect(JSON.stringify(lines)).not.toContain("private-form-value");
  });

  it("echoes the client x-request-id and stamps it on the error + access logs with a stack", async () => {
    lines.length = 0;
    const res = await request(makeApp())
      .get("/boom")
      .set("x-request-id", "corr-abc-123");

    expect(res.status).toBe(500);
    expect(res.headers["x-request-id"]).toBe("corr-abc-123");
    expect(res.body).toMatchObject({ error: "Internal server error", requestId: "corr-abc-123" });

    // Wait a tick for pino's stream write to flush.
    await new Promise((r) => setTimeout(r, 20));

    const errorLine = lines.find((l) => l.msg === "request failed");
    expect(errorLine).toBeDefined();
    expect(errorLine).toMatchObject({ requestId: "corr-abc-123", statusCode: 500, method: "GET", path: "/boom" });
    // The stack survived (pino err serializer), not an empty object.
    expect((errorLine?.err as { stack?: string }).stack).toContain("kaboom");

    const accessLine = lines.find((l) => l.msg === "request completed");
    expect(accessLine).toBeDefined();
    expect(accessLine).toMatchObject({ requestId: "corr-abc-123", statusCode: 500, path: "/boom" });
  });

  it("generates a fresh requestId when the client sends none, shared across that request's logs", async () => {
    lines.length = 0;
    const res = await request(makeApp()).get("/boom");

    const generated = res.headers["x-request-id"] as string | undefined;
    expect(typeof generated).toBe("string");
    expect(generated ?? "").not.toBe("");

    await new Promise((r) => setTimeout(r, 20));

    const errorLine = lines.find((l) => l.msg === "request failed");
    expect(errorLine?.requestId).toBe(generated);
  });
});
