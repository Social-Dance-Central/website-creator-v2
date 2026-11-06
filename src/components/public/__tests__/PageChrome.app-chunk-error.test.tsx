/**
 * TEST-REGR-6: the app-mode chrome (AppPluginChrome) is an optional lazy chunk. When its
 * import rejects and lazyWithReload's one-shot reload has already been used (the guard is
 * inside its 10 s cooldown, so the error is rethrown), the page must still render without it
 * and the failure must be logged, instead of the error reaching the exported app's top-level
 * ErrorBoundary (which renders null for a chunk error: a blank page).
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { Component, type ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { Page } from "@/types";

const loggerError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/logger", () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: loggerError },
}));
vi.mock("@/components/public/AppPluginChrome", () => {
  throw new TypeError("Failed to fetch dynamically imported module: /assets/AppPluginChrome-0ld.js");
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

beforeEach(() => {
  loggerError.mockClear();
  // lazyWithReload already reloaded once a moment ago: this failure is rethrown, not reloaded.
  sessionStorage.setItem("sdc_chunk_reload_at", String(Date.now()));
});

/** Stands in for the exported app's top-level ErrorBoundary: records what reaches it. */
class RootBoundary extends Component<{ children: ReactNode; onError: (e: unknown) => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override componentDidCatch(error: unknown): void {
    this.props.onError(error);
  }
  override render(): ReactNode {
    return this.state.failed ? <p>blank page</p> : this.props.children;
  }
}

const makePage = (overrides: Partial<Page> = {}) =>
  ({ id: "page-1", owner_id: "owner-1", title: "My Festival", sections: [], ...overrides }) as unknown as Page;

describe("PageChrome — app plugin chrome chunk fails to load", () => {
  it("renders the page without the app chrome and logs the failure", async () => {
    const reachedRoot = vi.fn();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { container } = render(
      <RootBoundary onError={reachedRoot}>
        <MemoryRouter>
          <PublicLanding page={makePage({ app_mode: true })} />
        </MemoryRouter>
      </RootBoundary>,
    );
    await vi.waitFor(() => { expect(loggerError).toHaveBeenCalled(); });
    consoleError.mockRestore();

    expect(reachedRoot).not.toHaveBeenCalled();
    expect(screen.queryByText("blank page")).toBeNull();
    expect(container.querySelector("main")).not.toBeNull();
    expect(loggerError.mock.calls[0]?.[0]).toContain("optional app chrome");
  });

  it("drops the head script's sign-in link handoff, which no account plugin will read now (SEC-APP-7)", async () => {
    (window as unknown as Record<string, unknown>).__sdcLoginHash = "#sdc-login=a1b2c3d4e5f6a7b8c9d0e1f2";
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(
      <MemoryRouter>
        <PublicLanding page={makePage({ app_mode: true })} />
      </MemoryRouter>,
    );
    await vi.waitFor(() => { expect(loggerError).toHaveBeenCalled(); });
    consoleError.mockRestore();
    expect("__sdcLoginHash" in window).toBe(false);
  });
});
