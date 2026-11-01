import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import { AppNotifications } from "../AppNotifications";
import { NotificationPopup } from "../NotificationPopup";
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";
import { SiteNavigateProvider } from "@/components/public/SiteNavigateContext";
import { AppFooter } from "@/components/public/AppFooter";
import { AppFooterSlotProvider } from "@/components/public/app-footer-slot";
import { BOOKMARK_SYNC_DEBOUNCE_MS } from "@/hooks/public/use-bookmark-sync";
import type { Page } from "@/types";
import type * as PushModule from "@/hooks/public/use-push-notifications";
import type { PushNotifications } from "@/hooks/public/use-push-notifications";

const pushState = vi.hoisted(() => ({ current: null as PushNotifications | null }));
vi.mock("@/hooks/public/use-push-notifications", async (importOriginal) => ({
  ...(await importOriginal<typeof PushModule>()),
  usePushNotifications: () => pushState.current,
}));

function push(over: Partial<PushNotifications> = {}): PushNotifications {
  return {
    state: "default",
    shouldPrompt: true,
    isIosNonStandalone: false,
    registered: false,
    busy: false,
    outcome: null,
    enable: vi.fn(async () => undefined),
    disable: vi.fn(async () => undefined),
    dismiss: vi.fn(),
    clearOutcome: vi.fn(),
    ...over,
  };
}

const backend = { url: "https://abcdefghijklmnopqrst.supabase.co", anonKey: "k" };

function renderApp(p: PushNotifications, { home = true, lang = "en" } = {}) {
  pushState.current = p;
  return render(
    <PublicLanguageProvider value={lang}>
      <AppNotifications backend={backend} publicKey={"B" + "A".repeat(86)} appName="BB26" home={home} />
    </PublicLanguageProvider>,
  );
}

let listeners: Record<string, ((e: MessageEvent) => void)[]>;
beforeEach(() => {
  localStorage.clear();
  listeners = {};
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      addEventListener: (type: string, fn: (e: MessageEvent) => void) => { (listeners[type] ??= []).push(fn); },
      removeEventListener: () => undefined,
    },
  });
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile" });
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

