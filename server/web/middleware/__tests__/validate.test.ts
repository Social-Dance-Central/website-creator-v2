// @vitest-environment node
/**
 * Tests for server/web/middleware/validate.ts — `validated(schema, handler)`.
 *
 * The pairing of schema and handler is what removes the `req.body as
 * z.infer<…>` casts from every route, and the wrapper is also the async-safety
 * net that keeps a rejected handler promise from escaping Express.
 */
import { describe, it, expect, vi } from "vitest";
import express from "express";
import request from "supertest";
import { z } from "zod";
import { validated } from "../validate.js";

const schema = z.object({ pageId: z.string().uuid(), count: z.coerce.number().int() });

function makeApp(handler: Parameters<typeof validated<typeof schema>>[1]) {
  const app = express();
  app.use(express.json());
  app.post("/t", validated(schema, handler));
  // Minimal terminal error handler so `next(err)` is observable as a 500.
  // Express only treats a 4-arity function as an error handler, hence the
  // unused final parameter.
  const onError: express.ErrorRequestHandler = (_err, _req, res, next) => {
    if (res.headersSent) { next(_err); return; }
    res.status(500).json({ error: "handled" });
  };
  app.use(onError);
  return app;
}

const VALID_UUID = "123e4567-e89b-12d3-a456-426614174000";

describe("validated", () => {
  it("hands the handler the parsed (coerced) body", async () => {
    const handler = vi.fn((req: { body: z.infer<typeof schema> }, res: express.Response) => {
      res.json({ body: req.body });
    });

    const res = await request(makeApp(handler)).post("/t").send({ pageId: VALID_UUID, count: "3" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ body: { pageId: VALID_UUID, count: 3 } });
  });

  it("400s with flattened field errors and never runs the handler", async () => {
    const handler = vi.fn();

    const res = await request(makeApp(handler)).post("/t").send({ pageId: "nope", count: "x" });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Validation failed");
    expect(Object.keys(res.body.details as Record<string, unknown>).sort()).toEqual(["count", "pageId"]);
    expect(handler).not.toHaveBeenCalled();
  });

  it("routes a rejected handler promise to the error handler instead of leaking it", async () => {
    const res = await request(makeApp(() => Promise.reject(new Error("boom"))))
      .post("/t")
      .send({ pageId: VALID_UUID, count: 1 });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "handled" });
  });

  it("routes a synchronous handler throw to the error handler", async () => {
    const res = await request(makeApp(() => { throw new Error("boom"); }))
      .post("/t")
      .send({ pageId: VALID_UUID, count: 1 });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "handled" });
  });
});
