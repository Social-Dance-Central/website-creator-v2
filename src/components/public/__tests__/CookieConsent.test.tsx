/**
 * CookieConsent tests.
 * Footer "Manage Cookies" dialog. Shows only the categories that ship: Essential always,
 * Analytics when analyticsEnabled, Marketing when marketingEnabled. Save drives PostHog
 * (analytics) and the Meta Pixel (marketing). Copy renders in English (no language provider).
 * jsdom has localStorage available (vitest config sets url: "http://localhost:3000").
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import { CookieConsent } from "@/components/public/CookieConsent";

const DEFAULT_PROPS = {
  effectiveColorPrimary: "#3b82f6",
  effectiveColorFooterBg: "#0f172a",
  effectiveColorBorder: "#334155",
  effectiveColorText: "#ffffff",
  effectiveColorSecondaryText: "#94a3b8",
  effectiveColorButtonText: "#111111",
};

const RECENT = new Date().toISOString();

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  const w = window as unknown as {
    posthog?: unknown;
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

// ---------------------------------------------------------------------------
// Trigger button
// ---------------------------------------------------------------------------
describe("CookieConsent — trigger", () => {
  it("renders the 'Manage Cookies' trigger button", () => {
    const { getByText } = render(<CookieConsent {...DEFAULT_PROPS} />);
    expect(getByText("Manage Cookies")).toBeTruthy();
  });

  it("opens the dialog when the trigger is clicked", () => {
    const { getByText } = render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(getByText("Manage Cookies"));
    expect(getByText("Cookie Preferences")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Category visibility (only categories that ship)
// ---------------------------------------------------------------------------
describe("CookieConsent — categories", () => {
  it("shows Essential, Analytics, and Marketing when both trackers are enabled", () => {
    render(<CookieConsent {...DEFAULT_PROPS} analyticsEnabled marketingEnabled />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    expect(screen.getByText("Essential")).toBeTruthy();
    expect(screen.getByText("Analytics")).toBeTruthy();
    expect(screen.getByText("Marketing")).toBeTruthy();
    expect(screen.getAllByRole("switch")).toHaveLength(3);
  });

  it("hides Marketing when the Meta Pixel is disabled", () => {
    render(<CookieConsent {...DEFAULT_PROPS} analyticsEnabled marketingEnabled={false} />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    expect(screen.getByText("Analytics")).toBeTruthy();
    expect(screen.queryByText("Marketing")).toBeNull();
    expect(screen.getAllByRole("switch")).toHaveLength(2);
  });

  it("hides Analytics when PostHog is disabled", () => {
    render(<CookieConsent {...DEFAULT_PROPS} analyticsEnabled={false} marketingEnabled />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    expect(screen.getByText("Marketing")).toBeTruthy();
    expect(screen.queryByText("Analytics")).toBeNull();
    expect(screen.getAllByRole("switch")).toHaveLength(2);
  });

  it("renders a privacy policy link when a URL is provided", () => {
    render(<CookieConsent {...DEFAULT_PROPS} privacyPolicyUrl="https://example.com/privacy" />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    const link = screen.getByRole("link", { name: "Privacy Policy" });
    expect(link.getAttribute("href")).toBe("https://example.com/privacy");
  });
});

// ---------------------------------------------------------------------------
// Theming — the dialog sits on the footer background, so its text must
// auto-contrast like the footer instead of painting the raw grey tokens, and
// the primary Save button must use the dedicated button-text token.
// ---------------------------------------------------------------------------
describe("CookieConsent — theming", () => {
  it("auto-contrasts the title/labels to light on a dark footer bg", () => {
    // DEFAULT_PROPS.effectiveColorFooterBg is dark (#0f172a).
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    // Title uses the resolved heading color (white on dark).
    expect(screen.getByText("Cookie Preferences").style.color).toBe("rgb(255, 255, 255)");
    // Category description uses the resolved body color (translucent white on dark).
    const essentialDesc = screen.getByText("Required for the website to function. Cannot be disabled.");
    expect(essentialDesc.style.color).toBe("rgba(255, 255, 255, 0.82)");
  });

  it("paints the Save button with the button-text token, not the body text color", () => {
    render(<CookieConsent {...DEFAULT_PROPS} effectiveColorButtonText="#123456" />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    const save = screen.getByRole("button", { name: "Save Preferences" });
    expect(save.style.color).toBe("rgb(18, 52, 86)");
  });
});

// ---------------------------------------------------------------------------
// Save behavior
// ---------------------------------------------------------------------------
describe("CookieConsent — save preferences", () => {
  it("persists preferences to localStorage on save", () => {
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    fireEvent.click(screen.getByRole("button", { name: "Save Preferences" }));

    const parsed = JSON.parse(localStorage.getItem("cookie_preferences")!);
    expect(parsed.essential).toBe(true);
    expect(parsed.analytics).toBe(false);
    expect(parsed.marketing).toBe(false);
    expect(typeof parsed.savedAt).toBe("string");
  });

  it("saves analytics=true when the Analytics switch is toggled on", () => {
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    // switches: [0] Essential (disabled), [1] Analytics, [2] Marketing
    fireEvent.click(screen.getAllByRole("switch")[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Save Preferences" }));

    const parsed = JSON.parse(localStorage.getItem("cookie_preferences")!);
    expect(parsed.analytics).toBe(true);
    expect(parsed.marketing).toBe(false);
  });

  it("saves marketing=true when the Marketing switch is toggled on", () => {
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    fireEvent.click(screen.getAllByRole("switch")[2]!);
    fireEvent.click(screen.getByRole("button", { name: "Save Preferences" }));

    const parsed = JSON.parse(localStorage.getItem("cookie_preferences")!);
    expect(parsed.marketing).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Loading saved preferences on mount
// ---------------------------------------------------------------------------
describe("CookieConsent — loading saved preferences", () => {
  it("loads saved analytics + marketing from localStorage on mount", () => {
    localStorage.setItem(
      "cookie_preferences",
      JSON.stringify({ essential: true, analytics: true, marketing: true, savedAt: RECENT }),
    );

    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));

    const switches = screen.getAllByRole("switch");
    expect(switches[1]!.getAttribute("aria-checked")).toBe("true");
    expect(switches[2]!.getAttribute("aria-checked")).toBe("true");
  });

  it("re-reads prefs each time it opens, reflecting a decision made while it was closed", () => {
    // Simulates the banner's "Accept all": the dialog is mounted-but-closed at page load with
    // no prefs, then a decision is written to localStorage, then the visitor opens the dialog.
    render(<CookieConsent {...DEFAULT_PROPS} />);
    // First open: no prefs yet → toggles start unchecked.
    fireEvent.click(screen.getByText("Manage Cookies"));
    expect(screen.getAllByRole("switch")[1]!.getAttribute("aria-checked")).toBe("false");
    // Close, then a consent decision lands in localStorage (e.g. banner Accept all).
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    localStorage.setItem(
      "cookie_preferences",
      JSON.stringify({ essential: true, analytics: true, marketing: true, savedAt: RECENT }),
    );
    // Reopen: the dialog must reflect the freshly saved decision, not the stale mount state.
    fireEvent.click(screen.getByText("Manage Cookies"));
    const switches = screen.getAllByRole("switch");
    expect(switches[1]!.getAttribute("aria-checked")).toBe("true");
    expect(switches[2]!.getAttribute("aria-checked")).toBe("true");
  });

  it("restores saved prefs on Cancel", () => {
    localStorage.setItem(
      "cookie_preferences",
      JSON.stringify({ essential: true, analytics: true, marketing: false, savedAt: RECENT }),
    );

    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    fireEvent.click(screen.getAllByRole("switch")[1]!); // toggle analytics OFF
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    fireEvent.click(screen.getByText("Manage Cookies"));
    expect(screen.getAllByRole("switch")[1]!.getAttribute("aria-checked")).toBe("true");
  });
});

// ---------------------------------------------------------------------------
// PostHog consent — save drives opt-in/opt-out
// ---------------------------------------------------------------------------
describe("CookieConsent — PostHog consent on save", () => {
  const posthog = {
    set_config: vi.fn(),
    opt_in_capturing: vi.fn(),
    opt_out_capturing: vi.fn(),
    reset: vi.fn(),
  };

  beforeEach(() => {
    posthog.set_config.mockClear();
    posthog.opt_in_capturing.mockClear();
    posthog.opt_out_capturing.mockClear();
    posthog.reset.mockClear();
    (window as unknown as { posthog?: typeof posthog }).posthog = posthog;
  });

  it("upgrades persistence and opts in when Analytics is saved on", () => {
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    fireEvent.click(screen.getAllByRole("switch")[1]!); // Analytics on
    fireEvent.click(screen.getByRole("button", { name: "Save Preferences" }));

    expect(posthog.set_config).toHaveBeenCalledWith({ persistence: "localStorage+cookie" });
    expect(posthog.opt_in_capturing).toHaveBeenCalled();
    expect(posthog.opt_out_capturing).not.toHaveBeenCalled();
  });

  it("opts out and resets when Analytics is saved off", () => {
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    fireEvent.click(screen.getByRole("button", { name: "Save Preferences" }));

    expect(posthog.opt_out_capturing).toHaveBeenCalled();
    expect(posthog.reset).toHaveBeenCalled();
    expect(posthog.opt_in_capturing).not.toHaveBeenCalled();
  });
});
