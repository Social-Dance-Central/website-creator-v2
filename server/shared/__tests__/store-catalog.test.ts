import { describe, expect, it } from "vitest";
import {
  STORE_ORIGIN,
  decodeEntities,
  isStoreUrl,
  mergeStoreProduct,
  sizeOrder,
  storeCheckoutUrl,
  toStoreCatalogItem,
  toStoreCurrency,
  toStoreProduct,
} from "../store-catalog.js";

const prices = (price: string) => ({
  price, currency_code: "EUR", currency_minor_unit: 2, currency_prefix: "€", currency_suffix: "",
  currency_decimal_separator: ",", currency_thousand_separator: " ",
});
const img = (name: string) => ({ src: `${STORE_ORIGIN}/wp-content/uploads/${name}.jpeg`, thumbnail: `${STORE_ORIGIN}/wp-content/uploads/${name}-300.jpeg`, alt: "" });

/** A fictional two-option shirt in the Store API's shape. */
const shirt = {
  id: 100,
  name: "Test Crew &#8211; Owl T-Shirt",
  permalink: `${STORE_ORIGIN}/shop/test-crew-owl/`,
  type: "variable",
  is_in_stock: true,
  prices: prices("2500"),
  images: [img("owl-front"), img("owl-front"), { src: "https://evil.example/x.jpg", thumbnail: "", alt: "" }],
  attributes: [
    { name: "Gildan Colors", has_variations: true, terms: [{ name: "Black" }, { name: "Navy" }, { name: "Pink" }] },
    { name: "Clothing sizes", has_variations: true, terms: [{ name: "S" }, { name: "M" }] },
    { name: "Material", has_variations: false, terms: [{ name: "Cotton" }] },
  ],
  variations: [
    { id: 101, attributes: [{ name: "Gildan Colors", value: "Black" }, { name: "Clothing sizes", value: "S" }] },
    { id: 102, attributes: [{ name: "Gildan Colors", value: "Black" }, { name: "Clothing sizes", value: "M" }] },
    { id: 103, attributes: [{ name: "Gildan Colors", value: "Navy" }, { name: "Clothing sizes", value: "S" }] },
    { id: 104, attributes: [{ name: "Gildan Colors", value: "Navy" }, { name: "Clothing sizes", value: "M" }] },
  ],
};
const detail = (price: string, extra: Record<string, unknown> = {}) => ({ prices: prices(price), is_in_stock: true, is_purchasable: true, images: [img("owl-var")], ...extra });
const details = new Map<number, unknown>([
  [101, detail("2500")],
  [102, detail("2500", { is_in_stock: false })],
  [103, detail("2600")],
  // 104 is missing (the shop 404s it): left out.
]);

describe("decodeEntities", () => {
  it("decodes WordPress's numeric and named entities", () => {
    expect(decodeEntities("A &#8211; B &amp; C &#x2019;s &hellip;")).toBe("A – B & C ’s …");
    expect(decodeEntities("&bogus; &#0;")).toBe("&bogus; &#0;");
  });
});

describe("isStoreUrl", () => {
  it("accepts only https URLs on the shop or its WordPress image CDN", () => {
    expect(isStoreUrl(`${STORE_ORIGIN}/shop/x/`)).toBe(true);
    expect(isStoreUrl("https://i0.wp.com/therolerotationstore.com/a.jpg")).toBe(true);
    expect(isStoreUrl("http://therolerotationstore.com/shop/x/")).toBe(false);
    expect(isStoreUrl("https://therolerotationstore.com.evil.example/")).toBe(false);
    expect(isStoreUrl("https://user:pw@therolerotationstore.com/")).toBe(false);
    expect(isStoreUrl("javascript:alert(1)")).toBe(false);
    expect(isStoreUrl("")).toBe(false);
  });
});