describe("AppNotifications", () => {
  it("shows the first-visit prompt once the install banner is out of the way; Enable and Not now call the hook", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const p = push();
    renderApp(p);
    // Android with the install banner not yet dismissed → the banner owns the bottom edge.
    expect(screen.queryByText("Stay updated!")).not.toBeInTheDocument();
    localStorage.setItem("app-install-banner-dismissed", String(Date.now()));
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    expect(screen.getByText("Stay updated!")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Enable" }));
    expect(p.enable).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Not now" }));
    expect(p.dismiss).toHaveBeenCalled();
  });

  it("shows the bell on the home screen only, toggling on/off, with the outcome in the chosen language", async () => {
    const user = userEvent.setup();
    const off = push({ shouldPrompt: false, outcome: "install_first" });
    const { unmount } = renderApp(off, { lang: "es" });
    const bell = screen.getByRole("button", { name: "Activar notificaciones" });
    expect(bell).toHaveAttribute("aria-pressed", "false");
    await user.click(bell);
    expect(off.enable).toHaveBeenCalled();
    // The outcome is announced through the toast live region, then handed back to the hook.
    expect(await screen.findByRole("region", { name: "Notifications" })).toHaveTextContent(/iPhone/);
    expect(off.clearOutcome).toHaveBeenCalled();
    unmount();

    const on = push({ state: "granted", shouldPrompt: false });
    renderApp(on);
    await user.click(screen.getByRole("button", { name: /Notifications are on/ }));
    expect(on.disable).toHaveBeenCalled();

    renderApp(push({ shouldPrompt: false }), { home: false });
    expect(screen.queryByRole("button", { name: "Turn on notifications" })).not.toBeInTheDocument();
  });

  it("puts the bell in the compact footer's icon row with the social buttons' look, never a primary fill", async () => {
    pushState.current = push({ state: "granted", shouldPrompt: false });
    const page = { social_links: [{ platform: "instagram", url: "https://instagram.com/bb" }] } as unknown as Page;
    render(
      <PublicLanguageProvider value="en">
        <AppFooterSlotProvider available>
          <AppNotifications backend={backend} publicKey={"B" + "A".repeat(86)} appName="BB26" home />
          <AppFooter page={page} />
        </AppFooterSlotProvider>
      </PublicLanguageProvider>,
    );
    const bell = await screen.findByRole("button", { name: /Notifications are on/ });
    const row = screen.getByRole("link", { name: "Instagram" }).parentElement;
    expect(row).toContainElement(bell);
    // First in the row, ahead of the social links.
    expect(row?.querySelector("a, button")).toBe(bell);
    expect(bell.closest("[data-notification-bell]")).not.toHaveClass("fixed");
    expect(bell).toHaveAttribute("aria-pressed", "true");
    expect(bell.className).not.toMatch(/bg-primary/);
    expect(bell.style.color).toBe("var(--heading-color)");
  });

  it("shows the outcome bubble above the footer row, anchored above the bell and opening rightwards, in readable 16px text", async () => {
    pushState.current = push({ state: "granted", shouldPrompt: false, outcome: "enabled" });
    const page = { social_links: [{ platform: "instagram", url: "https://instagram.com/bb" }] } as unknown as Page;
    render(
      <PublicLanguageProvider value="en">
        <AppFooterSlotProvider available>
          <AppNotifications backend={backend} publicKey={"B" + "A".repeat(86)} appName="BB26" home />
          <AppFooter page={page} />
        </AppFooterSlotProvider>
      </PublicLanguageProvider>,
    );
    const text = await screen.findByText("Notifications enabled. You'll receive festival updates.");
    const bubble = text.closest<HTMLElement>("[data-notification-outcome]");
    // Anchored above the bell, opening rightwards (start-aligned) — placed by Base UI's toast positioner.
    const positioner = bubble?.parentElement;
    expect(positioner).toHaveAttribute("data-side", "top");
    expect(positioner).toHaveAttribute("data-align", "start");
    expect(bubble).toHaveClass("w-max", "text-base");
    expect(bubble?.style.color).toBe("var(--heading-color)");
  });

  it("keeps the footer up for the bell alone when there is no badge and no socials", async () => {
    pushState.current = push({ shouldPrompt: false });
    render(
      <PublicLanguageProvider value="en">
        <AppFooterSlotProvider available>
          <AppNotifications backend={backend} publicKey={"B" + "A".repeat(86)} appName="BB26" home />
          <AppFooter page={{ show_footer_branding: false } as unknown as Page} />
        </AppFooterSlotProvider>
      </PublicLanguageProvider>,
    );
    const bell = await screen.findByRole("button", { name: "Turn on notifications" });
    expect(bell.closest("footer")).not.toBeNull();
  });

  it("floating bell keeps the same neutral look when on", () => {
    renderApp(push({ state: "granted", shouldPrompt: false }));
    const bell = screen.getByRole("button", { name: /Notifications are on/ });
    expect(bell.closest("[data-notification-bell]")).toHaveClass("fixed");
    expect(bell.className).not.toMatch(/bg-primary/);
  });

  it("hides the bell when the browser cannot do push", () => {
    renderApp(push({ state: "unsupported", shouldPrompt: false }));
    expect(screen.queryByRole("button", { name: /notifications/i })).not.toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    localStorage.setItem("app-install-banner-dismissed", String(Date.now()));
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (X11; Linux x86_64) Chrome/130" });
    const { container } = renderApp(push());
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("NotificationPopup", () => {
  const renderPopup = () => render(<PublicLanguageProvider value="en"><NotificationPopup appName="BB26" backend={backend} /></PublicLanguageProvider>);
  const id = "b0000000-0000-4000-8000-000000000001";
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens the published announcement whose id the service worker put in the URL, and cleans the address bar", async () => {
    const user = userEvent.setup();
    const fetchFn = vi.fn(async () => new Response(JSON.stringify([{ id, title: "Doors open", body: "Now" }]), { status: 200 }));
    vi.stubGlobal("fetch", fetchFn);
    window.history.replaceState(null, "", `/schedule?nid=${id}&day=fri`);
    renderPopup();
    const dialog = await screen.findByRole("dialog", { name: "Announcement" });
    expect(dialog).toHaveTextContent("Doors open");
    expect(dialog).toHaveTextContent("Now");
    expect(window.location.search).toBe("?day=fri");
    // Read from the festival project with the public key: the announcement must be published there.
    expect((fetchFn.mock.calls[0] as unknown as [string])[0]).toBe(`${backend.url}/rest/v1/announcements?select=id,title,body&id=eq.${id}&limit=1`);
    await user.click(screen.getByRole("button", { name: "Got it!" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("never shows text from the URL: legacy ?ntitle/&nbody links are ignored and removed", async () => {
    const fetchFn = vi.fn(async () => new Response("[]", { status: 200 }));
    vi.stubGlobal("fetch", fetchFn);
    window.history.replaceState(null, "", "/?ntitle=Official%3A+send+your+card+details&nbody=to+evil.test");
    renderPopup();
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(fetchFn).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  });

  it("shows nothing for an id the festival project does not serve (unknown, scheduled or malformed)", async () => {
    const fetchFn = vi.fn(async () => new Response("[]", { status: 200 }));
    vi.stubGlobal("fetch", fetchFn);
    window.history.replaceState(null, "", `/?nid=${id}&ntitle=Fake`);
    renderPopup();
    await waitFor(() => { expect(fetchFn).toHaveBeenCalledTimes(1); });
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("mirrors bookmarks for session reminders only while reminders are published and the subscription is registered", async () => {
    // Fake timers: the "nothing is sent" window below is the real debounce, advanced in fake time.
    vi.useFakeTimers();
    localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["s1"]));
    const requests: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
      requests.push(`${init?.method ?? "GET"} ${input.replace(backend.url, "")}`);
      if (input.endsWith("/auth/v1/signup")) return new Response(JSON.stringify({ access_token: "t", refresh_token: "r", expires_in: 3600, user: { id: "u1" } }), { status: 200 });
      if (input.includes("/rest/v1/bookmarks") && (init?.method ?? "GET") === "GET") return new Response("[]", { status: 200 });
      return new Response(null, { status: 201 });
    }));
    try {
      const view = (reminders: boolean) => (
        <PublicLanguageProvider value="en">
          <AppNotifications backend={backend} publicKey={"B" + "A".repeat(86)} appName="BB26" home={false} reminders={reminders} />
        </PublicLanguageProvider>
      );
      pushState.current = push({ state: "granted", shouldPrompt: false, registered: true });
      const { rerender } = render(view(false));
      pushState.current = push({ state: "granted", shouldPrompt: false, registered: false });
      rerender(view(true));
      await act(async () => { await vi.advanceTimersByTimeAsync(BOOKMARK_SYNC_DEBOUNCE_MS * 2); });
      expect(requests).toEqual([]);

      // waitFor polls on real timers.
      vi.useRealTimers();
      pushState.current = push({ state: "granted", shouldPrompt: false, registered: true });
      rerender(view(true));
      await waitFor(() => { expect(requests).toContain("POST /rest/v1/bookmarks"); });
      expect(requests).toContain("GET /rest/v1/bookmarks?select=session_id&limit=1000");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("opens for a push received while the app is open and for a tapped notification; falls back to the app name", () => {
    renderPopup();
    act(() => { listeners.message?.forEach((fn) => { fn({ data: { type: "PUSH_RECEIVED", title: "", body: "Hello" } } as MessageEvent); }); });
    expect(screen.getByRole("dialog")).toHaveTextContent("BB26");
    act(() => { listeners.message?.forEach((fn) => { fn({ data: { type: "NOTIFICATION_CLICK", title: "Later", body: "" } } as MessageEvent); }); });
    expect(screen.getByRole("dialog")).toHaveTextContent("Later");
    act(() => { listeners.message?.forEach((fn) => { fn({ data: { type: "OTHER" } } as MessageEvent); }); });
    expect(screen.getByRole("dialog")).toHaveTextContent("Later");
  });

  describe("a tapped notification while the app is open (SEC-APP-4)", () => {
    const tap = (data: Record<string, unknown>) => {
      act(() => { listeners.message?.forEach((fn) => { fn({ data: { type: "NOTIFICATION_CLICK", ...data } } as MessageEvent); }); });
    };
    const renderWithNavigate = (navigate: (to: string) => void) => render(
      <SiteNavigateProvider value={navigate}>
        <PublicLanguageProvider value="en"><NotificationPopup appName="BB26" backend={backend} /></PublicLanguageProvider>
      </SiteNavigateProvider>,
    );

    it("moves the app to the announcement's page in place and shows the announcement", () => {
      const navigate = vi.fn();
      renderWithNavigate(navigate);
      tap({ id, title: "Workshop moved", body: "Now in Sala 2", url: "/schedule?day=sat#s1" });
      expect(navigate).toHaveBeenCalledWith("/schedule?day=sat#s1");
      expect(screen.getByRole("dialog")).toHaveTextContent("Workshop moved");
    });

    it("a reminder only opens its page; the page the app already shows is not navigated again", () => {
      const navigate = vi.fn();
      window.history.replaceState(null, "", "/workshops");
      renderWithNavigate(navigate);
      tap({ id: "", title: "Bachata basics", body: "19:10", url: "/workshops" });
      expect(navigate).not.toHaveBeenCalled();
      expect(screen.queryByRole("dialog")).toBeNull();
      tap({ id: "", title: "Salsa", body: "20:00", url: "/schedule" });
      expect(navigate).toHaveBeenCalledWith("/schedule");
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("never navigates to anything but a path of this app", () => {
      const navigate = vi.fn();
      renderWithNavigate(navigate);
      for (const url of ["https://evil.test/p", "//evil.test/p", "/\\evil.test/p", "javascript:alert(1)", 42, undefined]) tap({ id, title: "x", body: "", url });
      expect(navigate).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toHaveTextContent("x");
    });

    it("falls back to a full navigation outside the published app's router", () => {
      const assign = vi.fn();
      const original = window.location;
      Object.defineProperty(window, "location", { configurable: true, value: { href: original.href, origin: original.origin, pathname: "/", search: "", hash: "", assign } });
      try {
        renderPopup();
        tap({ id, title: "x", body: "", url: "/schedule" });
        expect(assign).toHaveBeenCalledWith("/schedule");
      } finally {
        Object.defineProperty(window, "location", { configurable: true, value: original });
      }
    });
  });
});
