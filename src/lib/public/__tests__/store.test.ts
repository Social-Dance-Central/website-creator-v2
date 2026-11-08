import { describe, expect, it } from "vitest";
import {
  STORE_MAX_QUANTITY,
  addToBasket,
  basketCheckoutUrl,
  basketCount,
  basketItems,
  basketSubtotal,
  findVariant,
  formatStorePrice,
  optionChoices,
  parseBasket,
  productFromPrice,
  productLabel,
  productSoldOut,
  removeFromBasket,
  selectionImage,
  setBasketQuantity,
  storeGroups,
  toStoreCurrency,
  toStoreProducts,
  type StoreProduct,
} from "../store";

const SHOP = "https://therolerotationstore.com";
const image = (name: string) => ({ src: `${SHOP}/${name}.jpg`, thumb: `${SHOP}/${name}-300.jpg`, alt: "" });
const EUR = toStoreCurrency({ code: "EUR", prefix: "€", suffix: "", minorUnit: 2, decimalSeparator: ".", thousandSeparator: "," });

const owl: StoreProduct = {
  id: 1, name: "Owl T-Shirt", label: "", group: "Owls", url: `${SHOP}/shop/owl/`,
  images: [image("owl")],
  options: [{ name: "Colour", values: ["Black", "Navy"] }, { name: "Size", values: ["S", "M"] }],
  variants: [
    { id: 11, values: ["Black", "S"], price: 2500, inStock: true, image: image("owl-black") },
    { id: 12, values: ["Black", "M"], price: 2500, inStock: false },
    { id: 13, values: ["Navy", "S"], price: 2600, inStock: true, image: image("owl-navy") },
  ],
};
const fox: StoreProduct = {
  id: 2, name: "Fox Tote", label: "Tote", group: "", url: `${SHOP}/shop/fox/`, images: [], options: [],
  variants: [{ id: 2, values: [], price: 1200, inStock: true }],
};

