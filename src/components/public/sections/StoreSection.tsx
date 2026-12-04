/**
 * @file StoreSection.tsx
 * @description The Store section (Store plugin): products imported from The Role
 * Rotation Store as a filterable grid; a product opens an options popup (one select
 * per option, quantity, add to basket); the basket below lists the visitor's items
 * and sends exactly those to the shop's checkout link in a new tab. The basket is
 * kept in localStorage per site, so it survives reloads and is shared by the
 * site's Store sections. Logic lives in src/lib/public/store.ts. Export-safe.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from "react";
import { ExternalLink, ShoppingBag, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { APP_Z } from "@/components/public/app-layers";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { st as t, stf as tf } from "@/lib/public/ui-strings-store";
import { cn } from "@/lib/utils";
import { readStorageString, writeStorageString } from "@/lib/storage";
import {
  STORE_MAX_QUANTITY,
  addToBasket,
  basketCheckoutUrl,
  basketCount,
  basketItems,
  basketStorageKey,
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
  type BasketLine,
  type StoreCurrency,
  type StoreProduct,
} from "@/lib/public/store";
import { ThemedSelect } from "@/components/public/ThemedSelect";

interface StoreSectionProps {
  /** The stored `store_products`, read here (not in SectionRenderer) so the parsing ships in this lazy chunk. */
  products: readonly unknown[] | undefined;
  /** The stored `store_currency`. */
  currency: unknown;
  intro?: string;
  /** The site's page id: keys the visitor's basket. */
  pageId?: string;
}

/** "Gildan Colors" → "Colour", "Clothing sizes" → "Size"; any other option keeps the shop's name. */
function optionLabel(name: string, lang: string): string {
  if (/colou?r/i.test(name)) return t("storeColour", lang);
  if (/size/i.test(name)) return t("storeSize", lang);
  return name;
}

function useBasket(pageId: string | undefined) {
  const key = basketStorageKey(pageId || "preview");
  const [lines, setLines] = useState<BasketLine[]>([]);
  useEffect(() => {
    const read = () => { setLines(parseBasket(readStorageString(key))); };
    read();
    const onStorage = (event: StorageEvent) => { if (event.key === key) read(); };
    window.addEventListener("storage", onStorage);
    return () => { window.removeEventListener("storage", onStorage); };
  }, [key]);
  const update = useCallback((next: (lines: BasketLine[]) => BasketLine[]) => {
    setLines((current) => {
      const value = next(current);
      // Private mode / full storage: the basket still works for this visit.
      writeStorageString(key, JSON.stringify(value));
      return value;
    });
  }, [key]);
  return [lines, update] as const;
}

