/**
 * @file store-demo.ts
 * @description `?store=1` for the dev editor harness: a Store section with a snapshot
 * of seven Bachata Beyond shirts from The Role Rotation Store (public shop data,
 * imported with the real importer on 2026-11-08), the Store plugin switched on, and
 * a fake `/api/v1/store/*` so the editor's picker and Refresh work offline.
 * Dev-only fixture; never imported by product code.
 */
import type { Section } from "@/types";
import demo from "./store-demo.json";

export function storeDemoEnabled(): boolean {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("store") != null;
}

export function buildStoreSection(): Section | null {
  if (!storeDemoEnabled()) return null;
  return {
    id: "section-store-demo",
    type: "store",
    label: "Store",
    show: true,
    sort_order: 2,
    layout: "full-width",
    content: {
      text: "Find your team. Choose your colours and sizes. Checkout once.",
      store_products: demo.products,
      store_currency: demo.currency,
      store_updated_at: "2026-11-08T18:46:00.000Z",
    },
  } as unknown as Section;
}

/** Answers the Store import endpoints from the fixture; returns the restore function. */
export function installFakeStoreImport(): () => void {
  const realFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } }));
    if (url.endsWith("/api/v1/store/catalog")) return json({ items: demo.catalog, currency: demo.currency });
    if (url.endsWith("/api/v1/store/products")) {
      const body = typeof init?.body === "string" ? init.body : "{}";
      const ids = (JSON.parse(body) as { ids?: number[] }).ids ?? [];
      const products = demo.products.filter((p) => ids.includes(p.id));
      return json({ products, currency: demo.currency, missing: ids.filter((id) => !products.some((p) => p.id === id)), updatedAt: new Date().toISOString() });
    }
    return realFetch(input, init);
  };
  return () => { window.fetch = realFetch; };
}
