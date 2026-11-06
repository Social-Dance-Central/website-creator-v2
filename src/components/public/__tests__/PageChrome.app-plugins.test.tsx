/**
 * Behind the lazy AppPluginChrome boundary the plugin chrome still works: once the chunk
 * resolves, the editor preview draws the still bell and account button, the published page
 * mounts the plugins, and the install banner is not part of the preview.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { Page } from "@/types";

vi.mock("@/components/public/sections/SectionRenderer", () => ({ SectionRenderer: () => null }));
vi.mock("@/components/public/hero/HeroSection", () => ({ HeroSection: () => null }));
vi.mock("@/hooks/public/use-schema-org", () => ({ useSchemaOrg: vi.fn() }));
vi.mock("@/hooks/public/use-hash-scroll", () => ({ useHashScroll: vi.fn() }));
vi.mock("@/components/public/notifications/AppNotifications", () => ({ AppNotifications: () => <div data-testid="app-notifications" /> }));
const handoffSeen = vi.hoisted(() => [] as unknown[]);
vi.mock("@/components/public/account/AppAccount", async () => {
  const { useEffect } = await import("react");
  return {
    AppAccount: () => {
      // What the real AppAccount does on mount: read the head script's sign-in handoff (takeLoginLinkToken).
      useEffect(() => { handoffSeen.push((window as unknown as Record<string, unknown>).__sdcLoginHash); }, []);
      return <div data-testid="app-account" />;
    },
  };
});

import { PublicLanding } from "@/components/public/PublicLanding";

beforeAll(() => {
  if (!window.matchMedia) {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  }
});

const LIVE: Partial<Page> = {
  app_mode: true,
  app_notifications: true,
  app_accounts: true,
  app_backend_url: "https://abcdefghijklmnopqrst.supabase.co",
  app_backend_anon_key: "sb_publishable_abc",
  app_push_public_key: "B" + "A".repeat(86),
};
const makePage = (overrides: Partial<Page> = {}) =>
  ({ id: "page-1", owner_id: "owner-1", title: "My Festival", sections: [], ...LIVE, ...overrides }) as unknown as Page;

const renderLanding = (page: Page, isPreview: boolean) =>
  render(
    <MemoryRouter>
      <PublicLanding page={page} isPreview={isPreview} />
    </MemoryRouter>,
  );

describe("PageChrome — app plugins behind the lazy chunk", () => {
  it("draws the still bell and account button in the editor preview once the chunk resolves", async () => {
    renderLanding(makePage(), true);
    await vi.waitFor(() => { expect(document.querySelector("[data-notification-bell]")).not.toBeNull(); });
    expect(document.querySelector("[data-account-button]")).not.toBeNull();
    expect(screen.queryByTestId("app-notifications")).toBeNull();
    expect(screen.queryByTestId("app-account")).toBeNull();
    expect(document.querySelector("[data-app-install-banner]")).toBeNull();
  });

  it("mounts the live Notifications and Accounts plugins on a published page once the chunk resolves", async () => {
    renderLanding(makePage(), false);
    expect(await screen.findByTestId("app-notifications")).toBeTruthy();
    expect(screen.getByTestId("app-account")).toBeTruthy();
  });

  it("mounts only the plugins that are live", async () => {
    renderLanding(makePage({ app_accounts: false }), false);
    expect(await screen.findByTestId("app-notifications")).toBeTruthy();
    expect(screen.queryByTestId("app-account")).toBeNull();
  });
});

describe("PageChrome — the head script's sign-in link handoff (SEC-APP-7)", () => {
  const LINK = "#sdc-login=a1b2c3d4e5f6a7b8c9d0e1f2";
  const handoff = () => (window as unknown as Record<string, unknown>).__sdcLoginHash;
  beforeEach(() => {
    handoffSeen.length = 0;
    (window as unknown as Record<string, unknown>).__sdcLoginHash = LINK;
  });
  afterEach(() => {
    Reflect.deleteProperty(window, "__sdcLoginHash");
  });

  it("lets the account plugin read it first, then drops it from window", async () => {
    renderLanding(makePage(), false);
    expect(await screen.findByTestId("app-account")).toBeTruthy();
    expect(handoffSeen).toEqual([LINK]);
    expect("__sdcLoginHash" in window).toBe(false);
  });

  it("drops it once the app chrome mounted without the Accounts plugin", async () => {
    renderLanding(makePage({ app_accounts: false }), false);
    expect(await screen.findByTestId("app-notifications")).toBeTruthy();
    expect(handoff()).toBeUndefined();
    expect(handoffSeen).toEqual([]);
  });

  it("drops it in the editor preview (no account plugin runs there)", async () => {
    renderLanding(makePage(), true);
    await vi.waitFor(() => { expect(document.querySelector("[data-account-button]")).not.toBeNull(); });
    expect(handoff()).toBeUndefined();
  });
});
