/**
 * APP-CONSIST-3: the compact footer's links sheet is a lazy chunk, first requested when the
 * Contact button is tapped (an installed app offline at the venue may not have it cached).
 * If it can't load (after lazyWithReload's one reload), the footer stays and the page is not
 * blanked: the error never reaches the exported app's top-level boundary.
 */
import { Component, type ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Page } from "@/types";

const loggerError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/logger", () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: loggerError },
}));
vi.mock("@/components/public/AppFooterLinksSheet", () => {
  throw new TypeError("Failed to fetch dynamically imported module: /assets/AppFooterLinksSheet-0ld.js");
});

import { AppFooter } from "../AppFooter";

/** Stands in for the exported app's root ErrorBoundary (it renders nothing for a chunk error). */
class RootBoundary extends Component<{ children: ReactNode; onError: (e: unknown) => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    this.props.onError(error);
  }
  override render() {
    return this.state.failed ? <p>blank page</p> : this.props.children;
  }
}

const page = {
  id: "p",
  app_mode: true,
  social_links: [
    { platform: "instagram", url: "https://instagram.com/a" },
    { platform: "facebook", url: "https://facebook.com/a" },
    { platform: "tiktok", url: "https://tiktok.com/@a" },
    { platform: "youtube", url: "https://youtube.com/a" },
    { platform: "email", url: "mailto:a@b.c" },
  ],
} as unknown as Page;

beforeEach(() => {
  // Inside lazyWithReload's reload cooldown: the rejection surfaces instead of reloading the page.
  sessionStorage.setItem("sdc_chunk_reload_at", String(Date.now()));
  loggerError.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("AppFooter links sheet chunk failure", () => {
  it("keeps the page and the footer, logs it, and resets the button", async () => {
    const reachedRoot = vi.fn();
    render(
      <RootBoundary onError={reachedRoot}>
        <AppFooter page={page} />
      </RootBoundary>,
    );
    const button = screen.getByRole("button", { name: "Contact and social links" });
    fireEvent.click(button);
    await vi.waitFor(() => { expect(loggerError).toHaveBeenCalled(); });
    expect(loggerError.mock.calls[0]?.[0]).toContain("footer links sheet");
    expect(reachedRoot).not.toHaveBeenCalled();
    expect(screen.queryByText("blank page")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Contact and social links" })).toHaveAttribute("aria-expanded", "false");
  });
});