export default function StoreSection({ products: rawProducts, currency: rawCurrency, intro, pageId }: StoreSectionProps) {
  const lang = usePublicLanguageCode();
  const products = useMemo(() => toStoreProducts(rawProducts), [rawProducts]);
  const currency = useMemo(() => toStoreCurrency(rawCurrency), [rawCurrency]);
  const rootRef = useRef<HTMLDivElement>(null);
  const basketRef = useRef<HTMLElement>(null);
  const basketHeadingRef = useRef<HTMLHeadingElement>(null);
  const [popupContainer, setPopupContainer] = useState<HTMLElement | undefined>(undefined);
  const [group, setGroup] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [lines, updateLines] = useBasket(pageId);

  useEffect(() => {
    setPopupContainer(rootRef.current?.closest<HTMLElement>("[data-theme-root]") ?? undefined);
  }, []);

  const groups = useMemo(() => storeGroups(products), [products]);
  const visible = group ? products.filter((p) => p.group === group) : products;
  const items = useMemo(() => basketItems(lines, products), [lines, products]);
  const count = basketCount(items);
  const price = (minor: number) => formatStorePrice(minor, currency);
  const open = products.find((p) => p.id === openId) ?? null;

  const viewBasket = () => {
    setOpenId(null);
    basketRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    basketHeadingRef.current?.focus({ preventScroll: true });
  };

  if (products.length === 0) {
    return <p className="text-muted-foreground">{t("storeNoProducts", lang)}</p>;
  }

  return (
    <div ref={rootRef} className="space-y-5 text-foreground" data-store-section>
      <div className="flex flex-wrap items-start justify-between gap-3">
        {intro ? <p className="max-w-prose text-base leading-relaxed text-muted-foreground">{intro}</p> : <span />}
        <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={viewBasket}>
          <ShoppingBag className="h-4 w-4" aria-hidden />
          {tf("storeBasketButton", lang, { count })}
        </Button>
      </div>

      {groups.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("storeFilterLabel", lang)}>
          {["", ...groups].map((g) => (
            <button
              key={g || "all"}
              type="button"
              aria-pressed={group === g}
              onClick={() => { setGroup(g); }}
              className={cn(
                "min-h-10 rounded-full border px-4 text-sm font-medium transition-colors",
                group === g ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background/40 hover:border-primary",
              )}
            >
              {g || t("storeAll", lang)}
            </button>
          ))}
        </div>
      )}

      <ul className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-3" aria-live="polite">
        {visible.map((product) => {
          const label = productLabel(product);
          const soldOut = productSoldOut(product);
          const prices = new Set(product.variants.map((v) => v.price));
          const shown = prices.size > 1 ? tf("storeFrom", lang, { price: price(productFromPrice(product)) }) : price(productFromPrice(product));
          const cover = product.images[0] ?? product.variants.find((v) => v.image)?.image;
          return (
            <li key={product.id} className="min-w-0">
              <button
                type="button"
                onClick={() => { setOpenId(product.id); }}
                aria-label={tf("storeChooseOptionsFor", lang, { product: label })}
                className="flex h-full w-full flex-col overflow-hidden rounded-xl border border-border/60 bg-card text-left transition-shadow hover:border-primary hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {cover ? (
                  <img src={cover.thumb} alt={label} loading="lazy" className="aspect-square w-full bg-white object-contain" />
                ) : (
                  <span className="flex aspect-square w-full items-center justify-center bg-muted" aria-hidden><ShoppingBag className="h-10 w-10 text-muted-foreground" /></span>
                )}
                <span className="flex flex-1 flex-col gap-1 p-3 md:p-4">
                  {product.group && <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{product.group}</span>}
                  <span className="flex-1 text-sm font-bold leading-snug md:text-base">{label}</span>
                  <span className="text-sm font-semibold md:text-base">{shown}</span>
                  <span className={cn("mt-2 border-t border-border/60 pt-2 text-xs font-semibold md:text-sm", soldOut ? "text-muted-foreground" : "text-primary")}>
                    {soldOut ? t("storeSoldOut", lang) : `${t("storeChooseOptions", lang)} →`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <section ref={basketRef} aria-labelledby="store-basket-heading" className="scroll-mt-24 border-t border-border/60 pt-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 id="store-basket-heading" ref={basketHeadingRef} tabIndex={-1} className="text-xl font-bold outline-none">
            {t("storeYourBasket", lang)}
          </h3>
          <span className="text-sm text-muted-foreground">
            {count === 1 ? t("storeItemCountOne", lang) : tf("storeItemCount", lang, { count })}
          </span>
        </div>
        {items.length === 0 ? (
          <p className="py-3 text-muted-foreground">{t("storeEmptyBasket", lang)}</p>
        ) : (
          <>
            <ul className="divide-y divide-border/60">
              {items.map((item) => {
                const label = productLabel(item.product);
                const variantText = item.variant.values.filter(Boolean).join(" · ");
                const itemName = [label, variantText].filter(Boolean).join(" · ");
                const image = item.variant.image ?? item.product.images[0];
                return (
                  <li key={item.variantId} className="grid grid-cols-[3rem_minmax(0,1fr)_4.5rem] items-center gap-3 py-3 sm:grid-cols-[3.5rem_minmax(0,1fr)_5rem_5.5rem]">
                    {image ? <img src={image.thumb} alt="" loading="lazy" className="h-12 w-12 rounded-md bg-white object-contain sm:h-14 sm:w-14" /> : <span />}
                    <div className="min-w-0">
                      <p className="font-semibold leading-snug">{label}</p>
                      <p className="text-sm text-muted-foreground">
                        {[variantText, tf("storeEach", lang, { price: price(item.variant.price) })].filter(Boolean).join(" · ")}
                      </p>
                      <button
                        type="button"
                        className="mt-1 text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
                        aria-label={tf("storeRemoveItem", lang, { item: itemName })}
                        onClick={() => { updateLines((l) => removeFromBasket(l, item.variantId)); basketHeadingRef.current?.focus(); }}
                      >
                        {t("storeRemove", lang)}
                      </button>
                    </div>
                    <BasketQuantity
                      quantity={item.quantity}
                      label={tf("storeQuantityFor", lang, { item: itemName })}
                      onChange={(n) => { updateLines((l) => setBasketQuantity(l, item.variantId, n)); }}
                    />
                    <p className="col-start-3 text-right font-semibold sm:col-start-auto">{price(item.variant.price * item.quantity)}</p>
                  </li>
                );
              })}
            </ul>
            <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(14rem,0.6fr)]">
              <p className="text-sm leading-relaxed text-muted-foreground">{t("storeCheckoutNote", lang)}</p>
              <div>
                <p className="mb-3 flex justify-between text-base font-bold">
                  <span>{t("storeSubtotal", lang)}</span>
                  <span>{price(basketSubtotal(items))}</span>
                </p>
                <a
                  href={basketCheckoutUrl(items)}
                  target="_blank"
                  rel="noopener"
                  className="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-primary px-4 font-bold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  {t("storeCheckout", lang)}
                  <ExternalLink className="h-4 w-4" aria-hidden />
                </a>
              </div>
            </div>
          </>
        )}
      </section>

      {open && (
        <ProductDialog
          key={open.id}
          product={open}
          currency={currency}
          container={popupContainer}
          onClose={() => { setOpenId(null); }}
          onViewBasket={viewBasket}
          onAdd={(variantId, quantity) => { updateLines((l) => addToBasket(l, variantId, quantity)); }}
        />
      )}
    </div>
  );
}

