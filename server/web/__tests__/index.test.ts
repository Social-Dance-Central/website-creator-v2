// @vitest-environment node
import { createServer } from "node:http";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const { envMock } = vi.hoisted(() => ({
  envMock: {
    NODE_ENV: "production",
    PORT: 0,
    APP_ORIGIN: "https://editor.example.com",
    CLOUDFLARE_ORIGIN_SECRET: "test-cloudflare-origin-secret-123456789",
  },
}));

vi.mock("../config/env.js", () => ({ env: envMock }));
vi.mock("../instrument.js", () => ({}));
vi.mock("@sentry/node", () => ({ setupExpressErrorHandler: vi.fn() }));

describe("editor server middleware ordering", () => {
  let app: express.Express;
  const signals = ["SIGTERM", "SIGINT"] as const;
  const originalListeners = signals.map((signal) => process.listeners(signal));

  beforeAll(async () => {
    // Exercise the actual bootstrap and routers without opening its production
    // listener. Supertest creates its own ephemeral server for each request.
    const listen = vi.spyOn(express.application, "listen").mockImplementation(() => createServer());
    try {
      await import("../index.js");
      expect(listen).toHaveBeenCalledOnce();
      app = listen.mock.contexts[0] as express.Express;
    } finally {
      listen.mockRestore();
    }
  });

  afterAll(() => {
    signals.forEach((signal, i) => {
      for (const listener of process.listeners(signal)) {
        if (!originalListeners[i]?.includes(listener)) process.removeListener(signal, listener);
      }
    });
  });

  it("charges one global quota slot per request across router fallthroughs", async () => {
    const res = await request(app)
      .post("/api/v1/check-repo")
      .set("x-sdc-origin-verify", envMock.CLOUDFLARE_ORIGIN_SECRET)
      .set("cf-connecting-ip", "198.51.100.10")
      .send({ repoName: "test" });

    expect(res.status).toBe(401);
    expect(res.headers["ratelimit-remaining"]).toBe("499");
  });

  it("keeps health available after the visitor exhausts the API quota", async () => {
    for (let i = 0; i < 500; i++) {
      const res = await request(app)
        .post("/api/v1/check-repo")
        .set("x-sdc-origin-verify", envMock.CLOUDFLARE_ORIGIN_SECRET)
        .set("cf-connecting-ip", "198.51.100.20");
      expect(res.status).toBe(401);
    }

    const limited = await request(app)
      .post("/api/v1/check-repo")
      .set("x-sdc-origin-verify", envMock.CLOUDFLARE_ORIGIN_SECRET)
      .set("cf-connecting-ip", "198.51.100.20");
    expect(limited.status).toBe(429);

    const health = await request(app)
      .get("/api/v1/health")
      .set("x-sdc-origin-verify", envMock.CLOUDFLARE_ORIGIN_SECRET)
      .set("cf-connecting-ip", "198.51.100.20");
    expect(health.status).toBe(200);
    expect(health.headers).not.toHaveProperty("ratelimit-limit");

    const railwayHealth = await request(app).get("/api/v1/health");
    expect(railwayHealth.status).toBe(200);
  });

  it("rejects direct-origin requests before parsing their bodies", async () => {
    const res = await request(app)
      .post("/api/v1/check-repo")
      .set("Content-Type", "application/json")
      .send("{malformed json");
    expect(res.status).toBe(403);
  });

  it("enforces origin verification before CORS handles preflights", async () => {
    const direct = await request(app)
      .options("/api/v1/check-repo")
      .set("Origin", envMock.APP_ORIGIN)
      .set("Access-Control-Request-Method", "POST");
    expect(direct.status).toBe(403);

    const proxied = await request(app)
      .options("/api/v1/check-repo")
      .set("Origin", envMock.APP_ORIGIN)
      .set("Access-Control-Request-Method", "POST")
      .set("x-sdc-origin-verify", envMock.CLOUDFLARE_ORIGIN_SECRET)
      .set("cf-connecting-ip", "198.51.100.30");
    expect(proxied.status).toBe(204);
    expect(proxied.headers["access-control-allow-origin"]).toBe(envMock.APP_ORIGIN);
  });
});
