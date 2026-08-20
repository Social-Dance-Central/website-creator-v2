/**
 * CookieBanner tests.
 * First-visit consent notice that appears on the exported site (a tracker is present — PostHog or
 * the Meta Pixel) for undecided visitors, or once a prior decision has aged past the consent TTL.
 * "Accept all" grants analytics + marketing; "Necessary only" (and Escape) declines both. Copy
 * renders in English (no language provider in the test). jsdom provides localStorage.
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
  effectiveColorButtonText: "#111111",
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

function withMetaPixel(id = "123456789") {
  (window as unknown as { __metaPixelId?: string }).__metaPixelId = id;
}

beforeEach(() => {
  localStorage.clear();
  posthog.set_config.mockClear();
  posthog.opt_in_capturing.mockClear();
  posthog.opt_out_capturing.mockClear();
  posthog.reset.mockClear();
});

afterEach(() => {
  const w = window as unknown as {
    posthog?: typeof posthog;
    fbq?: unknown;
    _fbq?: unknown;
    __metaPixelId?: string;
    __metaPixelLoaded?: boolean;
  };
  delete w.posthog;
  delete w.fbq;
  delete w._fbq;
  delete w.__metaPixelId;
  delete w.__metaPixelLoaded;
});

describe("CookieBanner — visibility", () => {
  it("does not render when no tracker is present (editor preview / trackers off)", () => {
    render(<CookieBanner {...DEFAULT_PROPS} />);
    expect(screen.queryByRole("region", { name: "Cookie notice" })).toBeNull();
  });

  it("renders for a first-time visitor when PostHog is present", () => {
    withPosthog();
    render(<CookieBanner {...DEFAULT_PROPS} />);
    expect(screen.getByRole("region", { name: "Cookie notice" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Accept all" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Necessary only" })).toBeTruthy();
  });

  it("renders when only the Meta Pixel is configured (no PostHog)", () => {
    withMetaPixel();
    render(<CookieBanner {...DEFAULT_PROPS} />);
    expect(screen.getByRole("region", { name: "Cookie notice" })).toBeTruthy();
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

  it("does not render when the banner was recently seen", () => {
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

describe("CookieBanner — theming", () => {
  // The banner sits on the footer background, so it must auto-contrast like the
  // footer instead of always painting the grey `secondaryText` token.
  it("auto-contrasts the notice + Necessary-only text to light on a dark footer bg", () => {
    withPosthog();
    // DEFAULT_PROPS.effectiveColorFooterBg is dark (#0f172a).
    render(<CookieBanner {...DEFAULT_PROPS} bannerText="Notice." />);
    const notice = screen.getByText("Notice.");
    const necessary = screen.getByRole("button", { name: "Necessary only" });
    expect(notice.style.color).toBe("rgba(255, 255, 255, 0.82)");
    expect(necessary.style.color).toBe("rgba(255, 255, 255, 0.82)");
  });

  it("falls back to the muted secondary-text token on a light footer bg", () => {
    withPosthog();
    render(
      <CookieBanner
        {...DEFAULT_PROPS}
        effectiveColorFooterBg="#ffffff"
        effectiveColorSecondaryText="#64748b"
        bannerText="Notice."
      />,
    );
    expect(screen.getByText("Notice.").style.color).toBe("rgb(100, 116, 139)");
  });

  it("honors an explicit footer text override regardless of background", () => {
    withPosthog();
    render(<CookieBanner {...DEFAULT_PROPS} footerTextOverride="#ff0000" bannerText="Notice." />);
    const notice = screen.getByText("Notice.");
    const necessary = screen.getByRole("button", { name: "Necessary only" });
    expect(notice.style.color).toBe("rgb(255, 0, 0)");
    expect(necessary.style.color).toBe("rgb(255, 0, 0)");
  });

  // The primary "Accept all" button sits on the primary background, so its label must use
  // the dedicated button-text token — never the body/footer text color, which reads
  // low-contrast (e.g. grey-on-dark-green) on common themes.
  it("paints the Accept all button with the button-text token, not the body text color", () => {
    withPosthog();
    render(
      <CookieBanner
        {...DEFAULT_PROPS}
        effectiveColorButtonText="#123456"
        effectiveColorText="#ffffff"
      />,
    );
    const accept = screen.getByRole("button", { name: "Accept all" });
    expect(accept.style.color).toBe("rgb(18, 52, 86)");
  });
});

describe("CookieBanner — actions", () => {
  it("Accept all stores analytics+marketing, marks seen, and upgrades PostHog", () => {
    withPosthog();
    render(<CookieBanner {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByRole("button", { name: "Accept all" }));

    const prefs = JSON.parse(localStorage.getItem("cookie_preferences")!);
    expect(prefs.analytics).toBe(true);
    expect(prefs.marketing).toBe(true);
    expect(localStorage.getItem("cookie_banner_seen")).not.toBeNull();
    expect(posthog.set_config).toHaveBeenCalledWith({ persistence: "localStorage+cookie" });
    expect(posthog.opt_in_capturing).toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Cookie notice" })).toBeNull();
  });

  it("Accept all loads the Meta Pixel when it is configured", () => {
    withMetaPixel("987654321");
    render(<CookieBanner {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByRole("button", { name: "Accept all" }));

    const prefs = JSON.parse(localStorage.getItem("cookie_preferences")!);
    expect(prefs.marketing).toBe(true);
    expect(typeof (window as unknown as { fbq?: unknown }).fbq).toBe("function");
    expect((window as unknown as { __metaPixelLoaded?: boolean }).__metaPixelLoaded).toBe(true);
  });

  it("Necessary only declines both, records the dismissal, and opts PostHog out", () => {
    withPosthog();
    render(<CookieBanner {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByRole("button", { name: "Necessary only" }));

    const prefs = JSON.parse(localStorage.getItem("cookie_preferences")!);
    expect(prefs.analytics).toBe(false);
    expect(prefs.marketing).toBe(false);
    expect(localStorage.getItem("cookie_banner_seen")).not.toBeNull();
    expect(posthog.opt_out_capturing).toHaveBeenCalled();
    expect(posthog.opt_in_capturing).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Cookie notice" })).toBeNull();
  });

  it("Necessary only does NOT load the Meta Pixel", () => {
    withMetaPixel();
    render(<CookieBanner {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByRole("button", { name: "Necessary only" }));

    expect((window as unknown as { __metaPixelLoaded?: boolean }).__metaPixelLoaded).toBeUndefined();
    expect((window as unknown as { fbq?: unknown }).fbq).toBeUndefined();
  });

  it("Escape declines both (Necessary only) and dismisses the banner", () => {
    withPosthog();
    render(<CookieBanner {...DEFAULT_PROPS} />);
    expect(screen.getByRole("region", { name: "Cookie notice" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });

    const prefs = JSON.parse(localStorage.getItem("cookie_preferences")!);
    expect(prefs.analytics).toBe(false);
    expect(prefs.marketing).toBe(false);
    expect(screen.queryByRole("region", { name: "Cookie notice" })).toBeNull();
  });
});
