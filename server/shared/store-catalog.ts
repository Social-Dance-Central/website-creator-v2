/**
 * @file store-catalog.ts
 * @description The Store plugin's shop contract: the ONE shop it talks to (The Role
 * Rotation Store, owner decision 2026-11-08 — no other shop for now), the product
 * shapes a Store section stores, and the pure conversion from the shop's public
 * WooCommerce Store API (`/wp-json/wc/store/v1`) into those shapes.
 *
 * The shop's API sends no CORS headers, so the editor imports through the web
 * server (server/web/routes/store.ts), which only ever fetches `STORE_ORIGIN`.
 * Published sites never call the API: they render the snapshot saved in the
 * section and send the basket to the shop's checkout link (`storeCheckoutUrl`).
 *
 * Pure and import-free: the web server and the editor/site (via `@shared/store-catalog`)
 * both use it.
 */

/** The only shop the Store plugin works with. */
export const STORE_ORIGIN = "https://therolerotationstore.com";

/** Display name of {@link STORE_ORIGIN}, for editor copy. */
export const STORE_NAME = "The Role Rotation Store";

/** Most products one Store section imports (and one import request may ask for). */
export const STORE_MAX_PRODUCTS = 60;

/** Most variations read per product; real shirts have under 50. */
export const STORE_MAX_VARIATIONS = 120;

export interface StoreCurrency {
  code: string;
  prefix: string;
  suffix: string;
  /** Digits after the decimal separator: prices are integers in these minor units. */
  minorUnit: number;
  decimalSeparator: string;
  thousandSeparator: string;
}

export interface StoreImage {
  src: string;
  thumb: string;
  alt: string;
}

/** One choice of a variable product (e.g. "Gildan Colors" → Black, Navy). */
export interface StoreOption {
  name: string;
  values: string[];
}

/** One buyable variant: the shop's variation id, its option values (aligned with `options`, "" = any). */
export interface StoreVariant {
  id: number;
  values: string[];
  /** Minor currency units (2500 = €25.00). */
  price: number;
  inStock: boolean;
  image?: StoreImage;
}

export interface StoreProduct {
  id: number;
  /** The shop's product name. */
  name: string;
  /** The editor's own display name; empty = `name`. Kept on refresh. */
  label: string;
  /** Filter group shown as a chip (e.g. a team); empty = none. Kept on refresh. */
  group: string;
  url: string;
  images: StoreImage[];
  options: StoreOption[];
  variants: StoreVariant[];
}

/** One row of the editor's product picker. */
export interface StoreCatalogItem {
  id: number;
  name: string;
  thumb: string;
  /** Lowest price in minor units. */
  price: number;
  inStock: boolean;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…" };

/** Decodes the HTML entities WordPress puts in product names (`&#8211;` → –). */
export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code.startsWith("#x") || code.startsWith("#X")) return safeCodePoint(Number.parseInt(code.slice(2), 16), whole);
    if (code.startsWith("#")) return safeCodePoint(Number.parseInt(code.slice(1), 10), whole);
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

function safeCodePoint(n: number, fallback: string): string {
  return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : fallback;
}

function rec(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
}

function int(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number.parseInt(str(value), 10);
  return Number.isSafeInteger(n) ? n : null;
}

/** Only https URLs on the shop (or its WordPress image CDN) are kept. */
export function isStoreUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password &&
      (url.origin === STORE_ORIGIN || url.hostname === "i0.wp.com" || url.hostname === "i1.wp.com" || url.hostname === "i2.wp.com");
  } catch {
    return false;
  }
}

function image(raw: unknown, fallbackAlt: string): StoreImage | null {
  const r = rec(raw);
  const src = str(r.src);
  if (!isStoreUrl(src)) return null;
  const thumb = str(r.thumbnail);
  return { src, thumb: isStoreUrl(thumb) ? thumb : src, alt: decodeEntities(str(r.alt)) || fallbackAlt };
}

/** Images with each `src` once, first occurrence kept. */
export function uniqueImages(images: readonly StoreImage[]): StoreImage[] {
  const seen = new Set<string>();
  return images.filter((i) => (seen.has(i.src) ? false : (seen.add(i.src), true)));
}

/** The currency block of any Store API product's `prices`. */
export function toStoreCurrency(rawProduct: unknown): StoreCurrency {
  const p = rec(rec(rawProduct).prices);
  const minor = int(p.currency_minor_unit);
  return {
    code: str(p.currency_code) || "EUR",
    prefix: str(p.currency_prefix),
    suffix: str(p.currency_suffix),
    minorUnit: minor !== null && minor >= 0 && minor <= 4 ? minor : 2,
    decimalSeparator: str(p.currency_decimal_separator) || ".",
    thousandSeparator: str(p.currency_thousand_separator),
  };
}

function priceOf(rawProduct: unknown): number {
  return Math.max(0, int(rec(rec(rawProduct).prices).price) ?? 0);
}

