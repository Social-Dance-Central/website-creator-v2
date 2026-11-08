/**
 * @file StoreEditor.tsx
 * @description Sections-tab body for a Store section (Store plugin): the intro, the
 * products picked from The Role Rotation Store (display name, filter group, order),
 * the picker that imports more, and Refresh, which re-reads prices, stock and photos
 * from the shop. Everything is saved as a snapshot in the section; published sites
 * never call the shop. Imports go through the web server (src/lib/editor/store-import.ts).
 */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { RefreshCw, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { ChromeSearchField } from "@/components/editor/shared/ChromeSearchField";
import { ChromeItemList, type ChromeItemRenderResult } from "@/components/editor/shared/ChromeItemList";
import { STORE_MAX_PRODUCTS, STORE_NAME, mergeStoreProduct, type StoreCatalogItem } from "@shared/store-catalog";
import { formatStorePrice, productLabel, toStoreCurrency, toStoreProducts, type StoreProduct } from "@/lib/public/store";
import { fetchStoreCatalog, fetchStoreProducts } from "@/lib/editor/store-import";
import type { EditorProps } from "./section-editor-props";

function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

export default function StoreEditor({ content, onContentChange, pageId }: EditorProps<"store">) {
  const { t, i18n } = useTranslation("editor");
  const products = useMemo(() => toStoreProducts(Array.isArray(content.store_products) ? content.store_products : []), [content.store_products]);
  const currency = toStoreCurrency(content.store_currency);
  const intro = typeof content.text === "string" ? content.text : "";
  const updatedAt = typeof content.store_updated_at === "string" ? content.store_updated_at : "";

  const [picking, setPicking] = useState(false);
  const [catalog, setCatalog] = useState<StoreCatalogItem[] | null>(null);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState<"catalog" | "add" | "refresh" | null>(null);

  const setProducts = (next: StoreProduct[]) => { onContentChange({ store_products: next }); };

  const openPicker = async () => {
    if (!pageId) return;
    setPicking(true);
    setChosen(new Set());
    if (catalog) return;
    setBusy("catalog");
    try {
      const result = await fetchStoreCatalog(pageId);
      setCatalog(result.items);
    } catch (error) {
      toast.error(t("Couldn't load the store's products"), { description: error instanceof Error ? error.message : undefined });
      setPicking(false);
    } finally {
      setBusy(null);
    }
  };

  const importProducts = async (ids: number[], mode: "add" | "refresh") => {
    if (!pageId || ids.length === 0) return;
    setBusy(mode);
    try {
      const result = await fetchStoreProducts(pageId, ids);
      const byId = new Map(products.map((p) => [p.id, p]));
      const fresh = new Map(result.products.map((p) => [p.id, mergeStoreProduct(p, byId.get(p.id))]));
      const next = mode === "refresh"
        ? products.flatMap((p) => { const f = fresh.get(p.id); return f ? [f] : []; })
        : [...products, ...result.products.filter((p) => !byId.has(p.id))];
      onContentChange({
        store_products: next,
        store_updated_at: result.updatedAt,
        ...(result.currency ? { store_currency: result.currency } : {}),
      });
      if (result.missing.length > 0) {
        toast.warning(
          mode === "refresh"
            ? t("{{count}} products are no longer for sale in the store and were removed.", { count: result.missing.length })
            : t("{{count}} products couldn't be added: they're no longer for sale.", { count: result.missing.length }),
        );
      } else if (mode === "refresh") {
        toast.success(t("Prices, stock and photos updated"));
      }
      if (mode === "add") setPicking(false);
    } catch (error) {
      toast.error(t("Couldn't reach the store"), { description: error instanceof Error ? error.message : undefined });
    } finally {
      setBusy(null);
    }
  };

  const update = (id: number, patch: Partial<Pick<StoreProduct, "label" | "group">>) => {
    setProducts(products.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const renderItem = (product: StoreProduct): ChromeItemRenderResult => {
    const thumb = product.images[0] ?? product.variants.find((v) => v.image)?.image;
    return {
      icon: thumb ? <img src={thumb.thumb} alt="" className="h-full w-full rounded-[4px] object-cover" /> : <ShoppingBag />,
      name: productLabel(product),
      label: productLabel(product),
      onDelete: () => { setProducts(products.filter((p) => p.id !== product.id)); },
      control: (
        <div className="grid gap-2">
          <Input
            value={product.label}
            placeholder={product.name}
            aria-label={t("Display name")}
            onChange={(e) => { update(product.id, { label: e.target.value }); }}
          />
          <Input
            value={product.group}
            placeholder={t("Filter group (e.g. team)")}
            aria-label={t("Filter group")}
            onChange={(e) => { update(product.id, { group: e.target.value }); }}
          />
        </div>
      ),
    };
  };

  const addedIds = new Set(products.map((p) => p.id));
  const q = query.trim().toLowerCase();
  const candidates = (catalog ?? []).filter((item) => !addedIds.has(item.id) && (!q || item.name.toLowerCase().includes(q)));
  const room = STORE_MAX_PRODUCTS - products.length;
  const updatedLabel = updatedAt
    ? new Date(updatedAt).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" })
    : "";

  return (
    <div className="space-y-4">
      <PanelNote>
        {t("Products come from {{store}}. Visitors fill a basket here and pay on the store's own checkout.", { store: STORE_NAME })}
      </PanelNote>

      <FieldRow label={t("Intro")} htmlFor="store_intro">
        <Textarea
          id="store_intro"
          value={intro}
          rows={2}
          placeholder={t("Find your team. Choose your colours and sizes. Checkout once.")}
          onChange={(e) => { onContentChange({ text: e.target.value }); }}
        />
      </FieldRow>

      <FieldRow
        label={t("Products")}
        help={t("Give products the same filter group (for example a team) to show filter buttons above the grid.")}
      >
        <ChromeItemList
          items={products}
          getKey={(p) => String(p.id)}
          renderItem={renderItem}
          onReorder={(from, to) => { setProducts(moved(products, from, to)); }}
          onAdd={() => { void openPicker(); }}
          addLabel={t("Add products")}
          emptyLabel={t("No products yet")}
          canAdd={!!pageId && room > 0 && !picking}
        />
      </FieldRow>

      {picking && (
        <div className="space-y-2 rounded-[7px] border border-chrome-line p-3" data-testid="store-picker">
          <ChromeSearchField value={query} onChange={setQuery} placeholder={t("Search the store")} autoFocus />
          {busy === "catalog" ? (
            <p className="py-4 text-center text-sm text-chrome-ink-3">{t("Loading the store's products…")}</p>
          ) : (
            <ul className="max-h-72 space-y-1 overflow-y-auto">
              {candidates.length === 0 && <li className="py-3 text-center text-sm text-chrome-ink-3">{t("No more products to add")}</li>}
              {candidates.map((item) => {
                const id = `store-pick-${String(item.id)}`;
                const checked = chosen.has(item.id);
                return (
                  <li key={item.id}>
                    <label htmlFor={id} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 hover:bg-chrome-hover">
                      <Checkbox
                        id={id}
                        checked={checked}
                        disabled={!checked && chosen.size >= room}
                        onCheckedChange={(v) => {
                          setChosen((current) => {
                            const next = new Set(current);
                            if (v) next.add(item.id); else next.delete(item.id);
                            return next;
                          });
                        }}
                      />
                      {item.thumb ? <img src={item.thumb} alt="" className="h-9 w-9 shrink-0 rounded bg-white object-contain" /> : <span className="h-9 w-9 shrink-0" />}
                      <span className="min-w-0 flex-1 text-sm leading-snug">{item.name}</span>
                      <span className="shrink-0 text-xs text-chrome-ink-3">
                        {item.inStock ? formatStorePrice(item.price, currency) : t("Sold out")}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" size="sm" onClick={() => { setPicking(false); }}>{t("Cancel")}</Button>
            <Button
              type="button"
              size="sm"
              disabled={chosen.size === 0 || busy !== null}
              onClick={() => { void importProducts([...chosen], "add"); }}
            >
              {busy === "add" ? t("Adding…") : chosen.size === 0 ? t("Add products") : t("Add {{count}} products", { count: chosen.size })}
            </Button>
          </div>
        </div>
      )}

      {products.length > 0 && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-chrome-ink-3">
            {updatedLabel ? t("Prices and stock from {{date}}", { date: updatedLabel }) : t("Prices and stock not refreshed yet")}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy !== null || !pageId}
            onClick={() => { void importProducts(products.map((p) => p.id), "refresh"); }}
          >
            <RefreshCw className={busy === "refresh" ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} aria-hidden />
            {busy === "refresh" ? t("Refreshing…") : t("Refresh from store")}
          </Button>
        </div>
      )}
    </div>
  );
}
