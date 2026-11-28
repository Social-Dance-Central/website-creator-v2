// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { createStatsApp } from "../app.js";
import { loadStatsEnv } from "../config/env.js";

const PAGE = "123e4567-e89b-12d3-a456-426614174000";
const SECRET = "s".repeat(32);

function makeApp(opts: { secret?: string; rateLimitMax?: number } = {}) {
  const count = vi.fn();
  const countClick = vi.fn();
  const app = createStatsApp({
    count,
    countClick,
    ipPolicy: { cloudflareOriginSecret: opts.secret, onRailway: false },
    rateLimitMax: opts.rateLimitMax ?? 100,
  });
  return { app, count, countClick };
}

const hit = (body: object) => JSON.stringify({ p: PAGE, u: "/", n: 1, ...body });

describe("stats service", () => {
  it("answers the health check", async () => {
    const res = await request(makeApp({ secret: SECRET }).app).get("/health");
    expect(res.status).toBe(200);
  });

  it("counts a tap on an outbound link as a click, not a page view", async () => {
    const { app, count, countClick } = makeApp({ secret: SECRET });
    const res = await request(app)
      .post("/hit")
      .set("Content-Type", "text/plain;charset=UTF-8")
      .set("X-SDC-Origin-Verify", SECRET)
      .set("CF-Connecting-IP", "203.0.113.5")
      .set("User-Agent", "Mozilla/5.0 (iPhone)")
      .send(JSON.stringify({ p: PAGE, k: "https://www.instagram.com/bachatabeyond/" }));
    expect(res.status).toBe(204);
    expect(countClick).toHaveBeenCalledWith({
      pageId: PAGE, target: "https://www.instagram.com/bachatabeyond/", userAgent: "Mozilla/5.0 (iPhone)", ip: "203.0.113.5",
    });
    expect(count).not.toHaveBeenCalled();
  });

  it("counts a sendBeacon text/plain hit with the Cloudflare visitor and country", async () => {
    const { app, count } = makeApp({ secret: SECRET });
    const res = await request(app)
      .post("/hit")
      .set("Content-Type", "text/plain;charset=UTF-8")
      .set("X-SDC-Origin-Verify", SECRET)
      .set("CF-Connecting-IP", "203.0.113.5")
      .set("CF-IPCountry", "ES")
      .set("User-Agent", "Mozilla/5.0 (iPhone)")
      .send(hit({ u: "/workshops", r: "https://instagram.com", s: "story", l: "es-ES", t: 1 }));
    expect(res.status).toBe(204);
    expect(count).toHaveBeenCalledWith({
      pageId: PAGE,
      path: "/workshops",
      referrer: "https://instagram.com",
      source: "story",
      landing: true,
      language: "es-ES",
      touch: true,
      userAgent: "Mozilla/5.0 (iPhone)",
      ip: "203.0.113.5",
      country: "ES",
    });
  });

  it("refuses requests that did not come through Cloudflare", async () => {
    const { app, count } = makeApp({ secret: SECRET });
    const res = await request(app).post("/hit").set("Content-Type", "text/plain").send(hit({}));
    expect(res.status).toBe(403);
    expect(count).not.toHaveBeenCalled();
  });

  it("rejects malformed and oversized bodies without counting", async () => {
    const { app, count } = makeApp();
    for (const body of ["not json", JSON.stringify({ p: "nope", u: "/", n: 1 }), hit({ n: 2 })]) {
      const res = await request(app).post("/hit").set("Content-Type", "text/plain").send(body);
      expect(res.status).toBe(400);
    }
    const big = await request(app).post("/hit").set("Content-Type", "text/plain").send("x".repeat(3000));
    expect(big.status).toBe(413);
    expect(count).not.toHaveBeenCalled();
  });

  it("limits page views per visitor", async () => {
    const { app, count } = makeApp({ rateLimitMax: 2 });
    const statuses = [];
    for (let i = 0; i < 3; i++) {
      statuses.push((await request(app).post("/hit").set("Content-Type", "text/plain").send(hit({}))).status);
    }
    expect(statuses).toEqual([204, 204, 429]);
    expect(count).toHaveBeenCalledTimes(2);
  });
});

describe("loadStatsEnv", () => {
  it("needs the service role and a project URL, and prefers STATS_PORT", () => {
    expect(() => loadStatsEnv({ VITE_SUPABASE_URL: "https://x.supabase.co" })).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
    expect(() => loadStatsEnv({ SUPABASE_SERVICE_ROLE_KEY: "k" })).toThrow(/SUPABASE_URL/);
    const env = loadStatsEnv({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k", PORT: "9000", STATS_PORT: "8091" });
    expect([env.port, env.supabaseUrl, env.STATS_FLUSH_MS]).toEqual([8091, "https://x.supabase.co", 10_000]);
  });

  it("refuses to run in production without the Cloudflare origin secret", () => {
    const base = { NODE_ENV: "production", SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k" };
    expect(() => loadStatsEnv(base)).toThrow(/CLOUDFLARE_ORIGIN_SECRET/);
    expect(loadStatsEnv({ ...base, CLOUDFLARE_ORIGIN_SECRET: SECRET }).CLOUDFLARE_ORIGIN_SECRET).toBe(SECRET);
  });
});
