/**
 * PageChrome's wiring of the festival-app plugin chrome (Notifications + Accounts), through the real
 * PublicLanding → PageChrome → (lazy) AppPluginChrome → AppNotifications / AppAccount tree: which pieces mount for each
 * {notifications, accounts} combination, on the published app and in the editor preview, and that a
 * signed-in attendee's bookmarks are synced by EXACTLY ONE of the two plugins (`syncBookmarks={!app.notifications}`):
 * a second sync would double every write, none would leave the account's schedule on this device only.
 */
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Page, Section } from "@/types";
import type * as BookmarkSyncModule from "@/hooks/public/use-bookmark-sync";
import type * as PushModule from "@/hooks/public/use-push-notifications";
import type * as AccountModule from "@/lib/public/attendee-account";
import type { PushNotifications } from "@/hooks/public/use-push-notifications";

vi.mock("@/components/public/sections/SectionRenderer", () => ({ SectionRenderer: () => <div /> }));
vi.mock("@/components/public/hero/HeroSection", () => ({ HeroSection: () => <div /> }));
vi.mock("@/hooks/public/use-schema-org", () => ({ useSchemaOrg: vi.fn() }));
vi.mock("@/hooks/public/use-hash-scroll", () => ({ useHashScroll: vi.fn() }));

// One entry per MOUNTED useBookmarkSync (its latest options), not per render.
const syncCalls = vi.hoisted(() => ({ byInstance: new Map<string, { active: boolean; account: string | null | undefined }>() }));
vi.mock("@/hooks/public/use-bookmark-sync", async (importOriginal) => {
  const { useId } = await import("react");
  return {
    ...(await importOriginal<typeof BookmarkSyncModule>()),
    useBookmarkSync: (options: { active: boolean; account?: string | null }) => {
      const id = useId();
      syncCalls.byInstance.set(id, { active: options.active, account: options.account });
    },
  };
});

const PUSH: PushNotifications = {
  state: "default", shouldPrompt: false, isIosNonStandalone: false, registered: false, registration: "off",
  busy: false, outcome: null, enable: vi.fn(async () => undefined), disable: vi.fn(async () => undefined),
  dismiss: vi.fn(), clearOutcome: vi.fn(),
};
vi.mock("@/hooks/public/use-push-notifications", async (importOriginal) => ({
  ...(await importOriginal<typeof PushModule>()),
  usePushNotifications: () => PUSH,
}));

/** One signed-in attendee account, as the page's shared account client holds it. */
const SIGNED_IN = vi.hoisted(() => ({ userId: "acc-1", email: "dancer@fest.test", displayName: "Ana" }));
vi.mock("@/lib/public/attendee-account", async (importOriginal) => {
  const original = await importOriginal<typeof AccountModule>();
  const api = {
    account: SIGNED_IN,
    onChange: () => () => undefined,
    pendingSignIn: () => null,
    countDevices: async () => 1,
    takeOrganizerNotice: () => false,
  };
  return { ...original, sharedAccountApi: () => api };
});

import { PublicLanding } from "@/components/public/PublicLanding";
import "@/components/public/AppPluginChrome"; // loaded up front: the lazy boundary then resolves within a tick

const SECTIONS = [
  { id: "about", type: "about", label: "About", show: true, sort_order: 0, layout: "card", navigation_mode: "menu", content: {} },
] as unknown as Section[];

function appPage(over: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "My Festival",
    app_mode: true,
    app_backend_url: "https://abcdefghijklmnopqrst.supabase.co",
    app_backend_anon_key: "sb_publishable_x",
    app_push_public_key: "B" + "A".repeat(86),
    sections: SECTIONS,
    ...over,
  } as unknown as Page;
}

/** Render, then let the lazy plugin chunk resolve and mount (the module is already loaded, so one tick is enough). */
async function renderLanding(page: Page, isPreview = false) {
  const view = render(<MemoryRouter><PublicLanding page={page} isPreview={isPreview} /></MemoryRouter>);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  return view;
}

beforeEach(() => {
  syncCalls.byInstance.clear();
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200 })));
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as typeof window.matchMedia;
});

const hasBell = () => document.querySelector("[data-notification-bell]") !== null;
const hasAccountButton = () => document.querySelector("[data-account-button]") !== null;
const syncs = () => [...syncCalls.byInstance.values()];
const activeSyncs = () => syncs().filter((c) => c.active).length;

describe("PageChrome — Notifications and Accounts plugin chrome", () => {
  it.each([
    { notifications: true, accounts: true, bell: true, account: true },
    { notifications: true, accounts: false, bell: true, account: false },
    { notifications: false, accounts: true, bell: false, account: true },
    { notifications: false, accounts: false, bell: false, account: false },
  ])("published app, notifications=$notifications accounts=$accounts: bell $bell, account button $account", async ({ notifications, accounts, bell, account }) => {
    await renderLanding(appPage({ app_notifications: notifications, app_accounts: accounts }));
    expect(hasBell()).toBe(bell);
    expect(hasAccountButton()).toBe(account);
  });

  it.each([
    { notifications: true, accounts: true },
    { notifications: false, accounts: true },
  ])("a signed-in account's bookmarks are synced by exactly one plugin (notifications=$notifications)", async ({ notifications }) => {
    await renderLanding(appPage({ app_notifications: notifications, app_accounts: true }));
    expect(activeSyncs()).toBe(1);
    expect(syncs().find((c) => c.active)?.account).toBe("acc-1");
  });

  it("without the Accounts plugin nothing syncs for an account (the Notifications plugin syncs its own reminders only)", async () => {
    await renderLanding(appPage({ app_notifications: true, app_accounts: false }));
    expect(activeSyncs()).toBe(0);
  });

  it("mounts nothing without a valid festival backend, even with the plugins on", async () => {
    await renderLanding(appPage({ app_notifications: true, app_accounts: true, app_backend_url: "" }));
    expect(hasBell()).toBe(false);
    expect(hasAccountButton()).toBe(false);
    expect(syncs()).toHaveLength(0);
  });

  it("the editor preview draws the button and the bell, still, and runs no plugin (no sync, no sheet)", async () => {
    await renderLanding(appPage({ app_notifications: true, app_accounts: true }), true);
    expect(hasBell()).toBe(true);
    expect(hasAccountButton()).toBe(true);
    expect(syncs()).toHaveLength(0);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("the account button sits beside the floating bell only when the footer is not the compact one", async () => {
    await renderLanding(appPage({ app_notifications: true, app_accounts: true, app_footer_style: "full" } as Partial<Page>));
    expect(document.querySelector("[data-account-button]")?.className).toContain("right-[3.75rem]");
  });
});
