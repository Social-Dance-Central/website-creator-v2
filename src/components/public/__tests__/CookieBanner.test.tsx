/**
 * CookieBanner tests.
 * The banner is a first-visit, informational notice that only appears on the exported site
 * (PostHog present) for undecided visitors — or once a prior decision has aged past the consent
 * TTL. Accept upgrades to cookie-based tracking; Dismiss keeps anonymous mode. Copy renders in
 * English (no language provider in the test). jsdom provides localStorage.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import { CookieBanner } from "@/components/public/CookieBanner";

const DEFAULT_PROPS = {
  effectiveColorPrimary: "#3b82f6",
  effectiveColorFooterBg: "#0f172a",
  effectiveColorBorder: "#334155",
  effectiveColorText: "#ffffff",
  effectiveColorSecondaryText: "#94a3b8",
};

const RECENT = new Date().toISOString();
const EXPIRED = new Date("2000-01-01T00:00:00.000Z").toISOString();

const posthog = {
  set_config: vi.fn(),
  opt_in_capturing: vi.fn(),
  opt_out_capturing: vi.fn(),
  reset: vi.fn(),
};

function withPosthog() {
  (window as unknown as { posthog?: typeof posthog }).posthog = posthog;
}

beforeEach(() => {
  localStorage.clear();
  posthog.set_config.mockClear();
  posthog.opt_in_capturing.mockClear();
  posthog.opt_out_capturing.mockClear();
  posthog.reset.mockClear();
});

afterEach(() => {
  delete (window as unknown as { posthog?: typeof posthog }).posthog;
});

describe("CookieBanner — visibility", () => {
  it("does not render when PostHog is absent (editor preview / analytics off)", () => {
    render(<CookieBanner {...DEFAULT_PROPS} />);
    expect(screen.queryByRole("region", { name: "Cookie notice" })).toBeNull();
  });

  it("renders for a first-time visitor when PostHog is present", () => {
    withPosthog();
    render(<CookieBanner {...DEFAULT_PROPS} />);
    expect(screen.getByRole("region", { name: "Cookie notice" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Accept" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeTruthy();
  });

  it("does not render when a still-valid prior decision exists", () => {
    withPosthog();
    localStorage.setItem(
      "cookie_preferences",
      JSON.stringify({ essential: true, analytics: true, marketing: false, savedAt: RECENT }),
    );
    render(<CookieBanner {...DEFAULT_PROPS} />);
    expect(screen.queryByRole("region", { name: "Cookie notice" })).toBeNull();
  });

  it("does not render when the banner was recently seen (dismissed)", () => {
    withPosthog();
    localStorage.setItem("cookie_banner_seen", JSON.stringify({ seenAt: RECENT }));
    render(<CookieBanner {...DEFAULT_PROPS} />);
    expect(screen.queryByRole("region", { name: "Cookie notice" })).toBeNull();
  });

  it("re-prompts when a prior decision has aged past the consent TTL", () => {
    withPosthog();
    localStorage.setItem(
      "cookie_preferences",
      JSON.stringify({ essential: true, analytics: true, marketing: false, savedAt: EXPIRED }),
    );
    render(<CookieBanner {...DEFAULT_PROPS} />);
    expect(screen.getByRole("region", { name: "Cookie notice" })).toBeTruthy();
  });

  it("re-prompts when a prior dismissal has aged past the consent TTL", () => {
    withPosthog();
    localStorage.setItem("cookie_banner_seen", JSON.stringify({ seenAt: EXPIRED }));
    render(<CookieBanner {...DEFAULT_PROPS} />);
    expect(screen.getByRole("region", { name: "Cookie notice" })).toBeTruthy();
  });
});

describe("CookieBanner — content", () => {
  it("renders a privacy policy link when a URL is provided", () => {
    withPosthog();
    render(<CookieBanner {...DEFAULT_PROPS} privacyPolicyUrl="https://example.com/privacy" />);
    const link = screen.getByRole("link", { name: "Privacy Policy" });
    expect(link.getAttribute("href")).toBe("https://example.com/privacy");
  });

  it("uses the owner-provided banner text when set", () => {
    withPosthog();
    render(<CookieBanner {...DEFAULT_PROPS} bannerText="Custom cookie notice." />);
    expect(screen.getByText("Custom cookie notice.")).toBeTruthy();
  });
});

describe("CookieBanner — actions", () => {
  it("Accept stores analytics=true, marks seen, and upgrades PostHog", () => {
    withPosthog();
    render(<CookieBanner {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));

    const prefs = JSON.parse(localStorage.getItem("cookie_preferences")!);
    expect(prefs.analytics).toBe(true);
    expect(prefs.marketing).toBe(false);
    expect(localStorage.getItem("cookie_banner_seen")).not.toBeNull();
    expect(posthog.set_config).toHaveBeenCalledWith({ persistence: "localStorage+cookie" });
    expect(posthog.opt_in_capturing).toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Cookie notice" })).toBeNull();
  });

  it("Dismiss keeps anonymous mode (no prefs, no opt-out) but records the dismissal", () => {
    withPosthog();
    render(<CookieBanner {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    expect(localStorage.getItem("cookie_preferences")).toBeNull();
    expect(localStorage.getItem("cookie_banner_seen")).not.toBeNull();
    expect(posthog.opt_out_capturing).not.toHaveBeenCalled();
    expect(posthog.opt_in_capturing).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Cookie notice" })).toBeNull();
  });

  it("Escape dismisses the banner", () => {
    withPosthog();
    render(<CookieBanner {...DEFAULT_PROPS} />);
    expect(screen.getByRole("region", { name: "Cookie notice" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Cookie notice" })).toBeNull();
    expect(localStorage.getItem("cookie_banner_seen")).not.toBeNull();
  });
});