describe("toStoreProducts", () => {
  it("keeps well-formed shop products and drops anything else", () => {
    const evilImage = { ...owl, images: [{ src: "https://evil.example/x.jpg", thumb: "", alt: "" }, image("ok")] };
    const out = toStoreProducts([
      owl,
      evilImage,
      { ...owl, url: "https://evil.example/" },
      { ...owl, variants: [] },
      { ...owl, variants: [{ id: 1, values: ["Black"], price: 1, inStock: true }] }, // wrong value count
      "junk",
      null,
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual(owl);
    expect(out[1]?.images).toEqual([image("ok")]);
    // A photo the shop lists twice shows once.
    expect(toStoreProducts([{ ...owl, images: [image("a"), image("a"), image("b")] }])[0]?.images).toEqual([image("a"), image("b")]);
    expect(toStoreProducts(undefined)).toEqual([]);
  });

  it("falls back to euros for a bad currency", () => {
    expect(toStoreCurrency(null)).toMatchObject({ code: "EUR", minorUnit: 2 });
    expect(toStoreCurrency({ code: "GBP", minorUnit: 9 })).toMatchObject({ code: "EUR" });
  });
});

describe("formatting and product helpers", () => {
  it("formats minor units in the shop's currency", () => {
    expect(formatStorePrice(2500, EUR)).toBe("€25.00");
    expect(formatStorePrice(123456, EUR)).toBe("€1,234.56");
    expect(formatStorePrice(5, { ...EUR, prefix: "", suffix: " €", decimalSeparator: "," })).toBe("0,05 €");
    expect(formatStorePrice(900, { ...EUR, minorUnit: 0, prefix: "¥" })).toBe("¥900");
  });

  it("labels, from-prices, sold-out and groups", () => {
    expect(productLabel(owl)).toBe("Owl T-Shirt");
    expect(productLabel(fox)).toBe("Tote");
    expect(productFromPrice(owl)).toBe(2500);
    expect(productSoldOut(owl)).toBe(false);
    expect(productSoldOut({ ...owl, variants: owl.variants.map((v) => ({ ...v, inStock: false })) })).toBe(true);
    expect(storeGroups([owl, fox, { ...fox, id: 3, group: "Owls" }, { ...fox, id: 4, group: "Cats" }])).toEqual(["Owls", "Cats"]);
  });
});

describe("variants and choices", () => {
  it("finds the variant only for a full selection", () => {
    expect(findVariant(owl, ["Navy", "S"])?.id).toBe(13);
    expect(findVariant(owl, ["Navy", ""])).toBeUndefined();
    expect(findVariant(owl, ["Navy", "M"])).toBeUndefined();
    expect(findVariant(fox, [])?.id).toBe(2);
  });

  it("offers only values that exist with earlier choices, flagging sold-out ones", () => {
    expect(optionChoices(owl, 0, ["", ""])).toEqual([{ value: "Black", inStock: true }, { value: "Navy", inStock: true }]);
    expect(optionChoices(owl, 1, ["Black", ""])).toEqual([{ value: "S", inStock: true }, { value: "M", inStock: false }]);
    expect(optionChoices(owl, 1, ["Navy", ""])).toEqual([{ value: "S", inStock: true }]);
    expect(optionChoices(owl, 5, [])).toEqual([]);
  });

  it("treats an empty variant value as 'any'", () => {
    const anySize: StoreProduct = { ...owl, variants: [{ id: 20, values: ["Black", ""], price: 2000, inStock: true }] };
    expect(findVariant(anySize, ["Black", "M"])?.id).toBe(20);
    expect(optionChoices(anySize, 1, ["Black", ""]).map((c) => c.value)).toEqual(["S", "M"]);
  });

  it("shows the chosen colour's photo before a full selection", () => {
    expect(selectionImage(owl, ["", ""])).toEqual(image("owl"));
    expect(selectionImage(owl, ["Navy", ""])).toEqual(image("owl-navy"));
    expect(selectionImage(owl, ["Black", "S"])).toEqual(image("owl-black"));
  });
});

describe("basket", () => {
  it("parses only well-formed stored lines, merging duplicates and clamping quantities", () => {
    expect(parseBasket(null)).toEqual([]);
    expect(parseBasket("not json")).toEqual([]);
    expect(parseBasket('{"a":1}')).toEqual([]);
    expect(parseBasket(JSON.stringify([
      { variantId: 11, quantity: 2 }, { variantId: 11, quantity: 1 }, { variantId: 13, quantity: 1000 },
      { variantId: "x", quantity: 1 }, { variantId: 14, quantity: 0 }, { variantId: 15, quantity: 1.7 },
    ]))).toEqual([{ variantId: 11, quantity: 3 }, { variantId: 13, quantity: STORE_MAX_QUANTITY }, { variantId: 15, quantity: 1 }]);
  });

  it("adds, sets and removes lines", () => {
    let lines = addToBasket([], 11, 2);
    lines = addToBasket(lines, 11, 1);
    lines = addToBasket(lines, 13, 1);
    expect(lines).toEqual([{ variantId: 11, quantity: 3 }, { variantId: 13, quantity: 1 }]);
    expect(setBasketQuantity(lines, 13, 5)).toEqual([{ variantId: 11, quantity: 3 }, { variantId: 13, quantity: 5 }]);
    expect(setBasketQuantity(lines, 13, 0)[1]?.quantity).toBe(1);
    expect(removeFromBasket(lines, 11)).toEqual([{ variantId: 13, quantity: 1 }]);
  });

  it("shows only lines this section sells and still has in stock, and builds the checkout link", () => {
    const items = basketItems([{ variantId: 11, quantity: 2 }, { variantId: 12, quantity: 1 }, { variantId: 999, quantity: 1 }, { variantId: 2, quantity: 1 }], [owl, fox]);
    expect(items.map((i) => i.variantId)).toEqual([11, 2]);
    expect(basketCount(items)).toBe(3);
    expect(basketSubtotal(items)).toBe(2 * 2500 + 1200);
    expect(new URL(basketCheckoutUrl(items)).searchParams.get("products")).toBe("11:2,2:1");
  });
});
