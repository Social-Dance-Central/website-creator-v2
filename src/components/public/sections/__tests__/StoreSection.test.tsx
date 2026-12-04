import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import StoreSection from "../StoreSection";
import { basketStorageKey, toStoreCurrency, type StoreProduct } from "@/lib/public/store";
import { chooseThemedOption } from "@/test/themed-select";

const SHOP = "https://therolerotationstore.com";
const image = (name: string) => ({ src: `${SHOP}/${name}.jpg`, thumb: `${SHOP}/${name}-300.jpg`, alt: "" });
const EUR = toStoreCurrency({ code: "EUR", prefix: "€", suffix: "", minorUnit: 2, decimalSeparator: ".", thousandSeparator: "," });

const owl: StoreProduct = {
  id: 1, name: "Owl T-Shirt", label: "", group: "Owls", url: `${SHOP}/shop/owl/`, images: [image("owl"), image("owl-back")],
  options: [{ name: "Gildan Colors", values: ["Black", "Navy"] }, { name: "Clothing sizes", values: ["S", "M"] }],
  variants: [
    { id: 11, values: ["Black", "S"], price: 2500, inStock: true },
    { id: 12, values: ["Black", "M"], price: 2500, inStock: false },
    { id: 13, values: ["Navy", "S"], price: 2600, inStock: true },
  ],
};
const fox: StoreProduct = {
  id: 2, name: "Fox Tote", label: "Fox tote", group: "Foxes", url: `${SHOP}/shop/fox/`, images: [image("fox")], options: [],
  variants: [{ id: 21, values: [], price: 1200, inStock: true }],
};

const PAGE = "page-1";

beforeEach(() => { window.localStorage.clear(); });

function renderStore(products: StoreProduct[] = [owl, fox]) {
  return render(<StoreSection products={products} currency={EUR} intro="Find your team." pageId={PAGE} />);
}

describe("StoreSection", () => {
  it("shows a card per product with its price and the intro", () => {
    renderStore();
    expect(screen.getByText("Find your team.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose options for Owl T-Shirt" })).toHaveTextContent("From €25.00");
    expect(screen.getByRole("button", { name: "Choose options for Fox tote" })).toHaveTextContent("€12.00");
    expect(screen.getByText("Your basket is empty. Choose a product above to get started.")).toBeInTheDocument();
  });

  it("filters by group", async () => {
    const user = userEvent.setup();
    renderStore();
    await user.click(screen.getByRole("button", { name: "Foxes" }));
    expect(screen.queryByRole("button", { name: "Choose options for Owl T-Shirt" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Foxes" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByRole("button", { name: "Choose options for Owl T-Shirt" })).toBeInTheDocument();
  });

  it("hides the filters when products have fewer than two groups", () => {
    renderStore([owl]);
    expect(screen.queryByRole("group", { name: "Filter products" })).not.toBeInTheDocument();
  });

  it("adds a chosen variant to the basket, which links to the shop's checkout and survives a reload", async () => {
    const user = userEvent.setup();
    const { unmount } = renderStore();
    await user.click(screen.getByRole("button", { name: "Choose options for Owl T-Shirt" }));
    const dialog = screen.getByRole("dialog");
    const add = within(dialog).getByRole("button", { name: "Add to basket" });
    expect(add).toBeDisabled();
    await chooseThemedOption(user, within(dialog).getByLabelText("Colour"), "Black");
    // M is sold out in black.
    await user.click(within(dialog).getByLabelText("Size"));
    expect(within(await screen.findByRole("listbox")).getByRole("option", { name: "M — Sold out" })).toHaveAttribute("aria-disabled", "true");
    await user.keyboard("{Escape}");
    await chooseThemedOption(user, within(dialog).getByLabelText("Size"), "S");
    const quantity = within(dialog).getByLabelText("Quantity");
    await user.clear(quantity);
    await user.type(quantity, "2");
    await user.click(within(dialog).getByRole("button", { name: "Add 2 to basket" }));
    expect(within(dialog).getByRole("status")).toHaveTextContent("Added to your basket: 2 × Owl T-Shirt · Black · S");
    await user.click(within(dialog).getByRole("button", { name: "Continue shopping" }));

    expect(screen.getByRole("button", { name: /Basket · 2/ })).toBeInTheDocument();
    const checkout = screen.getByRole("link", { name: "Checkout" });
    expect(checkout).toHaveAttribute("target", "_blank");
    expect(new URL(checkout.getAttribute("href") ?? "").searchParams.get("products")).toBe("11:2");
    expect(screen.getByText("€50.00", { selector: "span" })).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(basketStorageKey(PAGE)) ?? "[]")).toEqual([{ variantId: 11, quantity: 2 }]);

    unmount();
    renderStore();
    expect(screen.getByRole("button", { name: /Basket · 2/ })).toBeInTheDocument();
  });

  it("edits quantities and removes lines in the basket", async () => {
    window.localStorage.setItem(basketStorageKey(PAGE), JSON.stringify([{ variantId: 11, quantity: 1 }, { variantId: 21, quantity: 1 }]));
    const user = userEvent.setup();
    renderStore();
    const qty = screen.getByLabelText("Quantity for Fox tote");
    await user.clear(qty);
    await user.type(qty, "3");
    expect(new URL(screen.getByRole("link", { name: "Checkout" }).getAttribute("href") ?? "").searchParams.get("products")).toBe("11:1,21:3");
    await user.click(screen.getByRole("button", { name: "Remove Owl T-Shirt · Black · S" }));
    expect(new URL(screen.getByRole("link", { name: "Checkout" }).getAttribute("href") ?? "").searchParams.get("products")).toBe("21:3");
  });

  it("adds a product without options straight away", async () => {
    const user = userEvent.setup();
    renderStore();
    await user.click(screen.getByRole("button", { name: "Choose options for Fox tote" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Add 1 to basket" }));
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.getByRole("button", { name: /Basket · 1/ })).toBeInTheDocument();
  });

  it("says so when no products were added", () => {
    render(<StoreSection products={[]} currency={EUR} />);
    expect(screen.getByText("No products added yet")).toBeInTheDocument();
  });
});
