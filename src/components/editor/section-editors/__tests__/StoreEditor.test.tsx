import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { StoreProduct } from "@/lib/public/store";

const { fetchStoreCatalog, fetchStoreProducts } = vi.hoisted(() => ({
  fetchStoreCatalog: vi.fn(),
  fetchStoreProducts: vi.fn(),
}));
vi.mock("@/lib/editor/store-import", () => ({ fetchStoreCatalog, fetchStoreProducts }));
const { toast } = vi.hoisted(() => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
vi.mock("sonner", () => ({ toast }));

import StoreEditor from "../StoreEditor";

const SHOP = "https://therolerotationstore.com";
const EUR = { code: "EUR", prefix: "€", suffix: "", minorUnit: 2, decimalSeparator: ".", thousandSeparator: "" };
const product = (id: number, name: string, extra: Partial<StoreProduct> = {}): StoreProduct => ({
  id, name, label: "", group: "", url: `${SHOP}/shop/p${String(id)}/`, images: [], options: [],
  variants: [{ id, values: [], price: 2500, inStock: true }], ...extra,
});

beforeEach(() => { vi.clearAllMocks(); });

function renderEditor(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(<StoreEditor sectionId="s1" pageId="page-1" content={content} onContentChange={onContentChange} />);
  return onContentChange;
}

describe("StoreEditor", () => {
  it("picks products from the store and saves them with the currency and time", async () => {
    fetchStoreCatalog.mockResolvedValue({
      items: [
        { id: 1, name: "Owl T-Shirt", thumb: "", price: 2500, inStock: true },
        { id: 2, name: "Fox Tote", thumb: "", price: 1200, inStock: false },
      ],
      currency: EUR,
    });
    fetchStoreProducts.mockResolvedValue({ products: [product(1, "Owl T-Shirt")], currency: EUR, missing: [], updatedAt: "2026-11-08T10:00:00.000Z" });
    const user = userEvent.setup();
    const onContentChange = renderEditor();

    await user.click(screen.getByRole("button", { name: "Add products" }));
    expect(fetchStoreCatalog).toHaveBeenCalledWith("page-1");
    await screen.findByText("Owl T-Shirt");
    expect(screen.getByText("Sold out")).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText("Search the store"), "owl");
    expect(screen.queryByText("Fox Tote")).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Add 1 product" }));

    await waitFor(() => { expect(fetchStoreProducts).toHaveBeenCalledWith("page-1", [1]); });
    expect(onContentChange).toHaveBeenCalledWith({
      store_products: [product(1, "Owl T-Shirt")],
      store_updated_at: "2026-11-08T10:00:00.000Z",
      store_currency: EUR,
    });
  });

  it("refreshes every product, keeping display names and groups, and drops the ones the store stopped selling", async () => {
    const stored = [product(1, "Owl T-Shirt", { label: "Owl tee", group: "Owls" }), product(2, "Fox Tote")];
    const fresh = product(1, "Owl T-Shirt", { variants: [{ id: 1, values: [], price: 2700, inStock: false }] });
    fetchStoreProducts.mockResolvedValue({ products: [fresh], currency: EUR, missing: [2], updatedAt: "2026-11-08T11:00:00.000Z" });
    const user = userEvent.setup();
    const onContentChange = renderEditor({ store_products: stored, store_currency: EUR });

    expect(screen.getByText("Prices and stock not refreshed yet")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Refresh from store" }));

    await waitFor(() => { expect(onContentChange).toHaveBeenCalled(); });
    expect(fetchStoreProducts).toHaveBeenCalledWith("page-1", [1, 2]);
    expect(onContentChange).toHaveBeenCalledWith(expect.objectContaining({
      store_products: [{ ...fresh, label: "Owl tee", group: "Owls" }],
    }));
    expect(toast.warning).toHaveBeenCalledWith("1 product is no longer for sale in the store and was removed.");
  });

  it("edits a product's display name and group, and removes it", async () => {
    const user = userEvent.setup();
    const onContentChange = renderEditor({ store_products: [product(1, "Owl T-Shirt")] });
    await user.type(screen.getByRole("textbox", { name: "Filter group" }), "O");
    expect(onContentChange).toHaveBeenLastCalledWith({ store_products: [product(1, "Owl T-Shirt", { group: "O" })] });
    await user.type(screen.getByRole("textbox", { name: "Display name" }), "T");
    expect(onContentChange).toHaveBeenLastCalledWith({ store_products: [product(1, "Owl T-Shirt", { label: "T" })] });
    await user.click(screen.getByRole("button", { name: /Delete|Remove/ }));
    expect(onContentChange).toHaveBeenLastCalledWith({ store_products: [] });
  });

  it("reports a store that can't be reached", async () => {
    fetchStoreCatalog.mockRejectedValue(new Error("The store could not be reached."));
    const user = userEvent.setup();
    renderEditor();
    await user.click(screen.getByRole("button", { name: "Add products" }));
    await waitFor(() => { expect(toast.error).toHaveBeenCalledWith("Couldn't load the store's products", { description: "The store could not be reached." }); });
    expect(screen.queryByTestId("store-picker")).not.toBeInTheDocument();
  });
});
