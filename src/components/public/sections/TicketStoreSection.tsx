/**
 * @file TicketStoreSection.tsx
 * @description The Ticket store section (Ticket store plugin, websites and apps; its heading
 * and intro are the standard section title and subtitle): the passes
 * with their price and seats left, a quantity per pass, one form per ticket (name, the dance role
 * — always asked: Leader, Follower or RoleRotation —
 * optional email) and the buyer's details; "Pay" asks the site's own server for a Stripe
 * Checkout Session and mounts Stripe's EMBEDDED checkout right here (Stripe's iframe: card
 * details never reach the page, its scripts or the site's server): only Stripe's payment form,
 * styled here from the site's colours and font (Stripe's embedded payment page, painted by the
 * server, only when Stripe refuses the form). When Stripe completes the
 * payment in the page (or brings the buyer back with `?ticket_session=` after a bank
 * redirect), the section asks the server for the session and shows the ticket numbers; the
 * server sends them by email too. In the editor preview the form works but "Pay" is off.
 * Logic lives in src/lib/public/ticket-store.ts; strings in ui-strings-tickets.ts. Export-safe.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type SyntheticEvent } from "react";
import { Check, CheckCircle2, Lock, Minus, Plus, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { tt as t, ttf as tf, type TicketUiStringKey } from "@/lib/public/ui-strings-tickets";
import { cn } from "@/lib/utils";
import { readableTextOn } from "@/lib/public/color-contrast";
import {
  checkoutBody,
  fetchTicketAvailability,
  fetchTicketPromo,
  fetchTicketSession,
  formatTicketNumber,
  formatTicketPrice,
  holdersFor,
  isConnectedAccount,
  isPublishableKey,
  checkoutFormAppearance,
  consentHref,
  cssColorToHex,
  loadStripeJs,
  orderProblem,
  orderAmounts,
  ticketBookingFee,
  toBookingFee,
  promoDiscount,
  type TicketPromoQuote,
  returnedSessionId,
  startTicketCheckout,
  toTicketCurrency,
  toTicketMax,
  toTicketPasses,
  TICKET_DANCE_ROLES,
  type CheckoutUi,
  type EmbeddedCheckout,
  type StripeLike,
  type PaidTicket,
  type TicketBuyerDraft,
  type TicketConsentDraft,
  type TicketDanceRole,
  type TicketHolderDraft,
  type TicketOrderProblem,
} from "@/lib/public/ticket-store";

interface TicketStoreSectionProps {
  /** The section id: the store id server.js knows. */
  storeId: string;
  /** The stored `ticket_passes`, … read here so the parsing ships in this lazy chunk. */
  passes: unknown;
  currency: unknown;
  maxTickets: unknown;
  askHolderEmail: boolean;
  /** Boxes to tick before paying: the terms (`ticket_terms`) and "non-refundable, only
   *  transferable" (`ticket_non_refundable`), each linking to its page (https or a site path). */
  terms?: boolean;
  termsUrl?: unknown;
  nonRefundable?: boolean;
  nonRefundableUrl?: unknown;
  /** "Pass fees on to buyers" and its percent + fixed (cents) per paid ticket. */
  passFees?: unknown;
  feePercent?: unknown;
  feeFixed?: unknown;
  /** The site's Stripe publishable key and, with Stripe Connect, the connected account. */
  publishableKey: unknown;
  account: unknown;
  /** The section's ticket colour (`ticket_email_color`, #rrggbb): its icons and Pay button, as in the email. */
  color?: unknown;
  /** The fields of Stripe's payment form (`ticket_form_field_color`, #rrggbb); unset = automatic. */
  fieldColor?: unknown;
  isPreview?: boolean;
}

type Stage =
  | { kind: "order" }
  | { kind: "paying"; ui: CheckoutUi }
  | { kind: "done"; tickets: PaidTicket[]; emailSent: boolean }
  | { kind: "processing" };

const PROBLEM_KEY: Record<TicketOrderProblem, TicketUiStringKey | null> = {
  no_tickets: null,
  too_many: null,
  holder_name: "ticketsProblemHolderName",
  role: "ticketsProblemRole",
  holder_email: "ticketsProblemHolderEmail",
  buyer_name: "ticketsProblemBuyerName",
  buyer_email: "ticketsProblemBuyerEmail",
  terms: "ticketsProblemTerms",
  non_refundable: "ticketsProblemNonRefundable",
};

/**
 * A consent checkbox in the section's tones (a native one is a white square on dark sites): the
 * real input stays (keyboard, screen readers, the label's click), drawn over by its box and tick.
 */
