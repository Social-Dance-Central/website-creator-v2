/**
 * Behind the lazy AppPluginChrome boundary the plugin chrome still works: once the chunk
 * resolves, the editor preview draws the still bell and account button, the published page
 * mounts the plugins, and the install banner is not part of the preview.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { Page } from "@/types";

vi.mock("@/components/public/sections/SectionRenderer", () => ({ SectionRenderer: () => null }));
vi.mock("@/components/public/hero/HeroSection", () => ({ HeroSection: () => null }));
vi.mock("@/hooks/public/use-schema-org", () => ({ useSchemaOrg: vi.fn() }));
vi.mock("@/hooks/public/use-hash-scroll", () => ({ useHashScroll: vi.fn() }));
vi.mock("@/components/public/notifications/AppNotifications", () => ({ AppNotifications: () => <div data-testid="app-notifications" /> }));
vi.mock("@/components/public/account/AppAccount", () => ({ AppAccount: () => <div data-testid="app-account" /> }));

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
