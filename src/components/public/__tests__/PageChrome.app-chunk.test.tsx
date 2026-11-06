/**
 * The app-mode-only chrome (install banner, Notifications + Accounts plugins) is ONE lazy
 * chunk (AppPluginChrome): a plain website must never request it, an app-mode page requests
 * it once. The module is replaced by a factory that counts how often it is evaluated, which
 * is how many times the dynamic import() actually ran.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { Page } from "@/types";

const chunk = vi.hoisted(() => ({ loads: 0 }));
vi.mock("@/components/public/AppPluginChrome", () => {
  chunk.loads += 1;
  return { AppPluginChrome: () => <div data-testid="app-plugin-chrome" /> };
});
vi.mock("@/components/public/sections/SectionRenderer", () => ({ SectionRenderer: () => null }));
vi.mock("@/components/public/hero/HeroSection", () => ({ HeroSection: () => null }));
vi.mock("@/hooks/public/use-schema-org", () => ({ useSchemaOrg: vi.fn() }));
vi.mock("@/hooks/public/use-hash-scroll", () => ({ useHashScroll: vi.fn() }));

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

const makePage = (overrides: Partial<Page> = {}) =>
  ({ id: "page-1", owner_id: "owner-1", title: "My Festival", sections: [], ...overrides }) as unknown as Page;

const renderLanding = (page: Page, isPreview = false) =>
  render(
    <MemoryRouter>
      <PublicLanding page={page} isPreview={isPreview} />
    </MemoryRouter>,
  );

describe("PageChrome — app plugin chrome chunk", () => {
  it("never requests the chunk for a plain website (published or in the editor preview)", async () => {
    renderLanding(makePage());
    renderLanding(makePage(), true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(chunk.loads).toBe(0);
    expect(screen.queryByTestId("app-plugin-chrome")).toBeNull();
  });

  it("requests it once for app-mode pages, however many are rendered", async () => {
    const first = renderLanding(makePage({ app_mode: true }));
    expect(await screen.findByTestId("app-plugin-chrome")).toBeTruthy();
    first.unmount();
    renderLanding(makePage({ app_mode: true }), true);
    expect(await screen.findByTestId("app-plugin-chrome")).toBeTruthy();
    expect(chunk.loads).toBe(1);
  });
});
