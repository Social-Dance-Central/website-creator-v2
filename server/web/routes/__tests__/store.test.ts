// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { makeSupabaseClient } from "../../../test/supabase-mock.js";

const { envMock } = vi.hoisted(() => ({
  envMock: {
    VITE_SUPABASE_URL: "https://x.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "anon",
    SUPABASE_SERVICE_ROLE_KEY: "svc",
  } as Record<string, string | undefined>,
}));
const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("../../config/env.js", () => ({ env: envMock }));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));
vi.mock("../../middleware/auth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = { id: "user-1" };
    next();
  },
}));
vi.mock("../../middleware/rate-limit.js", () => ({
  storeImportLimiter: (_req: any, _res: any, next: any) => next(),
}));

import express from "express";
import request from "supertest";
import { storeRoutes } from "../store.js";
import { resetSupabaseClients } from "../../services/supabase.js";
import { STORE_ORIGIN } from "../../../shared/store-catalog.js";

function makeApp() {
  const app = express();
  app.use("/api/v1", storeRoutes);
  return app;
}

const PAGE = "123e4567-e89b-12d3-a456-426614174000";
const API = `${STORE_ORIGIN}/wp-json/wc/store/v1`;

function canEdit(allowed: boolean) {
  const client = makeSupabaseClient();
  client.rpc.mockReturnValue({ abortSignal: vi.fn().mockResolvedValue({ data: allowed, error: null }) });
  createClientMock.mockReturnValue(client);
}

const prices = (price: string) => ({ price, currency_code: "EUR", currency_minor_unit: 2, currency_prefix: "€", currency_suffix: "" });
const product = (id: number, variations: number[] = []) => ({
  id, name: `Product ${String(id)}`, permalink: `${STORE_ORIGIN}/shop/p${String(id)}/`, is_in_stock: true, prices: prices("2500"), images: [],
  attributes: variations.length ? [{ name: "Size", has_variations: true, terms: [{ name: "S" }, { name: "M" }] }] : [],
  variations: variations.map((v, i) => ({ id: v, attributes: [{ name: "Size", value: i === 0 ? "S" : "M" }] })),
});

/** A fake shop: responses by URL; anything else 404s. */
function fakeShop(routes: Record<string, { body: unknown; headers?: Record<string, string>; status?: number }>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn((input: string) => {
    calls.push(input);
    const hit = routes[input];
    if (!hit) return Promise.resolve(new Response("{}", { status: 404 }));
    return Promise.resolve(new Response(JSON.stringify(hit.body), { status: hit.status ?? 200, headers: hit.headers }));
  }));
  return calls;
}

beforeEach(() => {
  vi.clearAllMocks();
  resetSupabaseClients();
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("POST /store/catalog", () => {
  it("lists the shop's products for the picker, following the shop's pages", async () => {
    canEdit(true);
    const calls = fakeShop({
      [`${API}/products?per_page=100&page=1`]: { body: [product(1), product(2)], headers: { "x-wp-totalpages": "2" } },
      [`${API}/products?per_page=100&page=2`]: { body: [product(3)], headers: { "x-wp-totalpages": "2" } },
    });
    const res = await request(makeApp()).post("/api/v1/store/catalog").set("Authorization", "Bearer caller-token").send({ pageId: PAGE });
    expect(res.status).toBe(200);
    expect((res.body as { items: { id: number }[] }).items.map((i) => i.id)).toEqual([1, 2, 3]);
    expect((res.body as { currency: { code: string } }).currency.code).toBe("EUR");
    expect(calls.every((url) => url.startsWith(`${API}/`))).toBe(true);
  });

  it("refuses callers who can't edit the page (404, like every page tool: no existence oracle)", async () => {
    canEdit(false);
    const calls = fakeShop({});
    const res = await request(makeApp()).post("/api/v1/store/catalog").set("Authorization", "Bearer caller-token").send({ pageId: PAGE });
    expect(res.status).toBe(404);
    expect(calls).toEqual([]);
  });

  it("answers 502 when the shop is down", async () => {
    canEdit(true);
    fakeShop({ [`${API}/products?per_page=100&page=1`]: { body: {}, status: 500 } });
    const res = await request(makeApp()).post("/api/v1/store/catalog").set("Authorization", "Bearer caller-token").send({ pageId: PAGE });
    expect(res.status).toBe(502);
  });
});

describe("POST /store/products", () => {
  it("loads each product with its variations and reports the ones the shop no longer has", async () => {
    canEdit(true);
    fakeShop({
      [`${API}/products/1`]: { body: product(1, [11, 12]) },
      [`${API}/products/11`]: { body: { prices: prices("2500"), is_in_stock: true, images: [] } },
      [`${API}/products/12`]: { body: { prices: prices("2700"), is_in_stock: false, images: [] } },
      // 2 is gone (404).
    });
    const res = await request(makeApp()).post("/api/v1/store/products").set("Authorization", "Bearer caller-token").send({ pageId: PAGE, ids: [1, 2, 1] });
    expect(res.status).toBe(200);
    const body = res.body as { products: { id: number; variants: { id: number; price: number; inStock: boolean }[] }[]; missing: number[]; updatedAt: string };
    expect(body.products.map((p) => p.id)).toEqual([1]);
    expect(body.products[0]?.variants).toEqual([
      { id: 11, values: ["S"], price: 2500, inStock: true },
      { id: 12, values: ["M"], price: 2700, inStock: false },
    ]);
    expect(body.missing).toEqual([2]);
    expect(Number.isNaN(Date.parse(body.updatedAt))).toBe(false);
  });

  it("validates the ids", async () => {
    canEdit(true);
    fakeShop({});
    for (const ids of [[], ["1"], [1.5], [-1], Array.from({ length: 61 }, (_, i) => i + 1)]) {
      const res = await request(makeApp()).post("/api/v1/store/products").set("Authorization", "Bearer caller-token").send({ pageId: PAGE, ids });
      expect(res.status, JSON.stringify(ids).slice(0, 20)).toBe(400);
    }
  });
});