describe("toStoreProduct", () => {
  it("maps a variable product: options, variants aligned with them, prices, stock and photos", () => {
    const product = toStoreProduct(shirt, details);
    expect(product).toEqual({
      id: 100,
      name: "Test Crew – Owl T-Shirt",
      label: "",
      group: "",
      url: `${STORE_ORIGIN}/shop/test-crew-owl/`,
      images: [{ src: img("owl-front").src, thumb: img("owl-front").thumbnail, alt: "Test Crew – Owl T-Shirt" }],
      // Pink has no variant and is dropped; the non-variation Material attribute is not an option.
      options: [{ name: "Gildan Colors", values: ["Black", "Navy"] }, { name: "Clothing sizes", values: ["S", "M"] }],
      variants: [
        { id: 101, values: ["Black", "S"], price: 2500, inStock: true, image: expect.objectContaining({ src: img("owl-var").src }) as unknown },
        { id: 102, values: ["Black", "M"], price: 2500, inStock: false, image: expect.objectContaining({ src: img("owl-var").src }) as unknown },
        { id: 103, values: ["Navy", "S"], price: 2600, inStock: true, image: expect.objectContaining({ src: img("owl-var").src }) as unknown },
      ],
    });
  });

  it("reads a shared shop attribute whose variations carry the term slug, sizes smallest first", () => {
    const colourShirt = {
      ...shirt,
      attributes: [{
        name: "Size", taxonomy: "pa_size", has_variations: true,
        terms: [{ name: "2XL", slug: "2xl" }, { name: "L", slug: "l" }, { name: "M", slug: "m" }, { name: "S", slug: "s" }, { name: "XL", slug: "xl" }],
      }],
      variations: [
        { id: 101, attributes: [{ name: "Size", value: "s" }] },
        { id: 102, attributes: [{ name: "Size", value: "2xl" }] },
        { id: 103, attributes: [{ name: "Size", value: "m" }] },
      ],
    };
    const product = toStoreProduct(colourShirt, details);
    expect(product?.options).toEqual([{ name: "Size", values: ["S", "M", "2XL"] }]);
    expect(product?.variants.map((v) => v.values)).toEqual([["S"], ["2XL"], ["M"]]);
  });

  it("orders values by size only when every value is a size", () => {
    expect(sizeOrder(["2XL", "L", "XXL", "s"])).toEqual(["s", "L", "2XL", "XXL"]);
    expect(sizeOrder(["Navy", "Black", "S"])).toEqual(["Navy", "Black", "S"]);
  });

  it("maps a simple product to one variant without options", () => {
    const simple = { id: 7, name: "Tote", permalink: `${STORE_ORIGIN}/shop/tote/`, type: "simple", is_in_stock: true, prices: prices("1200"), images: [], variations: [] };
    expect(toStoreProduct(simple, new Map())?.variants).toEqual([{ id: 7, values: [], price: 1200, inStock: true }]);
  });

  it("rejects products it cannot sell or link to", () => {
    expect(toStoreProduct({ ...shirt, permalink: "https://evil.example/shop/" }, details)).toBeNull();
    expect(toStoreProduct({ ...shirt, name: "" }, details)).toBeNull();
    expect(toStoreProduct(shirt, new Map())).toBeNull();
    expect(toStoreProduct({ id: 7, name: "Tote", permalink: `${STORE_ORIGIN}/shop/tote/`, is_purchasable: false, variations: [] }, new Map())).toBeNull();
    expect(toStoreProduct(null, details)).toBeNull();
  });
});

describe("toStoreCatalogItem / toStoreCurrency", () => {
  it("reads picker rows and the currency", () => {
    expect(toStoreCatalogItem(shirt)).toEqual({ id: 100, name: "Test Crew – Owl T-Shirt", thumb: img("owl-front").thumbnail, price: 2500, inStock: true });
    expect(toStoreCatalogItem({ id: "x", name: "No id" })).toBeNull();
    expect(toStoreCurrency(shirt)).toEqual({ code: "EUR", prefix: "€", suffix: "", minorUnit: 2, decimalSeparator: ",", thousandSeparator: " " });
    expect(toStoreCurrency({}).minorUnit).toBe(2);
  });
});

describe("mergeStoreProduct", () => {
  it("keeps the editor's display name and group on refresh", () => {
    const fresh = toStoreProduct(shirt, details);
    if (!fresh) throw new Error("fixture");
    const stored = { ...fresh, label: "Owl tee", group: "Owls", variants: [] };
    expect(mergeStoreProduct(fresh, stored)).toEqual({ ...fresh, label: "Owl tee", group: "Owls" });
    expect(mergeStoreProduct(fresh, undefined)).toBe(fresh);
  });
});

describe("storeCheckoutUrl", () => {
  it("builds the shop's checkout link with variant:quantity pairs", () => {
    const url = new URL(storeCheckoutUrl([{ variantId: 101, quantity: 2 }, { variantId: 103, quantity: 1 }]));
    expect(url.origin + url.pathname).toBe(`${STORE_ORIGIN}/checkout-link/`);
    expect(url.searchParams.get("products")).toBe("101:2,103:1");
  });
});
