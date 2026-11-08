/**
 * @file store.ts
 * @description The Store section's pure logic (no React): reading the stored
 * product snapshot safely, choosing a variant from option values, price
 * formatting in the shop's currency, and the visitor's basket (kept in
 * localStorage per site, sent to the shop's checkout link). Shapes and the shop
 * itself live in server/shared/store-catalog.ts. Export-safe.
 */
import {
  isStoreUrl,
  storeCheckoutUrl,
  uniqueImages,
  type StoreCurrency,
  type StoreImage,
  type StoreProduct,
  type StoreVariant,
} from "@shared/store-catalog";

export type { StoreCurrency, StoreImage, StoreProduct, StoreVariant };

const DEFAULT_CURRENCY: StoreCurrency = {
  code: "EUR", prefix: "€", suffix: "", minorUnit: 2, decimalSeparator: ".", thousandSeparator: "",
};

/** Most of one variant a basket holds. */
export const STORE_MAX_QUANTITY = 99;

// Hand-written readers, not the zod schemas in src/schemas/section-content.ts:
// exported sites don't ship src/schemas (or zod), and these run on every site.
function isRec(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const strOr = (v: unknown): string => (typeof v === "string" ? v : "");
const strings = (v: unknown): string[] | null => (Array.isArray(v) && v.every((x) => typeof x === "string") ? v : null);

function readImage(raw: unknown): StoreImage | undefined {
  if (!isRec(raw) || typeof raw.src !== "string" || !isStoreUrl(raw.src)) return undefined;
  const thumb = strOr(raw.thumb);
  return { src: raw.src, thumb: isStoreUrl(thumb) ? thumb : raw.src, alt: strOr(raw.alt) };
}

function readVariant(raw: unknown, optionCount: number): StoreVariant | null {
  if (!isRec(raw) || !isInt(raw.id) || !isInt(raw.price) || raw.price < 0) return null;
  const values = strings(raw.values);
  if (!values || values.length !== optionCount) return null;
  const image = readImage(raw.image);
  return { id: raw.id, values, price: raw.price, inStock: raw.inStock !== false, ...(image ? { image } : {}) };
}

function readProduct(raw: unknown): StoreProduct | null {
  if (!isRec(raw) || !isInt(raw.id) || typeof raw.name !== "string" || typeof raw.url !== "string" || !isStoreUrl(raw.url)) return null;
  const options = (Array.isArray(raw.options) ? raw.options : []).flatMap((o) => {
    const values = isRec(o) ? strings(o.values) : null;
    return isRec(o) && typeof o.name === "string" && values ? [{ name: o.name, values }] : [];
  });
  const variants = (Array.isArray(raw.variants) ? raw.variants : [])
    .map((v) => readVariant(v, options.length))
    .filter((v): v is StoreVariant => v !== null);
  if (variants.length === 0) return null;
  return {
    id: raw.id,
    name: raw.name,
    label: strOr(raw.label),
    group: strOr(raw.group).trim(),
    url: raw.url,
    images: uniqueImages((Array.isArray(raw.images) ? raw.images : []).map(readImage).filter((i): i is StoreImage => i !== undefined)),
    options,
    variants,
  };
}

/**
 * The stored products a site may render: well-formed, with a shop URL, at least
 * one variant, and only shop-hosted images (anything else is dropped).
 */
export function toStoreProducts(raw: readonly unknown[] | undefined): StoreProduct[] {
  return (raw ?? []).map(readProduct).filter((p): p is StoreProduct => p !== null);
}

export function toStoreCurrency(raw: unknown): StoreCurrency {
  if (!isRec(raw) || typeof raw.code !== "string" || !isInt(raw.minorUnit) || raw.minorUnit < 0 || raw.minorUnit > 4) return DEFAULT_CURRENCY;
  return {
    code: raw.code,
    prefix: strOr(raw.prefix),
    suffix: strOr(raw.suffix),
    minorUnit: raw.minorUnit,
    decimalSeparator: strOr(raw.decimalSeparator) || ".",
    thousandSeparator: strOr(raw.thousandSeparator),
  };
}

/** `2500` → `€25.00` in the shop's currency format (whole amounts keep their decimals, like the shop). */
export function formatStorePrice(minor: number, currency: StoreCurrency): string {
  const factor = 10 ** currency.minorUnit;
  const whole = Math.floor(Math.abs(minor) / factor);
  const fraction = Math.abs(minor) % factor;
  const digits = String(whole);
  const groups: string[] = [];
  for (let end = digits.length; end > 0; end -= 3) groups.unshift(digits.slice(Math.max(0, end - 3), end));
  const grouped = groups.join(currency.thousandSeparator);
  const number = currency.minorUnit > 0
    ? `${grouped}${currency.decimalSeparator}${String(fraction).padStart(currency.minorUnit, "0")}`
    : grouped;
  return `${minor < 0 ? "-" : ""}${currency.prefix}${number}${currency.suffix}`;
}

export function productLabel(product: StoreProduct): string {
  return product.label.trim() || product.name;
}

/** Lowest in-stock price (lowest of all when everything is sold out). */
export function productFromPrice(product: StoreProduct): number {
  const inStock = product.variants.filter((v) => v.inStock);
  return Math.min(...(inStock.length ? inStock : product.variants).map((v) => v.price));
}

export function productSoldOut(product: StoreProduct): boolean {
  return product.variants.every((v) => !v.inStock);
}

/** The filter chips: each non-empty group once, in product order. */
export function storeGroups(products: readonly StoreProduct[]): string[] {
  return [...new Set(products.map((p) => p.group).filter(Boolean))];
}

function matches(variant: StoreVariant, selected: readonly string[], upTo: number): boolean {
  for (let i = 0; i < upTo; i++) {
    const want = selected[i] ?? "";
    const have = variant.values[i] ?? "";
    if (want && have && want !== have) return false;
  }
  return true;
}

/** The variant for a full selection (one value per option), or undefined. */
export function findVariant(product: StoreProduct, selected: readonly string[]): StoreVariant | undefined {
  if (product.options.some((_, i) => !selected[i])) return undefined;
  return product.variants.find((v) => matches(v, selected, product.options.length));
}

/**
 * Values of option `index` that exist with the earlier choices, each with whether
 * any matching variant is in stock (the select disables sold-out values).
 */
export function optionChoices(
  product: StoreProduct,
  index: number,
  selected: readonly string[],
): { value: string; inStock: boolean }[] {
  const option = product.options[index];
  if (!option) return [];
  return option.values.flatMap((value) => {
    const candidates = product.variants.filter((v) => matches(v, selected, index) && (v.values[index] === value || !v.values[index]));
    return candidates.length ? [{ value, inStock: candidates.some((v) => v.inStock) }] : [];
  });
}

/** The photo for a selection: the chosen variant's, else the first matching variant's, else the product's first. */
export function selectionImage(product: StoreProduct, selected: readonly string[]): StoreImage | undefined {
  const exact = findVariant(product, selected);
  if (exact?.image) return exact.image;
  const filled = selected.filter(Boolean).length;
  if (filled > 0) {
    const first = product.variants.find((v) => v.image && matches(v, selected, product.options.length));
    if (first?.image) return first.image;
  }
  return product.images[0] ?? product.variants.find((v) => v.image)?.image;
}

// ── Basket ───────────────────────────────────────────────────────────────────

export interface BasketLine {
  variantId: number;
  quantity: number;
}

/** A basket line with what the basket shows for it. */
export interface BasketItem extends BasketLine {
  product: StoreProduct;
  variant: StoreVariant;
}

/** localStorage key of a site's basket (one per page/site, shared by its Store sections). */
export function basketStorageKey(pageId: string): string {
  return `sdc-store-basket:${pageId}`;
}

function clampQuantity(n: number): number {
  return Math.min(STORE_MAX_QUANTITY, Math.max(1, Math.floor(n)));
}

/** A stored basket, keeping only well-formed lines (duplicates merged). */
export function parseBasket(raw: string | null): BasketLine[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: BasketLine[] = [];
  for (const entry of data) {
    if (!entry || typeof entry !== "object") continue;
    const { variantId, quantity } = entry as { variantId?: unknown; quantity?: unknown };
    if (typeof variantId !== "number" || !Number.isSafeInteger(variantId)) continue;
    if (typeof quantity !== "number" || !Number.isFinite(quantity) || quantity < 1) continue;
    const existing = out.find((l) => l.variantId === variantId);
    if (existing) existing.quantity = clampQuantity(existing.quantity + quantity);
    else out.push({ variantId, quantity: clampQuantity(quantity) });
  }
  return out;
}

export function addToBasket(lines: readonly BasketLine[], variantId: number, quantity: number): BasketLine[] {
  const existing = lines.find((l) => l.variantId === variantId);
  if (!existing) return [...lines, { variantId, quantity: clampQuantity(quantity) }];
  return lines.map((l) => (l.variantId === variantId ? { ...l, quantity: clampQuantity(l.quantity + quantity) } : l));
}

export function setBasketQuantity(lines: readonly BasketLine[], variantId: number, quantity: number): BasketLine[] {
  return lines.map((l) => (l.variantId === variantId ? { ...l, quantity: clampQuantity(quantity) } : l));
}

export function removeFromBasket(lines: readonly BasketLine[], variantId: number): BasketLine[] {
  return lines.filter((l) => l.variantId !== variantId);
}

/** Basket lines this section can show (lines of products it doesn't sell, or sold out, are left out). */
export function basketItems(lines: readonly BasketLine[], products: readonly StoreProduct[]): BasketItem[] {
  const byVariant = new Map<number, { product: StoreProduct; variant: StoreVariant }>();
  for (const product of products) for (const variant of product.variants) byVariant.set(variant.id, { product, variant });
  return lines.flatMap((line) => {
    const hit = byVariant.get(line.variantId);
    return hit && hit.variant.inStock ? [{ ...line, ...hit }] : [];
  });
}

export function basketSubtotal(items: readonly BasketItem[]): number {
  return items.reduce((sum, item) => sum + item.variant.price * item.quantity, 0);
}

export function basketCount(items: readonly BasketItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}

/** The shop checkout link for exactly these items. */
export function basketCheckoutUrl(items: readonly BasketItem[]): string {
  return storeCheckoutUrl(items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })));
}