function ConsentBox({ checked, invalid, onChange }: { checked: boolean; invalid: boolean; onChange: (checked: boolean) => void }) {
  return (
    <span className="relative mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center">
      <input
        type="checkbox"
        checked={checked}
        aria-invalid={invalid}
        onChange={(e) => { onChange(e.target.checked); }}
        className={cn(
          "peer h-full w-full cursor-pointer appearance-none rounded-[5px] border-[1.5px] bg-(--tk-field) transition-colors",
          "checked:border-(--tk-accent) checked:bg-(--tk-accent) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)",
          invalid ? "border-(--tk-alert)" : "border-(--tk-field-line)",
        )}
      />
      <Check aria-hidden strokeWidth={3.5} className="pointer-events-none absolute hidden h-3 w-3 text-(--background) peer-checked:block" />
    </span>
  );
}

/**
 * One consent box: the translated sentence with its linked words where `{link}` is. The link
 * opens in a new tab, so the order being filled in stays as it is.
 */
function ConsentText({ template, words, href }: { template: string; words: string; href: string | null }) {
  const [before = "", after = ""] = template.split("{link}");
  return (
    <span>
      {before}
      {href
        ? <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-(--tk-accent)" onClick={(e) => { e.stopPropagation(); }}>{words}</a>
        : words}
      {after}
    </span>
  );
}

/**
 * Tones that read on every colour preset (owner 2026-12-02: Sunset/Ocean looked off). Mixed from
 * the page's own text colour, so they keep the palette's hue but never fade out: secondary text
 * leans halfway to the text colour (Ocean's secondary teal on teal was 1.7:1), lines are the text
 * colour at low strength (the border token is ~1.2:1 on its card), alerts lean on the text colour.
 */
const TONES = {
  "--tk-muted": "color-mix(in oklab, var(--muted-foreground) 55%, var(--foreground))",
  "--tk-line": "color-mix(in oklab, var(--foreground) 20%, transparent)",
  "--tk-field-line": "color-mix(in oklab, var(--foreground) 58%, transparent)",
  "--tk-alert": "color-mix(in oklab, var(--destructive) 70%, var(--foreground))",
  "--tk-accent": "color-mix(in oklab, var(--primary) 70%, var(--foreground))",
  // Cards and fields: a see-through tint of the text colour, so they sit on whatever background
  // the section has (owner 2026-12-03: the theme's card colour stayed green on a red section).
  "--tk-card": "color-mix(in oklab, var(--foreground) 7%, transparent)",
  "--tk-field": "color-mix(in oklab, var(--foreground) 10%, transparent)",
} as CSSProperties;
/**
 * Stripe's payment form alone (no event name or total on top), in the page's colours and font:
 * resolved from `el`'s CSS (Stripe takes #rrggbb only). Completes in the page (the session turns
 * "complete") or, after a bank redirect, through the return URL like the embedded page.
 */
async function openCheckoutForm(stripe: StripeLike, clientSecret: string, el: HTMLElement | null, onComplete: () => void, fieldColor: string | null): Promise<EmbeddedCheckout> {
  if (!stripe.initCheckoutFormSdk) throw new Error("Stripe.js has no checkout form");
  const colors: { background: string | null; text: string; primary: string; danger: string } = { background: null, text: "", primary: "", danger: "" };
  let font = "";
  if (el && typeof getComputedStyle === "function") {
    const probe = document.createElement("span");
    probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none";
    el.appendChild(probe);
    const resolve = (value: string) => { probe.style.color = value; return getComputedStyle(probe).color; };
    colors.background = visibleBackground(el);
    colors.text = resolve("var(--foreground)");
    colors.primary = resolve("var(--primary)");
    colors.danger = resolve("var(--destructive)");
    font = getComputedStyle(el).fontFamily;
    probe.remove();
  }
  const { appearance, fonts } = checkoutFormAppearance(colors, font, fieldColor);
  const sdk = await stripe.initCheckoutFormSdk({ clientSecret, appearance, fonts });
  let done = false;
  sdk.on?.("change", (session) => {
    if (!done && session.status?.type === "complete") { done = true; onComplete(); }
  });
  const form = sdk.createForm();
  // The form's Pay button only asks: confirm the payment with what the buyer chose. A card is
  // paid right here (the session turns "complete" above); a bank or wallet that must leave the
  // page comes back through the return URL. The answer goes back to the form, which shows a
  // declined card itself.
  form.on?.("confirm", async (event) => {
    const loaded = await sdk.loadActions?.();
    if (loaded?.type !== "success" || !loaded.actions) return { type: "error", error: loaded?.error ?? { message: "unavailable" } };
    return loaded.actions.confirm({ formConfirmEvent: event, redirect: "if_required" });
  });
  return form;
}

