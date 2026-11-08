/**
 * @file store-import.ts
 * @description The Store editor's calls to the web server's store import
 * (server/web/routes/store.ts): the shop's product list for the picker, and full
 * products (variant prices, stock, photos) to save in the section. The shop's API
 * has no CORS, so the editor never calls it directly.
 */
import { getSupabaseClient } from "@/lib/supabase/client";
import type { StoreCatalogItem, StoreCurrency, StoreProduct } from "@shared/store-catalog";

async function post<T>(path: string, body: unknown): Promise<T> {
  const { data } = await getSupabaseClient().auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch(`/api/v1/store/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(error.error || `Store import failed (${String(res.status)})`);
  }
  return res.json() as Promise<T>;
}

export function fetchStoreCatalog(pageId: string): Promise<{ items: StoreCatalogItem[]; currency: StoreCurrency | null }> {
  return post("catalog", { pageId });
}

export function fetchStoreProducts(
  pageId: string,
  ids: readonly number[],
): Promise<{ products: StoreProduct[]; currency: StoreCurrency | null; missing: number[]; updatedAt: string }> {
  return post("products", { pageId, ids });
}
