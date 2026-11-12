import { act, render, screen, waitFor, within } from "@testing-library/react";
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
import { resetInboxCache } from "@/hooks/public/use-announcement-inbox";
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
    registration: over.registered ? "registered" : "off",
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

/** What the festival project serves the inbox (published announcements, newest first). */
let inboxRows: Record<string, unknown>[];
const inboxRequests: string[] = [];

let listeners: Record<string, ((e: MessageEvent) => void)[]>;
beforeEach(() => {
  localStorage.clear();
  resetInboxCache();
  inboxRows = [];
  inboxRequests.length = 0;
  // The inbox reads published announcements with the anon key; nothing else is expected here.
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    if (input.includes("/rest/v1/announcements")) {
      inboxRequests.push(input.replace(backend.url, ""));
      return new Response(JSON.stringify(inboxRows), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  }));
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
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const row = (id: string, title: string, m: number, extra: Record<string, unknown> = {}) => ({ id, title, body: null, url: null, publish_at: minutesAgo(m), kind: "info", ...extra });

describe("AppNotifications", () => {
  it("shows the first-visit prompt (no install banner mounted); Enable and Not now call the hook", async () => {
    const user = userEvent.setup();
    const p = push();
    renderApp(p);
    expect(screen.getByText("Stay updated!")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Enable" }));
    expect(p.enable).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Not now" }));
    expect(p.dismiss).toHaveBeenCalled();
  });

  it("shows the bell on the home screen only; it opens the inbox, whose top row switches push on and off", async () => {
    const user = userEvent.setup();
    const off = push({ shouldPrompt: false });
    const { unmount } = renderApp(off, { lang: "es" });
    const bell = screen.getByRole("button", { name: "Avisos" });
    expect(bell).toHaveAttribute("aria-expanded", "false");
    expect(bell).toHaveAttribute("data-push-on", "false");
    await user.click(bell);
    expect(bell).toHaveAttribute("aria-expanded", "true");
    const inbox = await screen.findByRole("dialog", { name: "Avisos" });
    const pushSwitch = within(inbox).getByRole("switch", { name: "Notificaciones en este móvil" });
    expect(pushSwitch).toHaveAttribute("aria-checked", "false");
    await user.click(pushSwitch);
    expect(off.enable).toHaveBeenCalled();
    // The bell toggles the inbox closed again (its press is not an "outside" press that reopens it).
    await user.click(bell);
    await waitFor(() => { expect(screen.queryByRole("dialog", { name: "Avisos" })).not.toBeInTheDocument(); });
    unmount();

    const on = push({ state: "granted", shouldPrompt: false });
    renderApp(on);
    await user.click(screen.getByRole("button", { name: "Announcements" }));
    const open = await screen.findByRole("dialog", { name: "Announcements" });
    const onSwitch = within(open).getByRole("switch", { name: "Notifications on this phone" });
    expect(onSwitch).toHaveAttribute("aria-checked", "true");
    // Nothing to explain when push is simply on.
    expect(open).not.toHaveTextContent(/even with the app closed/);
    await user.click(onSwitch);
    expect(on.disable).toHaveBeenCalled();
    await user.keyboard("{Escape}");
    await waitFor(() => { expect(screen.queryByRole("dialog", { name: "Announcements" })).not.toBeInTheDocument(); });
  });

  it("keeps the enable/disable outcome messages: in the open inbox's push row, else as the bell's bubble", async () => {
    const user = userEvent.setup();
    const p = push({ shouldPrompt: false, isIosNonStandalone: true, state: "unsupported" });
    const { rerender } = renderApp(p);
    await user.click(screen.getByRole("button", { name: "Announcements" }));
    const inbox = await screen.findByRole("dialog", { name: "Announcements" });
    // Safari on iPhone: no push outside the installed app, so the row explains how to get it.
    expect(inbox).toHaveTextContent(/add the app to your Home Screen first/);
    pushState.current = { ...p, outcome: "install_first" };
    rerender(<PublicLanguageProvider value="en"><AppNotifications backend={backend} publicKey={"B" + "A".repeat(86)} appName="BB26" home /></PublicLanguageProvider>);
    expect(await within(inbox).findByRole("status")).toHaveTextContent(/iPhone/);
    expect(p.clearOutcome).toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Notifications" })?.textContent ?? "").not.toMatch(/iPhone/);
    // (The real hook clears the outcome once it was handed over.)
    pushState.current = { ...p, outcome: null };
    rerender(<PublicLanguageProvider value="en"><AppNotifications backend={backend} publicKey={"B" + "A".repeat(86)} appName="BB26" home /></PublicLanguageProvider>);

    // Inbox closed (the first-visit card's Enable): the bell's anchored bubble, then handed back to the hook.
    await user.keyboard("{Escape}");
    await waitFor(() => { expect(screen.queryByRole("dialog", { name: "Announcements" })).not.toBeInTheDocument(); });
    const blocked = push({ shouldPrompt: false, state: "denied", outcome: "blocked" });
    pushState.current = blocked;
    rerender(<PublicLanguageProvider value="en"><AppNotifications backend={backend} publicKey={"B" + "A".repeat(86)} appName="BB26" home /></PublicLanguageProvider>);
    expect(await screen.findByRole("region", { name: "Notifications" })).toHaveTextContent(/blocked/);
    expect(blocked.clearOutcome).toHaveBeenCalled();
  });

  it("lists published announcements newest first with type, relative time, message and link; no session needed", async () => {
    const user = userEvent.setup();
    inboxRows = [
      row("a3", "Room 3 is closed", 4, { kind: "urgent", body: "Water leak." }),
      row("a2", "Lab starts at 20:00", 35, { kind: "schedule", url: "/workshops" }),
      row("a1", "Doors open", 90, { url: "https://tickets.example/bb" }),
    ];
    renderApp(push({ shouldPrompt: false }), { home: false });
    // No bell off the home screen; the list was still read (the badge/banner need it).
    expect(screen.queryByRole("button", { name: /Announcements/ })).not.toBeInTheDocument();
    await waitFor(() => { expect(inboxRequests).toHaveLength(1); });
    expect(inboxRequests[0]).toBe("/rest/v1/announcements?select=id,title,body,url,publish_at,kind,team,team_color&order=publish_at.desc,id.desc&limit=50");
    const init = (vi.mocked(fetch).mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(new Headers(init.headers).has("Authorization")).toBe(false);
    // The banner (newest unread) opens the inbox even on a screen without the bell.
    await user.click(await screen.findByRole("button", { name: /Urgent.*Room 3 is closed/ }));
    const inbox = await screen.findByRole("dialog", { name: "Announcements" });
    const items = within(inbox).getAllByRole("listitem");
    expect(items.map((li) => li.getAttribute("data-kind"))).toEqual(["urgent", "schedule", "info"]);
    expect(items[0]).toHaveTextContent("Urgent");
    expect(items[0]).toHaveTextContent("4 minutes ago");
    expect(items[0]).toHaveTextContent("Water leak.");
    expect(items[1]).toHaveTextContent("Schedule change");
    expect(within(items[1] as HTMLElement).getByRole("link", { name: "Open" })).toHaveAttribute("href", "/workshops");
    const external = within(items[2] as HTMLElement).getByRole("link", { name: "Open" });
    expect(external).toHaveAttribute("href", "https://tickets.example/bb");
    expect(external).toHaveAttribute("target", "_blank");
    // Every item was unread when the inbox opened (it was never opened before).
    expect(within(inbox).getAllByText("New")).toHaveLength(3);
  });

  it("names a house announcement (schema 25) after its house, in the house's colour, in the banner and the inbox", async () => {
    const user = userEvent.setup();
    inboxRows = [
      row("h2", "Meet at the bar", 2, { kind: "team", team: "Casa Fuego", team_color: "#E5484D" }),
      row("h1", "Agua leads", 5, { kind: "team", team: "Agua", team_color: "var(--x)" }),
    ];
    renderApp(push({ shouldPrompt: false }));
    const banner = await screen.findByRole("button", { name: /Casa Fuego.*Meet at the bar/ });
    expect(banner.querySelector("span > span")).toHaveStyle({ color: "#E5484D" });
    await user.click(banner);
    const inbox = await screen.findByRole("dialog", { name: "Announcements" });
    const marks = within(inbox).getAllByText(/Casa Fuego|Agua/, { selector: "[data-inbox-mark]" });
    expect(marks.map((m) => m.textContent)).toEqual(["Casa Fuego", "Agua"]);
    expect(marks[0]).toHaveStyle({ color: "#E5484D" });
    // A colour that is not a plain one never reaches the page: the theme's accent instead.
    expect(marks[1]?.getAttribute("style")).toContain("var(--accent)");
  });

  it("badges the bell with the announcements published since the inbox was last opened; opening marks them read", async () => {
    const user = userEvent.setup();
    inboxRows = [row("a2", "Second", 5), row("a1", "First", 60)];
    // Read up to "First" on an earlier visit.
    localStorage.setItem("sdc-inbox-read:abcdefghijklmnopqrst.supabase.co", minutesAgo(60));
    localStorage.setItem("sdc-inbox-banner:abcdefghijklmnopqrst.supabase.co", minutesAgo(5));
    renderApp(push({ shouldPrompt: false }));
    const bell = await screen.findByRole("button", { name: "Announcements, 1 new" });
    expect(bell.querySelector("[data-unread-badge]")).toHaveTextContent("1");
    // Already bannered on the earlier visit: no banner this time.
    expect(screen.queryByRole("button", { name: /Second/ })).not.toBeInTheDocument();
    await user.click(bell);
    const inbox = await screen.findByRole("dialog", { name: "Announcements" });
    expect(within(inbox).getAllByText("New")).toHaveLength(1);
    await waitFor(() => { expect(screen.getByRole("button", { name: "Announcements" })).not.toHaveAttribute("aria-label", "Announcements, 1 new"); });
    expect(bell.querySelector("[data-unread-badge]")).toBeNull();
    expect(localStorage.getItem("sdc-inbox-read:abcdefghijklmnopqrst.supabase.co")).toBe(new Date(inboxRows[0]?.publish_at as string).toISOString());
  });

  it("counts an announcement closed in the popup (Got it) as read: the bell's badge drops it, older unread ones stay", async () => {
    const user = userEvent.setup();
    const pushed = "c0000000-0000-4000-8000-000000000002";
    inboxRows = [row(pushed, "Doors open", 1), row("a1", "Welcome", 60)];
    localStorage.setItem("sdc-inbox-banner:abcdefghijklmnopqrst.supabase.co", minutesAgo(1));
    renderApp(push({ shouldPrompt: false, state: "granted" }));
    await screen.findByRole("button", { name: "Announcements, 2 new" });
    act(() => { listeners.message?.forEach((fn) => { fn({ data: { type: "PUSH_RECEIVED", id: pushed, title: "Doors open", body: "Now" } } as MessageEvent); }); });
    await user.click(within(screen.getByRole("dialog", { name: "Doors open" })).getByRole("button", { name: "Got it!" }));
    expect(screen.queryByRole("dialog", { name: "Doors open" })).not.toBeInTheDocument();
    const bell = await screen.findByRole("button", { name: "Announcements, 1 new" });
    expect(bell.querySelector("[data-unread-badge]")).toHaveTextContent("1");
    // In the inbox only the one not seen in the popup shows as new.
    await user.click(bell);
    const inbox = await screen.findByRole("dialog", { name: "Announcements" });
    expect(within(inbox).getAllByText("New")).toHaveLength(1);
  });

  it("shows the new-announcement banner once, for the newest unread one; never for what was read", async () => {
    const user = userEvent.setup();
    inboxRows = [row("a2", "Workshop moved", 3, { kind: "schedule" }), row("a1", "Doors open", 30)];
    const first = renderApp(push({ shouldPrompt: false }));
    const banner = await screen.findByRole("button", { name: /Schedule change.*Workshop moved/ });
    expect(screen.getAllByRole("status").some((s) => s.hasAttribute("data-new-announcement-banner"))).toBe(true);
    await user.click(within(banner.parentElement as HTMLElement).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("button", { name: /Workshop moved/ })).not.toBeInTheDocument();
    first.unmount();

    // The next visit: still unread (badge), but already bannered.
    resetInboxCache();
    renderApp(push({ shouldPrompt: false }));
    expect(await screen.findByRole("button", { name: "Announcements, 2 new" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Workshop moved/ })).not.toBeInTheDocument();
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
    const bell = await screen.findByRole("button", { name: "Announcements" });
    const row = screen.getByRole("link", { name: "Instagram" }).parentElement;
    expect(row).toContainElement(bell);
    // First in the row, ahead of the social links.
    expect(row?.querySelector("a, button")).toBe(bell);
    expect(bell.closest("[data-notification-bell]")).not.toHaveClass("fixed");
    // On is told by the icon (Bell, not BellOff), never a fill.
    expect(bell).toHaveAttribute("data-push-on", "true");
    expect(bell.querySelector(".lucide-bell")).not.toBeNull();
    expect(bell.className).not.toMatch(/bg-primary/);
    expect(bell.style.color).toBe("var(--heading-color)");
  });

  it("opens the inbox upward from the footer's bell and downward from the floating one, in the app's look at 16px", async () => {
    const user = userEvent.setup();
    pushState.current = push({ shouldPrompt: false });
    const { unmount } = render(
      <PublicLanguageProvider value="en">
        <AppFooterSlotProvider available>
          <AppNotifications backend={backend} publicKey={"B" + "A".repeat(86)} appName="BB26" home />
          <AppFooter page={{} as Page} />
        </AppFooterSlotProvider>
      </PublicLanguageProvider>,
    );
    await user.click(await screen.findByRole("button", { name: "Announcements" }));
    const popup = await screen.findByRole("dialog", { name: "Announcements" });
    expect(popup.parentElement).toHaveAttribute("data-side", "top");
    expect(popup).toHaveClass("text-base");
    expect(popup.style.backgroundColor).toBe("var(--background)");
    expect(popup.style.color).toBe("var(--heading-color)");
    expect(popup.className).not.toMatch(/bg-primary|text-xs/);
    unmount();

    renderApp(push({ shouldPrompt: false }));
    await user.click(screen.getByRole("button", { name: "Announcements" }));
    expect((await screen.findByRole("dialog", { name: "Announcements" })).parentElement).toHaveAttribute("data-side", "bottom");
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
    const bell = await screen.findByRole("button", { name: "Announcements" });
    expect(bell.closest("footer")).not.toBeNull();
  });

  it("floating bell keeps the same neutral look when on", () => {
    renderApp(push({ state: "granted", shouldPrompt: false }));
    const bell = screen.getByRole("button", { name: "Announcements" });
    expect(bell.closest("[data-notification-bell]")).toHaveClass("fixed");
    expect(bell.className).not.toMatch(/bg-primary/);
  });

  it("keeps the bell (the inbox's door) where the browser cannot do push; the inbox says why there is no switch", async () => {
    const user = userEvent.setup();
    renderApp(push({ state: "unsupported", shouldPrompt: false }));
    await user.click(screen.getByRole("button", { name: "Announcements" }));
    const inbox = await screen.findByRole("dialog", { name: "Announcements" });
    expect(inbox).toHaveTextContent("This browser can't show notifications. New announcements always appear here.");
    expect(within(inbox).queryByRole("button", { name: "Turn on" })).not.toBeInTheDocument();
  });

  it("reads announcements on return to the foreground and every 2 minutes while visible, backing off after failures", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    let fail = true;
    vi.stubGlobal("fetch", vi.fn(async (input: string) => {
      inboxRequests.push(input);
      return fail ? new Response("{}", { status: 503 }) : new Response("[]", { status: 200 });
    }));
    let visibility: DocumentVisibilityState = "visible";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
    try {
      renderApp(push({ shouldPrompt: false }));
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(inboxRequests).toHaveLength(1);
      // Failed: the next try waits 4 minutes (2 × the poll), not a loop.
      await act(async () => { await vi.advanceTimersByTimeAsync(3 * 60_000); });
      expect(inboxRequests).toHaveLength(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(inboxRequests).toHaveLength(2);
      // Failed again: 8 minutes.
      await act(async () => { await vi.advanceTimersByTimeAsync(7 * 60_000); });
      expect(inboxRequests).toHaveLength(2);
      fail = false;
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(inboxRequests).toHaveLength(3);
      // Back to every 2 minutes after a success.
      await act(async () => { await vi.advanceTimersByTimeAsync(2 * 60_000); });
      expect(inboxRequests).toHaveLength(4);
      // Hidden: no polling at all; visible again: one read right away.
      visibility = "hidden";
      act(() => { document.dispatchEvent(new Event("visibilitychange")); });
      await act(async () => { await vi.advanceTimersByTimeAsync(30 * 60_000); });
      expect(inboxRequests).toHaveLength(4);
      visibility = "visible";
      act(() => { document.dispatchEvent(new Event("visibilitychange")); });
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(inboxRequests).toHaveLength(5);
      // A quick hide/show again within 15 s does not read again.
      act(() => { document.dispatchEvent(new Event("visibilitychange")); });
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(inboxRequests).toHaveLength(5);
    } finally {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    }
  });

  it("has no axe violations", async () => {
    localStorage.setItem("app-install-banner-dismissed", String(Date.now()));
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (X11; Linux x86_64) Chrome/130" });
    const { container } = renderApp(push());
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("in-app reminder fallback", () => {
  // Friday 2026-11-06 19:00 in Madrid = 18:00 UTC; the reminder window opens at 17:50 UTC.
  const page = {
    title: "Fest",
    app_mode: true,
    app_notifications: true,
    app_timezone: "Europe/Madrid",
    default_language: "en",
    sections: [{
      id: "sec",
      type: "schedule",
      navigation_mode: "page",
      page_slug: "workshops",
      content: {
        days: [{ id: "fri", label: "Friday", date: "2026-11-06" }],
        rooms: [{ id: "r1", name: "Room 1" }],
        sessions: [
          { id: "s1", dayId: "fri", title: "Bachata basics", start: "19:00", roomId: "r1" },
          { id: "s2", dayId: "fri", title: "Not bookmarked", start: "19:00", roomId: "r1" },
        ],
      },
    }],
  } as unknown as Page;
  const view = (lang = "en", navigate?: (to: string) => void) => {
    const app = <AppNotifications backend={backend} publicKey={"B" + "A".repeat(86)} appName="Fest" home={false} reminders page={page} />;
    return (
      <PublicLanguageProvider value={lang}>
        {navigate ? <SiteNavigateProvider value={navigate}>{app}</SiteNavigateProvider> : app}
      </PublicLanguageProvider>
    );
  };
  const reminderBanner = () => document.querySelector<HTMLElement>("[data-in-app-reminder]");

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    vi.setSystemTime(new Date("2026-11-06T17:45:00Z"));
    localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["s1"]));
  });

  it("reminds of a bookmarked session 10 minutes before it starts, once per device, when push is off; a tap opens its page", async () => {
    pushState.current = push({ shouldPrompt: false });
    const navigate = vi.fn();
    const first = render(view("en", navigate));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    // 15 minutes before: not yet.
    expect(reminderBanner()).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60_000); });
    const banner = reminderBanner();
    expect(banner).toHaveTextContent("Starting soon");
    expect(banner).toHaveTextContent("Bachata basics");
    // The same text as the push (the shared plan), in the visitor's language.
    expect(banner).toHaveTextContent("Starts at 19:00 · Room 1");
    expect(document.body).not.toHaveTextContent("Not bookmarked");
    act(() => { within(banner as HTMLElement).getByRole("button", { name: /Bachata basics/ }).click(); });
    expect(navigate).toHaveBeenCalledWith("/workshops");
    expect(reminderBanner()).toBeNull();
    first.unmount();

    // Opening the app again inside the window: already shown on this device.
    render(view("en", navigate));
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(reminderBanner()).toBeNull();
  });

  it("opening the app 4 minutes before still reminds; after the start it never does; the text follows the visitor's language", async () => {
    pushState.current = push({ shouldPrompt: false, state: "denied" });
    vi.setSystemTime(new Date("2026-11-06T17:56:00Z"));
    const { unmount } = render(view("es"));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(reminderBanner()).toHaveTextContent("Empieza a las 19:00 · Room 1");
    // Removed once the session has started.
    await act(async () => { await vi.advanceTimersByTimeAsync(4 * 60_000 + 1000); });
    expect(reminderBanner()).toBeNull();
    unmount();

    localStorage.removeItem("sdc-reminders-shown:abcdefghijklmnopqrst.supabase.co");
    vi.setSystemTime(new Date("2026-11-06T18:00:30Z"));
    render(view());
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(reminderBanner()).toBeNull();
  });

  it("never shows an in-app reminder while this device's push is on (server.js pushes it)", async () => {
    pushState.current = push({ shouldPrompt: false, state: "granted", registered: true });
    vi.setSystemTime(new Date("2026-11-06T17:55:00Z"));
    render(view());
    await act(async () => { await vi.advanceTimersByTimeAsync(2 * 60_000); });
    expect(reminderBanner()).toBeNull();
    expect(localStorage.getItem("sdc-reminders-shown:abcdefghijklmnopqrst.supabase.co")).toBeNull();
  });

  it("push permitted but this visit's registration FAILED: the app reminds (accepting a rare duplicate from an older registration)", async () => {
    pushState.current = push({ shouldPrompt: false, state: "granted", registration: "failed" });
    vi.setSystemTime(new Date("2026-11-06T17:55:00Z"));
    render(view());
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(reminderBanner()).toHaveTextContent("Bachata basics");
  });

  it("registration pending: holds a due reminder, then shows it at most a minute late; never once registered", async () => {
    pushState.current = push({ shouldPrompt: false, state: "granted", registration: "pending" });
    vi.setSystemTime(new Date("2026-11-06T17:50:10Z"));
    const pending = render(view());
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(reminderBanner()).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(49_000); });
    expect(reminderBanner()).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(reminderBanner()).toHaveTextContent("Bachata basics");
    pending.unmount();

    // The same moment, but the registration was confirmed before the hold ran out: push handles it.
    localStorage.removeItem("sdc-reminders-shown:abcdefghijklmnopqrst.supabase.co");
    vi.setSystemTime(new Date("2026-11-06T17:50:10Z"));
    pushState.current = push({ shouldPrompt: false, state: "granted", registration: "pending" });
    const { rerender } = render(view());
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    pushState.current = push({ shouldPrompt: false, state: "granted", registered: true });
    rerender(view());
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60_000); });
    expect(reminderBanner()).toBeNull();
  });

  it("picks up a bookmark made while the app is open", async () => {
    pushState.current = push({ shouldPrompt: false, state: "unsupported", isIosNonStandalone: true });
    localStorage.removeItem("schedule-bookmarks:sec");
    vi.setSystemTime(new Date("2026-11-06T17:55:00Z"));
    render(view());
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(reminderBanner()).toBeNull();
    localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["s1"]));
    act(() => { window.dispatchEvent(new Event("sdc:schedule-bookmarks-changed")); });
    expect(reminderBanner()).toHaveTextContent("Bachata basics");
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
    const fetchFn = vi.fn(async () => new Response(JSON.stringify([{ id, title: "Doors open", body: "Now", url: null, publish_at: "2026-11-05T10:00:00Z", kind: "urgent" }]), { status: 200 }));
    vi.stubGlobal("fetch", fetchFn);
    window.history.replaceState(null, "", `/schedule?nid=${id}&day=fri`);
    renderPopup();
    // Named by its visible title (aria-labelledby on the h2); the X is "Close", like the other overlays.
    const dialog = await screen.findByRole("dialog", { name: "Doors open" });
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Not now" })).toBeNull();
    expect(dialog).toHaveTextContent("Doors open");
    expect(dialog).toHaveTextContent("Now");
    expect(window.location.search).toBe("?day=fri");
    // Read from the festival project with the public key: the announcement must be published there.
    expect((fetchFn.mock.calls[0] as unknown as [string])[0]).toBe(`${backend.url}/rest/v1/announcements?select=id,title,body,url,publish_at,kind,team,team_color&id=eq.${id}&limit=1`);
    // Its type shows above the title.
    expect(dialog).toHaveTextContent("Urgent");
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
      // (The inbox reads announcements too; this test is about bookmarks.)
      if (input.includes("/rest/v1/announcements")) return new Response("[]", { status: 200 });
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

  it("a house announcement's popup names the house and takes its colour for the title", () => {
    renderPopup();
    act(() => { listeners.message?.forEach((fn) => { fn({ data: { type: "PUSH_RECEIVED", kind: "team", team: "Casa Fuego", color: "#E5484D", title: "Meet at the bar", body: "" } } as MessageEvent); }); });
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector("[data-popup-kind]")).toHaveTextContent("Casa Fuego");
    expect(dialog.querySelector("[data-popup-kind]")).toHaveStyle({ color: "#E5484D" });
    expect(screen.getByRole("heading", { name: "Meet at the bar" })).toHaveStyle({ color: "#E5484D" });
    // A house name on another type, or a house announcement without its house, shows no house.
    act(() => { listeners.message?.forEach((fn) => { fn({ data: { type: "PUSH_RECEIVED", kind: "team", title: "Who?", body: "" } } as MessageEvent); }); });
    expect(screen.getByRole("dialog").querySelector("[data-popup-kind]")).toBeNull();
  });

  describe("a tapped notification while the app is open", () => {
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

describe("a stored account session with the Accounts plugin OFF", () => {
  const payload = (claims: Record<string, unknown>) => btoa(JSON.stringify(claims)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const ACCOUNT = `h.${payload({ sub: "acc-1", is_anonymous: false })}.s`;
  const ANON = `h.${payload({ sub: "anon-1", is_anonymous: true })}.s`;

  /** Its own project per case: the page-wide shared attendee and account clients are per project. */
  function signedInDevice(host: string, organizer: boolean) {
    const project = { url: `https://${host}.supabase.co`, anonKey: "k" };
    localStorage.setItem(`sdc-attendee-session:${host}.supabase.co`, JSON.stringify({ accessToken: ACCOUNT, refreshToken: "r", expiresAt: Math.floor(Date.now() / 1000) + 3600, userId: "acc-1" }));
    localStorage.setItem(`sdc-attendee-account:${host}.supabase.co`, JSON.stringify({ userId: "acc-1", email: "staff@fest.test", displayName: "Ana" }));
    const fetchFn = vi.fn(async (input: string) => {
      if (input.endsWith("/rest/v1/rpc/is_app_organizer")) return new Response(String(organizer), { status: 200, headers: { "content-type": "application/json" } });
      if (input.endsWith("/auth/v1/signup")) return new Response(JSON.stringify({ access_token: ANON, refresh_token: "ar", expires_in: 3600, user: { id: "anon-1" } }), { status: 200 });
      if (input.includes("/rest/v1/announcements")) return new Response("[]", { status: 200 });
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal("fetch", fetchFn);
    pushState.current = push({ shouldPrompt: false });
    render(
      <PublicLanguageProvider value="en">
        <AppNotifications backend={project} publicKey={"B" + "A".repeat(86)} appName="BB26" home accounts={false} />
      </PublicLanguageProvider>,
    );
    return { fetchFn, sessionKey: `sdc-attendee-session:${host}.supabase.co` };
  }
  const called = (fetchFn: ReturnType<typeof vi.fn>, test: (url: string) => boolean) =>
    fetchFn.mock.calls.some(([url]) => test(String(url)));

  it("still asks is_app_organizer and signs an organizer's session out of the device", async () => {
    const { fetchFn, sessionKey } = signedInDevice("accountsoffbecomesorg", true);
    await waitFor(() => { expect(called(fetchFn, (url) => url.includes("/auth/v1/logout"))).toBe(true); });
    expect(called(fetchFn, (url) => url.endsWith("/rest/v1/rpc/is_app_organizer"))).toBe(true);
    expect(localStorage.getItem(sessionKey) ?? "").not.toContain(ACCOUNT);
  });

  it("keeps an attendee's session when the address is not an organizer's", async () => {
    const { fetchFn, sessionKey } = signedInDevice("accountsoffstaysattendee", false);
    await waitFor(() => { expect(called(fetchFn, (url) => url.endsWith("/rest/v1/rpc/is_app_organizer"))).toBe(true); });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(called(fetchFn, (url) => url.includes("/auth/v1/logout"))).toBe(false);
    expect(localStorage.getItem(sessionKey)).toContain(ACCOUNT);
  });
});
