import { render, screen, waitFor, within } from "@testing-library/react";
import { chooseThemedOption } from "@/test/themed-select";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TicketStoreSection from "../TicketStoreSection";

const PASSES = [
  { id: "full", name: "Full pass", price: 15000, capacity: 100 },
  { id: "party", name: "Party pass", price: 4000, description: "Saturday night" },
  { id: "vip", name: "VIP", price: 30000, sold_out: true },
];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

interface Calls { checkout: unknown[]; session: string[] }

/** The site's server: availability, checkout and session answers. */
function fakeServer(options: { checkout?: Response; left?: Record<string, number | null>; session?: unknown; publishableKey?: string; promos?: Record<string, unknown>; livePromo?: boolean } = {}): Calls {
  const calls: Calls = { checkout: [], session: [] };
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    if (url.endsWith("/availability")) return Promise.resolve(json({
      ready: true, passes: options.left ?? { full: 2 }, publishableKey: options.publishableKey, promo: options.livePromo ?? Boolean(options.promos),
    }));
    if (url.includes("/promo?code=")) {
      const code = decodeURIComponent(url.split("code=")[1] ?? "").toUpperCase();
      const promo = options.promos?.[code];
      return Promise.resolve(promo ? json(promo) : json({ error: "unknown_promo" }, 404));
    }
    if (url.endsWith("/checkout")) {
      calls.checkout.push(JSON.parse(typeof init?.body === "string" ? init.body : "{}"));
      return Promise.resolve(options.checkout ?? json({ clientSecret: "cs_test_abc_secret_xyz" }));
    }
    if (url.includes("/session?id=")) {
      calls.session.push(url);
      return Promise.resolve(json(options.session ?? {
        status: "paid", emailSent: true,
        tickets: [{ number: "K7QX3-M9AB2", name: "Bea Buyer", pass: "Full pass", role: "Follower", status: "valid" }],
      }));
    }
    return Promise.resolve(json({}, 404));
  }));
  return calls;
}

/** Stripe.js on the page: records what the section asks of it. */
function fakeStripe() {
  const mount = vi.fn();
  const destroy = vi.fn();
  let onComplete: (() => void) | undefined;
  let secret: Promise<string> | undefined;
  const factory = vi.fn(() => ({
    createEmbeddedCheckoutPage: vi.fn((opts: { fetchClientSecret: () => Promise<string>; onComplete?: () => void }) => {
      onComplete = opts.onComplete;
      secret = opts.fetchClientSecret();
      return Promise.resolve({ mount, destroy });
    }),
  }));
  (window as unknown as { Stripe?: unknown }).Stripe = factory;
  return { factory, mount, destroy, complete: () => onComplete?.(), secret: () => secret };
}

function renderStore(props: Partial<Parameters<typeof TicketStoreSection>[0]> = {}) {
  return render(
    <TicketStoreSection
      storeId="sec-1"
      passes={PASSES}
      currency="eur"
      maxTickets={4}
      askHolderEmail
      publishableKey="pk_test_51Habc123XYZ"
      account={undefined}
      {...props}
    />,
  );
}

/** One Full pass with its holder and the buyer filled in (holder email not asked). */
async function fillOneTicket() {
  await userEvent.click(await screen.findByRole("button", { name: "Add one Full pass" }));
  await userEvent.type(screen.getByLabelText("Full name"), "Bea Buyer");
  await chooseThemedOption(userEvent, screen.getByLabelText("Dance role"), "Follower");
  await userEvent.type(screen.getByLabelText("Your name"), "Bea Buyer");
  await userEvent.type(screen.getByLabelText("Email for your tickets"), "bea@fest.test");
}

beforeEach(() => {
  window.history.replaceState(null, "", "/tickets");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (window as unknown as { Stripe?: unknown }).Stripe;
});