/** A product listing row (`GET /products`) as a picker item, or null when unusable. */
export function toStoreCatalogItem(raw: unknown): StoreCatalogItem | null {
  const r = rec(raw);
  const id = int(r.id);
  const name = decodeEntities(str(r.name)).trim();
  if (id === null || !name) return null;
  const first = image(arr(r.images)[0], name);
  return { id, name, thumb: first?.thumb ?? "", price: priceOf(raw), inStock: r.is_in_stock !== false };
}

const SIZES = ["XXS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL"];

/** Clothing sizes smallest first when every value is one (the shop lists shared sizes A–Z); other values keep their order. */
export function sizeOrder(values: readonly string[]): string[] {
  const rank = (v: string) => SIZES.indexOf(v.trim().toUpperCase().replace(/^XXL$/, "2XL").replace(/^XXXL$/, "3XL"));
  return values.every((v) => rank(v) >= 0) ? [...values].sort((a, b) => rank(a) - rank(b)) : [...values];
}

/**
 * A product (`GET /products/{id}`) plus the details of its variations
 * (`GET /products/{variationId}`, keyed by id) as a stored product. A simple
 * product becomes one variant without options. Null when unusable (no id, name
 * or shop URL, or nothing buyable).
 */
export function toStoreProduct(raw: unknown, variationDetails: ReadonlyMap<number, unknown>): StoreProduct | null {
  const r = rec(raw);
  const id = int(r.id);
  const name = decodeEntities(str(r.name)).trim();
  const url = str(r.permalink);
  if (id === null || !name || !isStoreUrl(url)) return null;
  // The shop sometimes lists the same photo twice: keep each src once.
  const images = uniqueImages(arr(r.images).map((i) => image(i, name)).filter((i): i is StoreImage => i !== null));

  const rawVariations = arr(r.variations).slice(0, STORE_MAX_VARIATIONS);
  if (rawVariations.length === 0) {
    if (r.is_purchasable === false) return null;
    return { id, name, label: "", group: "", url, images, options: [], variants: [{ id, values: [], price: priceOf(raw), inStock: r.is_in_stock !== false }] };
  }

  // Options = the variation attributes, values in the shop's term order (sizes in size order).
  // A shared shop attribute (taxonomy `pa_size`) gives each variation the term's slug
  // ("2xl") rather than its name ("2XL"): `toName` maps either back to the name.
  const options = arr(r.attributes)
    .map(rec)
    .filter((a) => a.has_variations === true)
    .map((a) => {
      const terms = arr(a.terms).map(rec).map((t) => ({ name: decodeEntities(str(t.name)), slug: decodeEntities(str(t.slug)) })).filter((t) => t.name);
      const toName = new Map<string, string>();
      for (const t of terms) {
        toName.set(t.name, t.name);
        if (t.slug && !toName.has(t.slug)) toName.set(t.slug, t.name);
      }
      return { name: decodeEntities(str(a.name)), values: sizeOrder(terms.map((t) => t.name)), toName };
    })
    .filter((o) => o.name && o.values.length > 0);

  const variants: StoreVariant[] = [];
  for (const rawVariation of rawVariations) {
    const v = rec(rawVariation);
    const variantId = int(v.id);
    if (variantId === null) continue;
    const byName = new Map(arr(v.attributes).map(rec).map((a) => [decodeEntities(str(a.name)), decodeEntities(str(a.value))]));
    const detail = variationDetails.get(variantId);
    if (detail === undefined || rec(detail).is_purchasable === false) continue;
    const variantImage = image(arr(rec(detail).images)[0], name);
    variants.push({
      id: variantId,
      values: options.map((o) => {
        const value = byName.get(o.name) ?? "";
        return o.toName.get(value) ?? value;
      }),
      price: priceOf(detail),
      inStock: rec(detail).is_in_stock !== false,
      ...(variantImage ? { image: variantImage } : {}),
    });
  }
  if (variants.length === 0) return null;
  // Drop option values no variant uses (e.g. a colour the shop no longer sells).
  const usedOptions = options.map((o, i) => ({
    name: o.name,
    values: o.values.filter((value) => variants.some((v) => v.values[i] === value || v.values[i] === "")),
  }));
  return { id, name, label: "", group: "", url, images, options: usedOptions, variants };
}

/**
 * A refreshed product keeps what the editor set on the stored one (display name
 * and filter group); everything else comes from the shop.
 */
export function mergeStoreProduct(fresh: StoreProduct, stored: StoreProduct | undefined): StoreProduct {
  return stored ? { ...fresh, label: stored.label, group: stored.group } : fresh;
}

/** The shop's checkout link for a basket: it replaces the shop basket with exactly these lines. */
export function storeCheckoutUrl(lines: readonly { variantId: number; quantity: number }[]): string {
  const url = new URL("/checkout-link/", STORE_ORIGIN);
  url.searchParams.set("products", lines.map((l) => `${String(l.variantId)}:${String(l.quantity)}`).join(","));
  return url.href;
}