/**
 * The colour really visible behind `el` on screen, or null when it is an image, a gradient or
 * unknown. Read from what the browser paints there (elementsFromPoint, in stacking order), not
 * from `el`'s ancestors: a section's photo is usually its own absolutely placed layer, so the
 * first solid ancestor is the page's colour UNDER the photo (green under a red photo). A few
 * points across the part of the card inside the window (a point off screen hits nothing); any
 * image among them = null; points where something covers the card are skipped.
 */
function visibleBackground(el: HTMLElement): string | null {
  if (typeof document.elementsFromPoint !== "function") return null;
  const box = el.getBoundingClientRect();
  const left = Math.max(box.left, 0);
  const top = Math.max(box.top, 0);
  const right = Math.min(box.right, window.innerWidth);
  const bottom = Math.min(box.bottom, window.innerHeight);
  if (right - left < 1 || bottom - top < 1) return null;
  let found: string | null = null;
  for (const [fx, fy] of [[0.5, 0.5], [0.08, 0.15], [0.92, 0.85]] as const) {
    const colour = paintedAt(left + (right - left) * fx, top + (bottom - top) * fy, el);
    if (colour === undefined) continue;
    if (colour === null) return null;
    found ??= colour;
  }
  return found;
}

/**
 * The first solid colour painted at (x, y) UNDER `el`: null for an image, a gradient or nothing;
 * undefined when `el` isn't hit there (something covers it, so its place in the stack is unknown).
 * Whatever is above `el` (a sticky header, a banner, a floating badge) never counts.
 */
function paintedAt(x: number, y: number, el: HTMLElement): string | null | undefined {
  let under = false;
  for (const node of document.elementsFromPoint(x, y)) {
    if (node === el || el.contains(node)) { under = true; continue; }
    if (!under) continue;
    if (node instanceof HTMLImageElement || node instanceof HTMLVideoElement || node instanceof HTMLCanvasElement || node instanceof SVGElement) return null;
    const style = getComputedStyle(node);
    if (style.backgroundImage && style.backgroundImage !== "none") return null;
    if (cssColorToHex(style.backgroundColor || "")) return style.backgroundColor;
  }
  return under ? null : undefined;
}

/** The section's ticket colour as #rrggbb (`#rgb` expanded, as the export reads it), or null. */
function ticketColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  return /^#[0-9a-f]{3}$/.test(v) ? "#" + v.slice(1).replace(/[0-9a-f]/g, "$&$&") : null;
}

// Options keep the page's own pair: a native dropdown list does not see the section behind it.
const field = "h-11 w-full rounded-md border border-(--tk-field-line) bg-(--tk-field) px-3 text-foreground [&_option]:bg-background [&_option]:text-foreground";

/** The dance role as the visitor reads it (stored in English). */
const ROLE_LABEL: Record<TicketDanceRole, TicketUiStringKey> = {
  Leader: "ticketsRoleLeader",
  Follower: "ticketsRoleFollower",
  "RoleRotation": "ticketsRoleRotation",
};