describe("TicketStoreSection", () => {
  it("lists the passes with price, seats left and sold out", async () => {
    fakeServer();
    renderStore();
    expect(screen.getByText("Full pass")).toBeInTheDocument();
    expect(screen.getByText("€150.00")).toBeInTheDocument();
    expect(screen.getByText("Saturday night")).toBeInTheDocument();
    expect(screen.getByText("Sold out")).toBeInTheDocument();
    expect(await screen.findByText("2 left")).toBeInTheDocument();
    // Never more than the seats left.
    await userEvent.click(screen.getByRole("button", { name: "Add one Full pass" }));
    await userEvent.click(screen.getByRole("button", { name: "Add one Full pass" }));
    expect(screen.getByRole("button", { name: "Add one Full pass" })).toBeDisabled();
  });

  it("says the per-order limit only once the buyer reaches it", async () => {
    fakeServer({ left: { full: null } });
    renderStore({ maxTickets: 2 });
    await screen.findByText("Full pass");
    expect(screen.queryByText("Up to 2 tickets per order")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add one Full pass" }));
    expect(screen.queryByText("Up to 2 tickets per order")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add one Party pass" }));
    expect(screen.getByText("Up to 2 tickets per order")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add one Full pass" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Remove one Party pass" }));
    expect(screen.queryByText("Up to 2 tickets per order")).not.toBeInTheDocument();
  });

  it("asks each holder's own email only with two tickets or more, and never sends a hidden one", async () => {
    const calls = fakeServer({ left: { full: null } });
    fakeStripe();
    renderStore();
    const label = "Their email (optional, they get this ticket too)";
    await userEvent.click(screen.getByRole("button", { name: "Add one Full pass" }));
    expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add one Party pass" }));
    expect(screen.getAllByLabelText(label)).toHaveLength(2);
    await userEvent.type(screen.getAllByLabelText(label)[0]!, "typed@fest.test");
    await userEvent.click(screen.getByRole("button", { name: "Remove one Party pass" }));
    expect(screen.queryByLabelText(label)).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Full name"), "Bea Buyer");
    await chooseThemedOption(userEvent, screen.getByLabelText("Dance role"), "Follower");
    await userEvent.type(screen.getByLabelText("Your name"), "Bea Buyer");
    await userEvent.type(screen.getByLabelText("Email for your tickets"), "bea@fest.test");
    await userEvent.click(screen.getByRole("button", { name: "Pay €150.00" }));
    await waitFor(() => { expect(calls.checkout).toHaveLength(1); });
    expect(JSON.stringify(calls.checkout[0])).not.toContain("typed@fest.test");
  });

  it("gives its icons and Pay button the chosen ticket colour; the theme's without one", async () => {
    fakeServer();
    const { container, unmount } = renderStore({ color: "#e11d48" });
    const box = container.querySelector<HTMLElement>("[style*='--tk-accent']");
    expect(box?.style.getPropertyValue("--primary")).toBe("#e11d48");
    expect(box?.style.getPropertyValue("--tk-accent")).toBe("#e11d48");
    await screen.findByText("2 left");
    unmount();
    const plain = renderStore({ color: "red; x" }).container.querySelector<HTMLElement>("[style*='--tk-accent']");
    expect(plain?.style.getPropertyValue("--primary")).toBe("");
    await screen.findByText("2 left");
    unmount();
  });

  it("reads a shorthand ticket colour (#rgb) as the export does", async () => {
    fakeServer();
    const box = renderStore({ color: "#0A8" }).container.querySelector<HTMLElement>("[style*='--tk-accent']");
    expect(box?.style.getPropertyValue("--primary")).toBe("#00aa88");
    await screen.findByText("2 left");
  });

  it("shows no promo code box when the site's server has no live code", async () => {
    fakeServer({ livePromo: false });
    renderStore();
    await screen.findByText("2 left");
    await userEvent.click(screen.getByRole("button", { name: "Add one Full pass" }));
    expect(screen.queryByLabelText("Promo code")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apply" })).not.toBeInTheDocument();
  });

  it("applies a promo code: the discount on its passes before paying, sent with the order", async () => {
    const calls = fakeServer({ promos: { SUMMER: { code: "SUMMER", amount: 2000, passes: ["full"] } } });
    fakeStripe();
    renderStore();
    await screen.findByText("2 left");
    await userEvent.click(screen.getByRole("button", { name: "Add one Full pass" }));
    await userEvent.click(screen.getByRole("button", { name: "Add one Party pass" }));
    // A wrong code says so and changes nothing.
    await userEvent.type(screen.getByLabelText("Promo code"), "nope");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText(/This code doesn't work/)).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Promo code"));
    await userEvent.type(screen.getByLabelText("Promo code"), "summer");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("Discount (SUMMER)")).toBeInTheDocument();
    expect(screen.getByText("−€20.00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pay €170.00" })).toBeInTheDocument();
    // Removing it goes back to full price; applying it again brings the discount back.
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.queryByText("Discount (SUMMER)")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pay €190.00" })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Promo code"), "SUMMER");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("Discount (SUMMER)")).toBeInTheDocument();

    await userEvent.type(screen.getAllByLabelText("Full name")[0]!, "Bea Buyer");
    await userEvent.type(screen.getAllByLabelText("Full name")[1]!, "Fred Friend");
    await chooseThemedOption(userEvent, screen.getAllByLabelText("Dance role")[0]!, "Follower");
    await chooseThemedOption(userEvent, screen.getAllByLabelText("Dance role")[1]!, "Leader");
    await userEvent.type(screen.getByLabelText("Your name"), "Bea Buyer");
    await userEvent.type(screen.getByLabelText("Email for your tickets"), "bea@fest.test");
    await userEvent.click(screen.getByRole("button", { name: "Pay €170.00" }));
    await waitFor(() => { expect(calls.checkout).toHaveLength(1); });
    expect(calls.checkout[0]).toMatchObject({ promo: "SUMMER" });
  });

  it("asks a name and role per ticket, then pays in Stripe's embedded checkout and shows the tickets", async () => {
    const calls = fakeServer();
    const stripe = fakeStripe();
    renderStore();
    await userEvent.click(screen.getByRole("button", { name: "Add one Full pass" }));
    await userEvent.click(screen.getByRole("button", { name: "Add one Party pass" }));
    expect(screen.getByText("Ticket 1 · Full pass")).toBeInTheDocument();
    expect(screen.getByText("Ticket 2 · Party pass")).toBeInTheDocument();

    // The buyer's details come first on the form, then who's coming.
    const legends = [...document.querySelectorAll("legend")].map((l) => l.textContent);
    expect(legends.indexOf("Your details")).toBeLessThan(legends.indexOf("Who's coming?"));
    // Nothing goes out until the buyer and every ticket are filled in, in the form's order.
    await userEvent.click(screen.getByRole("button", { name: "Pay €190.00" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your name.");
    await userEvent.type(screen.getByLabelText("Your name"), "Bea Buyer");
    await userEvent.type(screen.getByLabelText("Email for your tickets"), "bea@fest.test");
    await userEvent.click(screen.getByRole("button", { name: "Pay €190.00" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a name for every ticket.");
    expect(calls.checkout).toEqual([]);

    const names = screen.getAllByLabelText("Full name");
    await userEvent.type(names[0]!, "Bea Buyer");
    await userEvent.type(names[1]!, "Fred Friend");
    const roles = screen.getAllByLabelText("Dance role");
    await chooseThemedOption(userEvent, roles[0]!, "Follower");
    await chooseThemedOption(userEvent, roles[1]!, "Leader");
    await userEvent.type(screen.getAllByLabelText("Their email (optional, they get this ticket too)")[1]!, "fred@fest.test");
    await userEvent.click(screen.getByRole("button", { name: "Pay €190.00" }));

    await waitFor(() => { expect(stripe.mount).toHaveBeenCalled(); });
    expect(calls.checkout).toEqual([{
      buyer: { name: "Bea Buyer", email: "bea@fest.test" },
      tickets: [
        { pass: "full", name: "Bea Buyer", role: "Follower", email: "" },
        { pass: "party", name: "Fred Friend", role: "Leader", email: "fred@fest.test" },
      ],
      returnPath: "/tickets",
      language: "en",
    }]);
    expect(stripe.factory).toHaveBeenCalledWith("pk_test_51Habc123XYZ", undefined);
    await expect(stripe.secret()).resolves.toBe("cs_test_abc_secret_xyz");

    stripe.complete();
    expect(await screen.findByText("Thank you! Your payment is confirmed.")).toBeInTheDocument();
    expect(screen.getByText("K7QX3-M9AB2")).toBeInTheDocument();
    expect(calls.session[0]).toContain("/api/v1/tickets/sec-1/session?id=cs_test_abc");
  });

  it("opens only Stripe's payment form with the site's colours and font; completes on that session", async () => {
    const calls = fakeServer({ checkout: json({ clientSecret: "cs_test_form1_secret_xyz", ui: "form" }) });
    // The page's resolved theme (jsdom has no cascade): what the section reads for Stripe.
    const palette: Record<string, string> = {
      // The theme's background (green) is NOT what the buyer sees behind a section with its own photo.
      "var(--background)": "rgb(12, 40, 16)",
      "var(--foreground)": "rgb(250, 250, 250)",
      "var(--primary)": "oklch(0.7 0.15 85)",
      "var(--destructive)": "rgb(239, 67, 67)",
    };
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => {
      const style = real(el, pseudo);
      const color = palette[(el as HTMLElement).style.color];
      return new Proxy(style, {
        get(target, key) {
          if (key === "color" && color) return color;
          if (key === "fontFamily") return '"Lato", system-ui, sans-serif';
          const value: unknown = Reflect.get(target, key);
          return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(target) : value;
        },
      });
    });
    const mount = vi.fn();
    let change: ((session: { status?: { type?: string } }) => void) | undefined;
    let confirmHandler: ((event: unknown) => Promise<unknown>) | undefined;
    const confirm = vi.fn(() => Promise.resolve({ type: "success" }));
    type FormOptions = { clientSecret?: string; appearance?: { theme?: string; variables?: Record<string, string> }; fonts?: { cssSrc: string }[] };
    const init = vi.fn<(options: FormOptions) => unknown>(() => ({
      createForm: () => ({ mount, destroy: vi.fn(), on: (_event: string, handler: typeof confirmHandler) => { confirmHandler = handler; } }),
      on: (_event: string, handler: typeof change) => { change = handler; },
      loadActions: () => Promise.resolve({ type: "success", actions: { confirm } }),
    }));
    const page = vi.fn();
    (window as unknown as { Stripe?: unknown }).Stripe = vi.fn(() => ({ createEmbeddedCheckoutPage: page, initCheckoutFormSdk: init }));
    renderStore({ askHolderEmail: false });
    await fillOneTicket();
    await userEvent.click(screen.getByRole("button", { name: "Pay €150.00" }));

    await waitFor(() => { expect(mount).toHaveBeenCalled(); });
    expect(page).not.toHaveBeenCalled();
    const options = init.mock.calls[0]?.[0];
    expect(options).toMatchObject({ clientSecret: "cs_test_form1_secret_xyz" });
    expect(options?.appearance?.theme).toBe("night");
    expect(options?.appearance?.variables).toMatchObject({
      // Nothing solid painted behind the form in jsdom: neutral near-black, tinted like the section's fields.
      colorBackground: "#393939", colorText: "#fafafa", colorDanger: "#ef4343", fontFamily: '"Lato", system-ui, sans-serif',
    });
    expect(options?.appearance?.variables?.colorPrimary).toMatch(/^#[0-9a-f]{6}$/);
    expect(options?.fonts).toEqual([{ cssSrc: "https://fonts.googleapis.com/css2?family=Lato:wght@400;500;600&display=swap" }]);
    // Stripe's form shows the total itself: the section's own summary is gone.
    expect(screen.queryByText("Total")).not.toBeInTheDocument();

    // Stripe's own Pay button only fires "confirm": the section pays with the form's event,
    // staying on the page unless the payment method must leave it.
    const formEvent = { source: "checkout-form-pay-button", paymentMethodType: "card" };
    expect(await confirmHandler?.(formEvent)).toEqual({ type: "success" });
    expect(confirm).toHaveBeenCalledWith({ formConfirmEvent: formEvent, redirect: "if_required" });

    change?.({ status: { type: "open" } });
    expect(calls.session).toEqual([]);
    change?.({ status: { type: "complete" } });
    expect(await screen.findByText("Thank you! Your payment is confirmed.")).toBeInTheDocument();
    // The lookup is for THIS checkout's session (the id before "_secret_").
    expect(calls.session).toHaveLength(1);
    expect(calls.session[0]).toContain("/api/v1/tickets/sec-1/session?id=cs_test_form1");
    expect(calls.session[0]).not.toContain("_secret_");
  });

  it("paints the form's fields from what is ON SCREEN under the card: a photo layer, never the page's green below it", async () => {
    fakeServer({ checkout: json({ clientSecret: "cs_test_abc_secret_xyz", ui: "form" }) });
    const palette: Record<string, string> = { "var(--foreground)": "rgb(250, 250, 250)", "var(--background)": "rgb(12, 39, 13)" };
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => {
      const style = real(el, pseudo);
      const color = palette[(el as HTMLElement).style.color];
      return new Proxy(style, {
        get(target, key) {
          if (key === "color" && color) return color;
          const value: unknown = Reflect.get(target, key);
          return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(target) : value;
        },
      });
    });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 400, height: 200, right: 400, bottom: 200, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
    // What the browser paints under the card, top first: the section's photo layer, then the
    // page container in the theme's green (an ANCESTOR of the card, unlike the photo layer).
    const photo = document.createElement("div");
    photo.style.backgroundImage = "url(https://media.test/red.jpg)";
    const page = document.createElement("div");
    page.style.backgroundColor = "rgb(12, 39, 13)";
    // A banner painted ABOVE the card (never counts) and the card itself (its Pay button).
    const banner = document.createElement("div");
    banner.style.backgroundColor = "rgb(200, 0, 0)";
    const card = () => document.querySelector("form button[type=submit]");
    let layers: Element[] = [photo, page];
    let covered = false;
    Object.defineProperty(document, "elementsFromPoint", {
      configurable: true,
      value: () => [banner, ...(covered ? [] : [card()].filter((n): n is Element => n !== null)), ...layers],
    });
    type FormOptions = { appearance?: { theme?: string; variables?: Record<string, string> } };
    const init = vi.fn<(options: FormOptions) => unknown>(() => ({ createForm: () => ({ mount: vi.fn(), destroy: vi.fn() }) }));
    (window as unknown as { Stripe?: unknown }).Stripe = vi.fn(() => ({ createEmbeddedCheckoutPage: vi.fn(), initCheckoutFormSdk: init }));
    try {
      const { unmount } = renderStore({ askHolderEmail: false });
      await fillOneTicket();
      await userEvent.click(screen.getByRole("button", { name: "Pay €150.00" }));
      await waitFor(() => { expect(init).toHaveBeenCalled(); });
      // Neutral near-black tinted like the section's fields: not the green under the photo.
      expect(init.mock.calls[0]?.[0].appearance?.variables?.colorBackground).toBe("#393939");
      unmount();

      // A solid colour really on screen (no photo): its own hue, tinted; the banner above is ignored.
      layers = [page];
      fakeServer({ checkout: json({ clientSecret: "cs_test_abc_secret_xyz", ui: "form" }) });
      renderStore({ askHolderEmail: false });
      await fillOneTicket();
      await userEvent.click(screen.getByRole("button", { name: "Pay €150.00" }));
      await waitFor(() => { expect(init).toHaveBeenCalledTimes(2); });
      expect(init.mock.calls[1]?.[0].appearance?.variables?.colorBackground).not.toBe("#393939");
      expect(init.mock.calls[1]?.[0].appearance?.variables?.colorBackground).toMatch(/^#[0-9a-f]{6}$/);
      const solid = init.mock.calls[1]?.[0].appearance?.variables?.colorBackground;

      // Part of the card scrolled out of the window: only the visible part is sampled, and it still
      // reads the solid colour (an off-screen point would have hit nothing).
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: -600, width: 400, height: 800, right: 400, bottom: 200, x: 0, y: -600, toJSON: () => ({}) } as DOMRect);
      fakeServer({ checkout: json({ clientSecret: "cs_test_abc_secret_xyz", ui: "form" }) });
      const third = renderStore({ askHolderEmail: false });
      await fillOneTicket();
      await userEvent.click(screen.getAllByRole("button", { name: "Pay €150.00" }).at(-1)!);
      await waitFor(() => { expect(init).toHaveBeenCalledTimes(3); });
      expect(init.mock.calls[2]?.[0].appearance?.variables?.colorBackground).toBe(solid);
      third.unmount();

      // The card covered everywhere (its place in the stack unknown): neutral, never the banner's red.
      covered = true;
      fakeServer({ checkout: json({ clientSecret: "cs_test_abc_secret_xyz", ui: "form" }) });
      renderStore({ askHolderEmail: false });
      await fillOneTicket();
      await userEvent.click(screen.getAllByRole("button", { name: "Pay €150.00" }).at(-1)!);
      await waitFor(() => { expect(init).toHaveBeenCalledTimes(4); });
      expect(init.mock.calls[3]?.[0].appearance?.variables?.colorBackground).toBe("#393939");
    } finally {
      delete (document as unknown as { elementsFromPoint?: unknown }).elementsFromPoint;
    }
  });

  it("gives Stripe's form fields the section's own field colour when one is chosen", async () => {
    fakeServer({ checkout: json({ clientSecret: "cs_test_abc_secret_xyz", ui: "form" }) });
    type FormOptions = { appearance?: { theme?: string; variables?: Record<string, string> } };
    const init = vi.fn<(options: FormOptions) => unknown>(() => ({ createForm: () => ({ mount: vi.fn(), destroy: vi.fn() }) }));
    (window as unknown as { Stripe?: unknown }).Stripe = vi.fn(() => ({ createEmbeddedCheckoutPage: vi.fn(), initCheckoutFormSdk: init }));
    renderStore({ askHolderEmail: false, fieldColor: "#3A0D14" });
    await fillOneTicket();
    await userEvent.click(screen.getByRole("button", { name: "Pay €150.00" }));
    await waitFor(() => { expect(init).toHaveBeenCalled(); });
    expect(init.mock.calls[0]?.[0].appearance).toMatchObject({ theme: "night", variables: { colorBackground: "#3a0d14" } });
  });

  it("goes back to the order with an error when Stripe's form can't be mounted", async () => {
    fakeServer({ checkout: json({ clientSecret: "cs_test_abc_secret_xyz", ui: "form" }) });
    const destroy = vi.fn();
    (window as unknown as { Stripe?: unknown }).Stripe = vi.fn(() => ({
      createEmbeddedCheckoutPage: vi.fn(),
      initCheckoutFormSdk: () => ({ createForm: () => ({ mount: () => { throw new Error("IntegrationError"); }, destroy }) }),
    }));
    renderStore({ askHolderEmail: false });
    await fillOneTicket();
    await userEvent.click(screen.getByRole("button", { name: "Pay €150.00" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong. Please try again.");
    expect(destroy).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Pay €150.00" })).toBeEnabled();
  });

  it("asks the terms and non-refundable boxes before paying, linked in a new tab, and sends them", async () => {
    const calls = fakeServer();
    const stripe = fakeStripe();
    renderStore({ askHolderEmail: false, terms: true, termsUrl: "/legal/terms", nonRefundable: true, nonRefundableUrl: "javascript:alert(1)" });
    await fillOneTicket();
    const terms = screen.getByRole("link", { name: "terms and conditions" });
    expect(terms).toHaveAttribute("href", "/legal/terms");
    expect(terms).toHaveAttribute("target", "_blank");
    expect(terms).toHaveAttribute("rel", "noopener noreferrer");
    // An unsafe link is dropped: the words stay, without a link.
    expect(screen.getByText(/Tickets are non-refundable, only/)).toHaveTextContent("Tickets are non-refundable, only transferable.");
    expect(screen.queryByRole("link", { name: "transferable" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Pay €150.00" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Accept the terms and conditions to continue.");
    expect(screen.getByRole("checkbox", { name: /I accept the/ })).toHaveAttribute("aria-invalid", "true");
    expect(calls.checkout).toEqual([]);

    await userEvent.click(screen.getByRole("checkbox", { name: /I accept the/ }));
    await userEvent.click(screen.getByRole("button", { name: "Pay €150.00" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Confirm that tickets are non-refundable to continue.");
    expect(calls.checkout).toEqual([]);

    await userEvent.click(screen.getByRole("checkbox", { name: /non-refundable/ }));
    await userEvent.click(screen.getByRole("button", { name: "Pay €150.00" }));
    await waitFor(() => { expect(stripe.mount).toHaveBeenCalled(); });
    expect(calls.checkout[0]).toMatchObject({ accept: { terms: true, nonRefundable: true } });
  });

  it("shows no boxes when the store asks none, and says which one when the server asks for it", async () => {
    fakeServer({ checkout: json({ error: "non_refundable" }, 400) });
    renderStore({ askHolderEmail: false });
    await fillOneTicket();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Pay €150.00" }));
    expect(await screen.findByText("Confirm that tickets are non-refundable to continue.")).toBeInTheDocument();
  });

  it("opens Stripe on the connected account with Connect", async () => {
    fakeServer();
    const stripe = fakeStripe();
    renderStore({ account: "acct_1Festival" });
    await userEvent.click(screen.getByRole("button", { name: "Add one Party pass" }));
    await userEvent.type(screen.getByLabelText("Full name"), "Bea");
    await chooseThemedOption(userEvent, screen.getByLabelText("Dance role"), "RoleRotation");
    await userEvent.type(screen.getByLabelText("Your name"), "Bea");
    await userEvent.type(screen.getByLabelText("Email for your tickets"), "bea@fest.test");
    await userEvent.click(screen.getByRole("button", { name: "Pay €40.00" }));
    await waitFor(() => { expect(stripe.factory).toHaveBeenCalledWith("pk_test_51Habc123XYZ", { stripeAccount: "acct_1Festival" }); });
  });

  it("with Connect, uses the platform key the site's server serves (Railway), not one on the page", async () => {
    fakeServer({ publishableKey: "pk_test_51PlatformKey000" });
    const stripe = fakeStripe();
    renderStore({ account: "acct_1Festival", publishableKey: undefined });
    await userEvent.click(screen.getByRole("button", { name: "Add one Party pass" }));
    await userEvent.type(screen.getByLabelText("Full name"), "Bea");
    await chooseThemedOption(userEvent, screen.getByLabelText("Dance role"), "Leader");
    await userEvent.type(screen.getByLabelText("Your name"), "Bea");
    await userEvent.type(screen.getByLabelText("Email for your tickets"), "bea@fest.test");
    await userEvent.click(screen.getByRole("button", { name: "Pay €40.00" }));
    await waitFor(() => { expect(stripe.factory).toHaveBeenCalledWith("pk_test_51PlatformKey000", { stripeAccount: "acct_1Festival" }); });
  });

  it("says so and refreshes the seats when the order no longer fits", async () => {
    fakeServer({ checkout: json({ error: "sold_out", remaining: { full: 0 } }, 409) });
    fakeStripe();
    renderStore();
    await userEvent.click(screen.getByRole("button", { name: "Add one Full pass" }));
    await userEvent.type(screen.getByLabelText("Full name"), "Bea");
    await chooseThemedOption(userEvent, screen.getByLabelText("Dance role"), "Leader");
    await userEvent.type(screen.getByLabelText("Your name"), "Bea");
    await userEvent.type(screen.getByLabelText("Email for your tickets"), "bea@fest.test");
    await userEvent.click(screen.getByRole("button", { name: "Pay €150.00" }));
    expect(await screen.findByText("Not enough tickets left for this order. The numbers are updated.")).toBeInTheDocument();
  });

  it("shows the tickets when Stripe brings the buyer back from a bank redirect", async () => {
    window.history.replaceState(null, "", "/tickets?ticket_session=cs_test_back");
    const calls = fakeServer();
    renderStore();
    expect(await screen.findByText("K7QX3-M9AB2")).toBeInTheDocument();
    expect(calls.session[0]).toContain("id=cs_test_back");
  });

  it("never opens a payment in the editor preview", async () => {
    const calls = fakeServer();
    renderStore({ isPreview: true });
    await userEvent.click(screen.getByRole("button", { name: "Add one Party pass" }));
    expect(screen.getByRole("button", { name: "Pay €40.00" })).toBeDisabled();
    expect(screen.getByText("Payments open on the published site.")).toBeInTheDocument();
    // The promo box still shows in the preview (its look can be styled), but can't apply.
    expect(screen.getByLabelText("Promo code")).toBeInTheDocument();
    expect(calls.checkout).toEqual([]);
  });

  it("is not open without a publishable key", async () => {
    fakeServer();
    renderStore({ publishableKey: "sk_live_secret" });
    await userEvent.click(screen.getByRole("button", { name: "Add one Party pass" }));
    expect(screen.getByRole("button", { name: "Pay €40.00" })).toBeDisabled();
    expect(screen.getByText("Ticket sales are not open yet.")).toBeInTheDocument();
  });

  it("always asks the dance role: Leader, Follower or RoleRotation, translated", async () => {
    const calls = fakeServer();
    fakeStripe();
    renderStore();
    await userEvent.click(screen.getByRole("button", { name: "Add one Party pass" }));
    // The page draws the dropdown itself (a native list was light on dark sites in Firefox).
    const role = screen.getByRole("combobox", { name: "Dance role" });
    expect(role).toHaveTextContent("Choose…");
    await userEvent.click(role);
    expect(within(await screen.findByRole("listbox")).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Leader", "Follower", "RoleRotation",
    ]);
    await userEvent.keyboard("{Escape}");
    await userEvent.type(screen.getByLabelText("Full name"), "Bea");
    await userEvent.type(screen.getByLabelText("Your name"), "Bea");
    await userEvent.type(screen.getByLabelText("Email for your tickets"), "bea@fest.test");
    await userEvent.click(screen.getByRole("button", { name: "Pay €40.00" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a dance role for every ticket.");
    expect(calls.checkout).toEqual([]);
  });

  it("shows the booking fee per pass and in the total when fees are passed on", async () => {
    fakeServer();
    renderStore({ passFees: true, feePercent: 1.5, feeFixed: 75 });
    expect(screen.getByText("+ €3.00 booking fee")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add one Full pass" }));
    expect(screen.getByText("Booking fee")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pay €153.00" })).toBeInTheDocument();
  });
});