/**
 * A basket line's quantity: a local draft, so the box can be cleared while typing;
 * a valid number is saved at once, an invalid one snaps back on blur.
 */
function BasketQuantity({ quantity, label, onChange }: { quantity: number; label: string; onChange: (n: number) => void }) {
  const [draft, setDraft] = useState(String(quantity));
  useEffect(() => { setDraft(String(quantity)); }, [quantity]);
  return (
    <input
      type="number"
      min={1}
      max={STORE_MAX_QUANTITY}
      step={1}
      inputMode="numeric"
      value={draft}
      aria-label={label}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== "" && Number.isSafeInteger(n) && n >= 1) onChange(Math.min(n, STORE_MAX_QUANTITY));
      }}
      onBlur={() => { setDraft(String(quantity)); }}
      className="h-11 w-full rounded-md border border-border bg-background px-2 text-center text-foreground"
    />
  );
}

interface ProductDialogProps {
  product: StoreProduct;
  currency: StoreCurrency;
  container: HTMLElement | undefined;
  onClose: () => void;
  onViewBasket: () => void;
  onAdd: (variantId: number, quantity: number) => void;
}

function ProductDialog({ product, currency, container, onClose, onViewBasket, onAdd }: ProductDialogProps) {
  const lang = usePublicLanguageCode();
  const label = productLabel(product);
  // A one-value option (e.g. a single colour) is preselected.
  const [selected, setSelected] = useState<string[]>(() => product.options.map((o) => (o.values.length === 1 ? (o.values[0] ?? "") : "")));
  const [quantity, setQuantity] = useState("1");
  const [photo, setPhoto] = useState<string | null>(null);
  const [added, setAdded] = useState("");

  const variant = findVariant(product, selected);
  const qty = Number(quantity);
  const validQty = Number.isSafeInteger(qty) && qty >= 1 && qty <= STORE_MAX_QUANTITY;
  const canAdd = !!variant && variant.inStock && validQty;
  const shownImage = selectionImage(product, selected);
  const gallery = product.images;
  const mainSrc = photo ?? shownImage?.src;
  const price = (minor: number) => formatStorePrice(minor, currency);

  const choose = (index: number, value: string) => {
    setPhoto(null);
    setAdded("");
    setSelected((current) => {
      const next = current.map((v, i) => (i === index ? value : v));
      // Clear later choices that no longer exist with this one.
      for (let i = index + 1; i < product.options.length; i++) {
        if (next[i] && !optionChoices(product, i, next).some((c) => c.value === next[i])) next[i] = "";
      }
      return next;
    });
  };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!canAdd) return;
    onAdd(variant.id, qty);
    setAdded(tf("storeAdded", lang, { item: [`${String(qty)} × ${label}`, ...variant.values.filter(Boolean)].join(" · ") }));
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent
        container={container}
        layerClassName={APP_Z.dialog}
        showCloseButton={false}
        className="max-h-[92svh] w-[calc(100%-1rem)] max-w-3xl gap-0 overflow-y-auto rounded-2xl border border-border/60 bg-card p-0 text-foreground sm:max-w-3xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border/60 bg-card px-4 py-2">
          <span className="text-sm text-muted-foreground">{t("storeChooseOptions", lang)}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("storeClose", lang)}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-foreground hover:bg-muted/80"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="grid gap-5 p-4 sm:p-6 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div>
            <div className="aspect-square overflow-hidden rounded-xl bg-white max-md:aspect-[4/3] max-md:max-h-64">
              {mainSrc && <img src={mainSrc} alt={label} className="h-full w-full object-contain" />}
            </div>
            {gallery.length > 1 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {gallery.map((img, index) => (
                  <button
                    key={img.src}
                    type="button"
                    aria-label={tf("storePhoto", lang, { n: index + 1 })}
                    aria-pressed={mainSrc === img.src}
                    onClick={() => { setPhoto(img.src); }}
                    className={cn("h-14 w-14 overflow-hidden rounded-md border bg-white p-0.5", mainSrc === img.src ? "border-primary ring-1 ring-primary" : "border-border")}
                  >
                    <img src={img.thumb} alt="" loading="lazy" className="h-full w-full object-contain" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="min-w-0">
            {product.group && <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">{product.group}</p>}
            <DialogTitle className="mt-1 text-2xl font-bold leading-tight">{label}</DialogTitle>
            <p className="mt-2 text-2xl font-bold">{price(variant?.price ?? productFromPrice(product))}</p>
            <DialogDescription className="mt-1 text-sm text-muted-foreground">{t("storeCheckoutNote", lang)}</DialogDescription>
            <form className="mt-4 space-y-4" onSubmit={submit}>
              {product.options.map((option, index) => {
                const id = `store-${String(product.id)}-option-${String(index)}`;
                const choices = optionChoices(product, index, selected);
                return (
                  <div key={option.name}>
                    <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{optionLabel(option.name, lang)}</label>
                    <ThemedSelect
                      id={id}
                      value={selected[index] ?? ""}
                      disabled={choices.length === 1 && selected[index] === choices[0]?.value}
                      onChange={(value) => { choose(index, value); }}
                      placeholder={t("storeSelect", lang)}
                      options={choices.map((c) => ({
                        value: c.value,
                        label: c.inStock ? c.value : `${c.value} — ${t("storeSoldOut", lang)}`,
                        disabled: !c.inStock,
                      }))}
                      className="h-11 w-full rounded-md border border-border bg-background px-3 text-foreground disabled:opacity-80"
                    />
                  </div>
                );
              })}
              <div>
                <label htmlFor={`store-${String(product.id)}-quantity`} className="mb-1.5 block text-sm font-semibold">{t("storeQuantity", lang)}</label>
                <input
                  id={`store-${String(product.id)}-quantity`}
                  type="number"
                  min={1}
                  max={STORE_MAX_QUANTITY}
                  step={1}
                  inputMode="numeric"
                  value={quantity}
                  onChange={(e) => { setQuantity(e.target.value); setAdded(""); }}
                  className="h-11 w-28 rounded-md border border-border bg-background px-3 text-foreground"
                />
              </div>
              <p className="min-h-5 text-sm text-muted-foreground" aria-live="polite">
                {canAdd
                  ? `${variant.values.filter(Boolean).join(" · ")}${variant.values.some(Boolean) ? " · " : ""}${String(qty)} × ${price(variant.price)} = ${price(qty * variant.price)}`
                  : t("storeChooseToContinue", lang)}
              </p>
              <Button type="submit" disabled={!canAdd} className="min-h-12 w-full text-base font-bold">
                {canAdd ? tf("storeAddCount", lang, { count: qty }) : t("storeAddToBasket", lang)}
              </Button>
            </form>
            <p className="mt-2 min-h-5 text-sm font-medium text-primary" role="status">{added}</p>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
              <button type="button" onClick={onClose} className="py-1 text-sm text-primary underline underline-offset-2">{t("storeContinue", lang)}</button>
              <button type="button" onClick={onViewBasket} className="py-1 text-sm text-primary underline underline-offset-2">{t("storeViewBasket", lang)} ↓</button>
            </div>
            <a href={product.url} target="_blank" rel="noopener" className="mt-3 inline-flex items-center gap-1 text-xs text-muted-foreground underline underline-offset-2">
              {t("storeProductDetails", lang)}
              <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
