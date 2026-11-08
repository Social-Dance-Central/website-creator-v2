/**
 * @file store-catalog.ts
 * @description Reads The Role Rotation Store's public WooCommerce Store API for the
 * Store section's editor import (server/web/routes/store.ts). Only ever fetches
 * `STORE_ORIGIN` (server/shared/store-catalog.ts) — the URL is never built from
 * request input beyond integer product ids — with a timeout and a response size
 * cap per request, and a bounded number of requests in flight.
 */
import {
  STORE_MAX_VARIATIONS,
  STORE_ORIGIN,
  toStoreCatalogItem,
  toStoreCurrency,
  toStoreProduct,
  type StoreCatalogItem,
  type StoreCurrency,
  type StoreProduct,
} from "../../shared/store-catalog.js";

const API = `${STORE_ORIGIN}/wp-json/wc/store/v1`;
const TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
/** Listing pages of 100 read for the picker (the shop has ~80 products). */
const MAX_LIST_PAGES = 5;
const CONCURRENCY = 6;

export class StoreFetchError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "StoreFetchError";
  }
}

async function getJson(path: string): Promise<{ body: unknown; totalPages: number }> {
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      headers: { Accept: "application/json", "User-Agent": "SocialDanceCentral-Store" },
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new StoreFetchError(error instanceof Error ? error.message : "Store request failed");
  }
  if (!response.ok) throw new StoreFetchError(`Store responded ${String(response.status)}`, response.status);
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > MAX_RESPONSE_BYTES) throw new StoreFetchError("Store response too large");
  const text = await response.text();
  if (text.length > MAX_RESPONSE_BYTES) throw new StoreFetchError("Store response too large");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new StoreFetchError("Store sent invalid JSON");
  }
  const totalPages = Number.parseInt(response.headers.get("x-wp-totalpages") ?? "1", 10);
  return { body, totalPages: Number.isSafeInteger(totalPages) && totalPages > 0 ? totalPages : 1 };
}

/** Runs `task` over `items` with at most CONCURRENCY in flight, keeping order. */
async function mapLimited<T, R>(items: readonly T[], task: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const index = next++;
      out[index] = await task(items[index] as T);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  return out;
}

/** Every product of the shop as picker rows, plus the shop currency. */
export async function listStoreCatalog(): Promise<{ items: StoreCatalogItem[]; currency: StoreCurrency | null }> {
  const items: StoreCatalogItem[] = [];
  let currency: StoreCurrency | null = null;
  for (let page = 1; page <= MAX_LIST_PAGES; page++) {
    const { body, totalPages } = await getJson(`/products?per_page=100&page=${String(page)}`);
    const rows = Array.isArray(body) ? body : [];
    if (!currency && rows.length > 0) currency = toStoreCurrency(rows[0]);
    for (const row of rows) {
      const item = toStoreCatalogItem(row);
      if (item) items.push(item);
    }
    if (page >= totalPages || rows.length === 0) break;
  }
  return { items, currency };
}

/**
 * The given products with every variation's price, stock and photo. Products the
 * shop no longer has (404) or cannot sell are left out; order follows `ids`.
 */
export async function loadStoreProducts(ids: readonly number[]): Promise<{ products: StoreProduct[]; currency: StoreCurrency | null; missing: number[] }> {
  const raws = await mapLimited(ids, async (id) => {
    try {
      return (await getJson(`/products/${String(id)}`)).body;
    } catch (error) {
      if (error instanceof StoreFetchError && error.status === 404) return null;
      throw error;
    }
  });
  const variationIds = raws.flatMap((raw) => {
    const variations = raw && typeof raw === "object" && Array.isArray((raw as { variations?: unknown }).variations)
      ? (raw as { variations: unknown[] }).variations.slice(0, STORE_MAX_VARIATIONS)
      : [];
    return variations
      .map((v) => (v && typeof v === "object" ? (v as { id?: unknown }).id : undefined))
      .filter((id): id is number => typeof id === "number" && Number.isSafeInteger(id));
  });
  const details = new Map<number, unknown>();
  await mapLimited(variationIds, async (id) => {
    try {
      details.set(id, (await getJson(`/products/${String(id)}`)).body);
    } catch (error) {
      if (!(error instanceof StoreFetchError && error.status === 404)) throw error;
    }
  });
  const products: StoreProduct[] = [];
  const missing: number[] = [];
  raws.forEach((raw, index) => {
    const product = raw === null ? null : toStoreProduct(raw, details);
    if (product) products.push(product);
    else missing.push(ids[index] as number);
  });
  const first = raws.find((raw) => raw !== null);
  return { products, currency: first ? toStoreCurrency(first) : null, missing };
}