export default function TicketStoreSection(props: TicketStoreSectionProps) {
  const { storeId, askHolderEmail, isPreview = false } = props;
  const lang = usePublicLanguageCode();
  // The ticket colour, when chosen, is this section's primary: the Pay button, the ticket icons
  // and focus rings take it (the Pay text still picks a colour that reads on it).
  const color = ticketColor(props.color);
  const tones = useMemo(
    () => (color ? ({ ...TONES, "--primary": color, "--ring": color, "--tk-accent": color } as CSSProperties) : TONES),
    [color],
  );
  const passes = useMemo(() => toTicketPasses(props.passes), [props.passes]);
  const currency = toTicketCurrency(props.currency);
  const max = toTicketMax(props.maxTickets);
  const bookingFee = toBookingFee(props.passFees, props.feePercent, props.feeFixed);
  const pageKey = isPublishableKey(props.publishableKey) ? props.publishableKey : null;
  const [serverKey, setServerKey] = useState<string | null>(null);
  const account = isConnectedAccount(props.account) ? props.account : undefined;
  // With Stripe Connect the key is the platform's, one for every site: the site's server serves
  // it from Railway (STRIPE_PUBLISHABLE_KEY) and it wins over anything left on the page. With
  // the organizer's own Stripe the page's key wins, the server's being the fallback.
  const publishableKey = account ? serverKey ?? pageKey : pageKey ?? serverKey;

  const [left, setLeft] = useState<Record<string, number | null>>({});
  const [ready, setReady] = useState<boolean | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [holders, setHolders] = useState<TicketHolderDraft[]>([]);
  const [buyer, setBuyer] = useState<TicketBuyerDraft>({ name: "", email: "" });
  const asked: TicketConsentDraft = useMemo(() => ({ terms: props.terms === true, nonRefundable: props.nonRefundable === true }), [props.terms, props.nonRefundable]);
  const [accepted, setAccepted] = useState<TicketConsentDraft>({ terms: false, nonRefundable: false });
  const [showProblems, setShowProblems] = useState(false);
  const [message, setMessage] = useState("");
  // A promo code: typed, then checked with the site's server (checkout applies it again).
  const [promoInput, setPromoInput] = useState("");
  const [promo, setPromo] = useState<TicketPromoQuote | null>(null);
  const [promoNote, setPromoNote] = useState<TicketUiStringKey | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  // The promo box shows only when the site's server has a live code (an applied code keeps it);
  // the editor preview always shows it so its look can be styled.
  const [promoLive, setPromoLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<Stage>({ kind: "order" });
  const checkoutRef = useRef<EmbeddedCheckout | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [checkoutTick, setCheckoutTick] = useState(0);
  const price = useCallback((cents: number) => formatTicketPrice(cents, currency, lang), [currency, lang]);

  const refreshAvailability = useCallback(async () => {
    if (isPreview) return;
    const a = await fetchTicketAvailability(storeId);
    if (!a) return;
    setReady(a.ready);
    setServerKey(a.publishableKey);
    setLeft(a.passes);
    setPromoLive(a.promo);
  }, [isPreview, storeId]);

  useEffect(() => { void refreshAvailability(); }, [refreshAvailability]);

  const showSession = useCallback(async (sessionId: string) => {
    // The server fulfils the paid session on this call; a webhook may still be on its way.
    for (let attempt = 0; attempt < 4; attempt++) {
      const s = await fetchTicketSession(storeId, sessionId);
      if (s.status === "paid" || s.status === "refunded") {
        setStage({ kind: "done", tickets: s.tickets, emailSent: s.emailSent });
        return;
      }
      if (s.status === "not_found") return;
      if (s.status === "expired") { setMessage(t("ticketsExpired", lang)); return; }
      if (s.status !== "processing" && s.status !== "error") break;
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    setStage({ kind: "processing" });
  }, [lang, storeId]);

  // Back from an off-page payment method (a bank redirect): the session id is in the URL.
  useEffect(() => {
    if (isPreview || typeof window === "undefined") return;
    const sessionId = returnedSessionId(window.location.search);
    if (sessionId) void showSession(sessionId);
  }, [isPreview, showSession]);

  useEffect(() => () => { checkoutRef.current?.destroy?.(); }, []);

  // Mount Stripe's checkout once its box is on screen (after the "paying" render). A mount that
  // throws drops that checkout and brings the buyer back to the order with the payment error.
  useEffect(() => {
    if (stage.kind === "paying" && checkoutTick > 0 && checkoutRef.current && mountRef.current) {
      try {
        checkoutRef.current.mount(mountRef.current);
      } catch {
        try { checkoutRef.current.destroy?.(); } catch { /* already broken */ }
        checkoutRef.current = null;
        setStage({ kind: "order" });
        setMessage(t("ticketsError", lang));
      }
    }
  }, [stage.kind, checkoutTick, lang]);

  const setQuantity = (passId: string, next: number) => {
    const others = Object.entries(quantities).reduce((sum, [id, n]) => (id === passId ? sum : sum + n), 0);
    const seats = left[passId];
    const capped = Math.max(0, Math.min(next, max - others, typeof seats === "number" ? seats : Infinity));
    const q = { ...quantities, [passId]: capped };
    setQuantities(q);
    setHolders((prev) => holdersFor(q, passes, prev));
    setMessage("");
  };

  const updateHolder = (index: number, patch: Partial<TicketHolderDraft>) => {
    setHolders((prev) => prev.map((h, i) => (i === index ? { ...h, ...patch } : h)));
  };

  // A ticket holder's own email only with 2+ tickets: a single ticket is the buyer's, already
  // emailed to them. One left after removing others drops any email typed for it earlier.
  const holderEmails = askHolderEmail && holders.length >= 2;
  const orderHolders = holderEmails ? holders : holders.map((h) => (h.email ? { ...h, email: "" } : h));
  const problem = orderProblem(buyer, orderHolders, { askHolderEmail: holderEmails, max, asked, accepted });
  const consentProblem = showProblems && (problem === "terms" || problem === "non_refundable");
  const problemKey = problem ? PROBLEM_KEY[problem] : null;
  const amounts = orderAmounts(holders, passes, bookingFee, promo);
  const total = amounts.total;
  const count = holders.length;
  // The Pay button's text: the theme's button text while it reads on the button colour, else the
  // palette's colour that does (Sunset/Bold: white on orange/red was 2.8:1).
  const payRef = useRef<HTMLButtonElement | null>(null);
  const [payText, setPayText] = useState<string | null>(null);
  const hasPay = stage.kind === "order" && count > 0;
  useLayoutEffect(() => {
    const el = payRef.current;
    if (!hasPay || !el || typeof getComputedStyle !== "function") return;
    const check = () => {
      // Read the colours on a plain probe, not the button: its `transition-all` makes the
      // button report the old colour for a while after a change.
      const probe = document.createElement("span");
      probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none";
      el.appendChild(probe);
      const resolve = (value: string) => { probe.style.color = value; return getComputedStyle(probe).color; };
      const fill = resolve("var(--primary)");
      const preferred = resolve("var(--primary-foreground)");
      const palette = [resolve("var(--foreground)"), resolve("var(--background)")];
      probe.remove();
      const next = readableTextOn(fill, preferred, palette);
      setPayText(next && next !== preferred ? next : null);
    };
    check();
    // Published sites keep their colours (one more look once styles settle); the editor preview
    // swaps them live when a preset is applied, so keep looking there.
    const frame = requestAnimationFrame(check);
    const timer = isPreview ? setInterval(check, 1000) : undefined;
    return () => { cancelAnimationFrame(frame); clearInterval(timer); };
  }, [hasPay, isPreview, color]);

  const applyPromo = async () => {
    const code = promoInput.trim();
    if (!code || isPreview) return;
    setPromoBusy(true);
    const quote = await fetchTicketPromo(storeId, code);
    setPromoBusy(false);
    setPromo(quote);
    // A code that lowers none of the chosen tickets: say it is for other passes.
    const helps = quote && holders.some((h) => promoDiscount(quote, h.pass, passes.find((p) => p.id === h.pass)?.price ?? 0) > 0);
    setPromoNote(!quote ? "ticketsPromoUnknown" : holders.length && !helps ? "ticketsPromoOtherPasses" : null);
  };

  const pay = async (event: SyntheticEvent) => {
    event.preventDefault();
    setShowProblems(true);
    if (problem || isPreview || !publishableKey) return;
    setBusy(true);
    setMessage("");
    const result = await startTicketCheckout(storeId, checkoutBody(buyer, orderHolders, window.location.pathname, lang, promo?.code, accepted));
    if (!result.ok) {
      setBusy(false);
      if (result.error === "unknown_promo") {
        // Ended or used up since it was applied: the order goes back to full price.
        setPromo(null);
        setPromoNote("ticketsPromoUnknown");
      } else if (result.error === "sold_out") {
        setMessage(t("ticketsSoldOutNow", lang));
        await refreshAvailability();
      } else {
        // The server asks for a box this page didn't show (a newer publish): say which.
        const key: TicketUiStringKey = result.error === "terms" ? "ticketsProblemTerms"
          : result.error === "non_refundable" ? "ticketsProblemNonRefundable"
          : result.error === "rate_limited" ? "ticketsTooMany" : result.error === "not_configured" ? "ticketsNotOpen" : "ticketsError";
        setMessage(t(key, lang));
      }
      return;
    }
    try {
      const Stripe = await loadStripeJs();
      const stripe = Stripe(publishableKey, account ? { stripeAccount: account } : undefined);
      const secret = result.clientSecret;
      const complete = () => {
        const sessionId = secret.slice(0, secret.indexOf("_secret_"));
        checkoutRef.current?.destroy?.();
        checkoutRef.current = null;
        void showSession(sessionId);
      };
      const checkout = result.ui === "form"
        ? await openCheckoutForm(stripe, secret, payRef.current?.parentElement ?? null, complete, ticketColor(props.fieldColor))
        : await stripe.createEmbeddedCheckoutPage({ fetchClientSecret: () => Promise.resolve(secret), onComplete: complete });
      setStage({ kind: "paying", ui: result.ui });
      checkoutRef.current = checkout;
      setCheckoutTick((n) => n + 1);
    } catch {
      setStage({ kind: "order" });
      setMessage(t("ticketsError", lang));
    } finally {
      setBusy(false);
    }
  };

  const backToOrder = () => {
    checkoutRef.current?.destroy?.();
    checkoutRef.current = null;
    setStage({ kind: "order" });
  };

  if (stage.kind === "done" || stage.kind === "processing") {
    return (
      <div className="mx-auto w-full max-w-2xl text-left" style={tones}>
        <div className="rounded-2xl border border-(--tk-line) bg-(--tk-card) p-5 text-foreground" role="status">
          <p className="flex items-center gap-2 text-lg font-bold">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-(--tk-accent)" aria-hidden />
            {stage.kind === "done" ? t("ticketsThanks", lang) : t("ticketsProcessing", lang)}
          </p>
          {stage.kind === "done" && (
            <>
              <p className="mt-1 text-(--tk-muted)">{t(stage.emailSent ? "ticketsEmailSent" : "ticketsEmailLater", lang)}</p>
              <h3 className="mt-5 text-sm font-semibold uppercase tracking-widest text-(--tk-muted)">{t("ticketsYourTickets", lang)}</h3>
              <ul className="mt-2 space-y-2">
                {stage.tickets.map((ticket) => (
                  <li key={ticket.number} className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-(--tk-line) px-4 py-3">
                    <span>
                      <span className="block font-semibold">{ticket.name}</span>
                      <span className="text-sm text-(--tk-muted)">{[ticket.pass, ticket.role].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="font-mono text-lg tracking-widest">{formatTicketNumber(ticket.number)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <Button type="button" variant="outline" className="mt-5 min-h-11" onClick={() => {
            setStage({ kind: "order" });
            setQuantities({});
            setHolders([]);
            setShowProblems(false);
            if (typeof window !== "undefined" && returnedSessionId(window.location.search)) {
              window.history.replaceState(null, "", window.location.pathname + window.location.hash);
            }
            void refreshAvailability();
          }}>
            {t("ticketsBuyMore", lang)}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl text-left" style={tones}>
      {stage.kind === "paying" ? (
        <div>
          <button type="button" onClick={backToOrder} className="mb-3 py-1 text-sm font-medium text-(--tk-accent) underline underline-offset-2">← {t("ticketsBack", lang)}</button>
          {stage.ui === "form" ? (
            // Only Stripe's payment form (it shows "Total due" above its Pay button), on the section's card.
            <div className="rounded-2xl border border-(--tk-line) bg-(--tk-card) p-4 text-foreground">
              <div ref={mountRef} className="min-h-[360px]" aria-label={t("ticketsLoadingPayment", lang)} />
            </div>
          ) : (
            // Stripe's payment page: only when Stripe refused the form (server.js paints it white).
            <div ref={mountRef} className="min-h-[420px] overflow-hidden rounded-2xl bg-white" aria-label={t("ticketsLoadingPayment", lang)} />
          )}
        </div>
      ) : passes.length === 0 ? (
        <p className="text-(--tk-muted)">{t("ticketsNoPasses", lang)}</p>
      ) : (
        <form className="space-y-6" onSubmit={(e) => { void pay(e); }} noValidate>
          <ul className="space-y-3">
            {passes.map((pass) => {
              const seats = left[pass.id];
              const soldOut = pass.soldOut || seats === 0;
              const q = quantities[pass.id] ?? 0;
              return (
                <li key={pass.id} className={cn("flex items-center gap-4 rounded-2xl border border-(--tk-line) bg-(--tk-card) p-4 text-foreground", soldOut && "opacity-60")}>
                  <Ticket className="h-6 w-6 shrink-0 text-(--tk-accent)" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{pass.name}</p>
                    {pass.description && <p className="text-sm text-(--tk-muted)">{pass.description}</p>}
                    <p className="mt-1 font-bold">
                      {price(pass.price)}
                      {ticketBookingFee(pass.price, bookingFee) > 0 && (
                        <span className="ml-2 text-sm font-medium text-(--tk-muted)">
                          {tf("ticketsPlusFee", lang, { fee: price(ticketBookingFee(pass.price, bookingFee)) })}
                        </span>
                      )}
                      {soldOut
                        ? <span className="ml-2 text-sm font-semibold text-(--tk-alert)">{t("ticketsSoldOut", lang)}</span>
                        : typeof seats === "number" && seats <= 20
                          ? <span className="ml-2 text-sm font-medium text-(--tk-muted)">{tf("ticketsLeft", lang, { count: seats })}</span>
                          : null}
                    </p>
                  </div>
                  {!soldOut && (
                    <div className="flex items-center gap-2" role="group" aria-label={tf("ticketsQuantity", lang, { pass: pass.name })}>
                      <button type="button" disabled={q === 0} onClick={() => { setQuantity(pass.id, q - 1); }}
                        aria-label={tf("ticketsRemoveOne", lang, { pass: pass.name })}
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-(--tk-field-line) disabled:opacity-40">
                        <Minus className="h-4 w-4" aria-hidden />
                      </button>
                      <span className="w-6 text-center text-lg font-bold tabular-nums" aria-live="polite">{q}</span>
                      <button type="button" disabled={count >= max || (typeof seats === "number" && q >= seats)} onClick={() => { setQuantity(pass.id, q + 1); }}
                        aria-label={tf("ticketsAddOne", lang, { pass: pass.name })}
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-(--tk-field-line) disabled:opacity-40">
                        <Plus className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {/* Only once the buyer reaches the limit: it explains why "+" stopped working. */}
          {count >= max && <p className="text-sm text-(--tk-muted)" role="status">{tf("ticketsMax", lang, { max })}</p>}

          {count > 0 && (
            <>
              {/* The buyer first (owner 2026-12-04): who pays and gets the tickets, then who comes. */}
              <fieldset className="space-y-3">
                <legend className="text-lg font-bold">{t("ticketsBuyer", lang)}</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor={`ticket-${storeId}-buyer-name`} className="mb-1.5 block text-sm font-semibold">{t("ticketsBuyerName", lang)}</label>
                    <input id={`ticket-${storeId}-buyer-name`} className={field} autoComplete="name" value={buyer.name}
                      aria-invalid={showProblems && !buyer.name.trim()}
                      onChange={(e) => { setBuyer({ ...buyer, name: e.target.value }); }} />
                  </div>
                  <div>
                    <label htmlFor={`ticket-${storeId}-buyer-email`} className="mb-1.5 block text-sm font-semibold">{t("ticketsBuyerEmail", lang)}</label>
                    <input id={`ticket-${storeId}-buyer-email`} type="email" className={field} autoComplete="email" value={buyer.email}
                      aria-invalid={showProblems && problem === "buyer_email"}
                      onChange={(e) => { setBuyer({ ...buyer, email: e.target.value }); }} />
                  </div>
                </div>
              </fieldset>

              <fieldset className="space-y-4">
                <legend className="text-lg font-bold">{t("ticketsWho", lang)}</legend>
                {holders.map((holder, index) => {
                  const pass = passes.find((p) => p.id === holder.pass);
                  const id = `ticket-${storeId}-${String(index)}`;
                  return (
                    <div key={id} className="rounded-2xl border border-(--tk-line) p-4">
                      <p className="mb-3 text-sm font-semibold uppercase tracking-widest text-(--tk-muted)">
                        {tf("ticketsTicketN", lang, { n: index + 1, pass: pass?.name ?? "" })}
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor={`${id}-name`} className="mb-1.5 block text-sm font-semibold">{t("ticketsName", lang)}</label>
                          <input id={`${id}-name`} className={field} autoComplete={index === 0 ? "name" : "off"} value={holder.name}
                            aria-invalid={showProblems && !holder.name.trim()}
                            onChange={(e) => { updateHolder(index, { name: e.target.value }); }} />
                        </div>
                        <div>
                          <label htmlFor={`${id}-role`} className="mb-1.5 block text-sm font-semibold">{t("ticketsRole", lang)}</label>
                          <select id={`${id}-role`} className={field} value={holder.role} required
                            aria-invalid={showProblems && !(TICKET_DANCE_ROLES as readonly string[]).includes(holder.role)}
                            onChange={(e) => { updateHolder(index, { role: e.target.value }); }}>
                            <option value="" disabled>{t("ticketsChooseRole", lang)}</option>
                            {TICKET_DANCE_ROLES.map((role) => <option key={role} value={role}>{t(ROLE_LABEL[role], lang)}</option>)}
                          </select>
                        </div>
                        {holderEmails && (
                          <div className="sm:col-span-2">
                            <label htmlFor={`${id}-email`} className="mb-1.5 block text-sm font-semibold">{t("ticketsHolderEmail", lang)}</label>
                            <input id={`${id}-email`} type="email" className={field} autoComplete="off" value={holder.email}
                              onChange={(e) => { updateHolder(index, { email: e.target.value }); }} />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </fieldset>

              {(asked.terms || asked.nonRefundable) && (
                // Right above the total and Pay: nobody reaches the payment without seeing them.
                <div
                  className={cn(
                    "grid gap-2.5 rounded-2xl border bg-(--tk-card) px-4 py-3.5 text-sm text-(--tk-muted) transition-colors",
                    consentProblem ? "border-(--tk-alert) motion-safe:animate-[pulse_0.6s_ease-in-out_2]" : "border-(--tk-line)",
                  )}
                >
                  {asked.terms && (
                    <label className={cn("flex cursor-pointer items-start gap-2.5", accepted.terms && "text-foreground", consentProblem && !accepted.terms && "text-(--tk-alert)")}>
                      <ConsentBox checked={accepted.terms} invalid={consentProblem && !accepted.terms}
                        onChange={(checked) => { setAccepted({ ...accepted, terms: checked }); }} />
                      <ConsentText template={t("ticketsAcceptTerms", lang)} words={t("ticketsTermsLink", lang)} href={consentHref(props.termsUrl)} />
                    </label>
                  )}
                  {asked.nonRefundable && (
                    <label className={cn("flex cursor-pointer items-start gap-2.5", accepted.nonRefundable && "text-foreground", consentProblem && !accepted.nonRefundable && "text-(--tk-alert)")}>
                      <ConsentBox checked={accepted.nonRefundable} invalid={consentProblem && !accepted.nonRefundable}
                        onChange={(checked) => { setAccepted({ ...accepted, nonRefundable: checked }); }} />
                      <ConsentText template={t("ticketsNonRefundable", lang)} words={t("ticketsTransferableLink", lang)} href={consentHref(props.nonRefundableUrl)} />
                    </label>
                  )}
                </div>
              )}

              <div className="rounded-2xl border border-(--tk-line) bg-(--tk-card) p-4 text-foreground">
                {(isPreview || promoLive || promo || promoNote) && (
                  <div className="mb-3">
                    <label htmlFor={`ticket-${storeId}-promo`} className="mb-1.5 block text-sm font-semibold">{t("ticketsPromoCode", lang)}</label>
                    {promo ? (
                      <p className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-mono font-semibold tracking-wide">{promo.code}</span>
                        <button type="button" className="py-1 text-sm font-medium text-(--tk-accent) underline underline-offset-2"
                          onClick={() => { setPromo(null); setPromoInput(""); setPromoNote(null); }}>
                          {t("ticketsPromoRemove", lang)}
                        </button>
                      </p>
                    ) : (
                      <div className="flex gap-2">
                        <input id={`ticket-${storeId}-promo`} className={field + " uppercase"} autoComplete="off" value={promoInput} maxLength={32}
                          onChange={(e) => { setPromoInput(e.target.value.replace(/\s/g, "")); setPromoNote(null); }}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void applyPromo(); } }} />
                        <button type="button" disabled={!promoInput.trim() || promoBusy || isPreview}
                          className="h-11 shrink-0 rounded-md border border-(--tk-field-line) px-4 text-sm font-semibold disabled:opacity-40"
                          onClick={() => { void applyPromo(); }}>
                          {t("ticketsPromoApply", lang)}
                        </button>
                      </div>
                    )}
                    {promoNote && <p className="mt-1.5 text-sm font-medium text-(--tk-alert)" role="status">{t(promoNote, lang)}</p>}
                  </div>
                )}
                {(amounts.fees > 0 || amounts.discount > 0) && (
                  <p className="flex items-baseline justify-between text-sm text-(--tk-muted)">
                    <span>{t("ticketsSubtotal", lang)}</span>
                    <span>{price(amounts.tickets + amounts.discount)}</span>
                  </p>
                )}
                {amounts.discount > 0 && (
                  <p className="flex items-baseline justify-between text-sm text-(--tk-muted)">
                    <span>{tf("ticketsDiscount", lang, { code: promo?.code ?? "" })}</span>
                    <span>−{price(amounts.discount)}</span>
                  </p>
                )}
                {amounts.fees > 0 && (
                  <p className="mb-1 flex items-baseline justify-between text-sm text-(--tk-muted)">
                    <span>{t("ticketsBookingFee", lang)}</span>
                    <span>{price(amounts.fees)}</span>
                  </p>
                )}
                <p className="flex items-baseline justify-between text-lg">
                  <span className="font-semibold">{t("ticketsTotal", lang)}</span>
                  <span className="font-bold">{price(total)}</span>
                </p>
                {showProblems && problemKey && (
                  <p className="mt-2 text-sm font-medium text-(--tk-alert)" role="alert">{t(problemKey, lang)}</p>
                )}
                <Button ref={payRef} type="submit" style={payText ? { color: payText } : undefined} disabled={busy || isPreview || ready === false || !publishableKey} className="mt-3 min-h-12 w-full text-base font-bold">
                  {busy ? t("ticketsLoadingPayment", lang) : tf("ticketsPay", lang, { total: price(total) })}
                </Button>
                <p className="mt-2 flex items-center gap-1.5 text-sm text-(--tk-muted)">
                  <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  {isPreview ? t("ticketsPreview", lang) : ready === false || !publishableKey ? t("ticketsNotOpen", lang) : t("ticketsSecure", lang)}
                </p>
              </div>
            </>
          )}
        </form>
      )}
      {message && <p className="mt-4 text-sm font-medium text-(--tk-alert)" role="alert">{message}</p>}
    </div>
  );
}
