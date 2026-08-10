/**
 * CookieConsent tests.
 * Footer "Manage Cookies" dialog. Offers only Essential + Analytics (no marketing scripts ship,
 * so no marketing category). Tests: trigger, toggles, save/cancel, localStorage persistence, and
 * that save drives PostHog opt-in/opt-out. Copy renders in English (no language provider here).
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
};

const RECENT = new Date().toISOString();

beforeEach(() => {
  localStorage.clear();
});

// ---------------------------------------------------------------------------
// Trigger button
// ---------------------------------------------------------------------------
describe("CookieConsent — trigger", () => {
  it("renders the 'Manage Cookies' trigger button", () => {
    const { getByText } = render(<CookieConsent {...DEFAULT_PROPS} />);
    expect(getByText("Manage Cookies")).toBeTruthy();
  });

  it("does not show the dialog by default", () => {
    const { queryByText } = render(<CookieConsent {...DEFAULT_PROPS} />);
    expect(queryByText("Cookie Preferences")).toBeNull();
  });

  it("opens the dialog when the trigger is clicked", () => {
    const { getByText } = render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(getByText("Manage Cookies"));
    expect(getByText("Cookie Preferences")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Dialog content
// ---------------------------------------------------------------------------
describe("CookieConsent — dialog content", () => {
  function open() {
    const result = render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(result.getByText("Manage Cookies"));
    return result;
  }

  it("renders the Essential and Analytics categories (no Marketing)", () => {
    open();
    expect(screen.getByText("Essential")).toBeTruthy();
    expect(screen.getByText("Analytics")).toBeTruthy();
    expect(screen.queryByText("Marketing")).toBeNull();
    // Two switches: Essential (disabled) + Analytics.
    expect(screen.getAllByRole("switch")).toHaveLength(2);
  });

  it("renders the Save Preferences button", () => {
    open();
    expect(screen.getByRole("button", { name: "Save Preferences" })).toBeTruthy();
  });

  it("renders the Cancel button", () => {
    open();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  });

  it("renders a privacy policy link when a URL is provided", () => {
    render(<CookieConsent {...DEFAULT_PROPS} privacyPolicyUrl="https://example.com/privacy" />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    const link = screen.getByRole("link", { name: "Privacy Policy" });
    expect(link.getAttribute("href")).toBe("https://example.com/privacy");
  });
});

// ---------------------------------------------------------------------------
// Save behavior
// ---------------------------------------------------------------------------
describe("CookieConsent — save preferences", () => {
  it("closes the dialog after saving", () => {
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    fireEvent.click(screen.getByRole("button", { name: "Save Preferences" }));
    expect(screen.queryByText("Cookie Preferences")).toBeNull();
  });

  it("persists preferences to localStorage on save (marketing always false)", () => {
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    fireEvent.click(screen.getByRole("button", { name: "Save Preferences" }));

    const raw = localStorage.getItem("cookie_preferences");
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed.essential).toBe(true);
    expect(parsed.marketing).toBe(false);
    expect(typeof parsed.savedAt).toBe("string");
  });

  it("saves analytics=true when the Analytics switch is toggled on before saving", () => {
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));

    // switches[0] = Essential (disabled), switches[1] = Analytics
    const switches = screen.getAllByRole("switch");
    fireEvent.click(switches[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Save Preferences" }));

    const parsed = JSON.parse(localStorage.getItem("cookie_preferences")!);
    expect(parsed.analytics).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Cancel behavior
// ---------------------------------------------------------------------------
describe("CookieConsent — cancel", () => {
  it("closes the dialog when Cancel is clicked", () => {
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Cookie Preferences")).toBeNull();
  });

  it("resets the Analytics toggle to false when Cancel is clicked with no saved prefs", () => {
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));

    const switches = screen.getAllByRole("switch");
    fireEvent.click(switches[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    fireEvent.click(screen.getByText("Manage Cookies"));
    const switchesAfter = screen.getAllByRole("switch");
    expect(switchesAfter[1]!.getAttribute("aria-checked")).toBe("false");
  });
});

// ---------------------------------------------------------------------------
// LocalStorage persistence — loading saved prefs on mount
// ---------------------------------------------------------------------------
describe("CookieConsent — loading saved preferences", () => {
  it("loads saved analytics=true from localStorage on mount", () => {
    localStorage.setItem(
      "cookie_preferences",
      JSON.stringify({ essential: true, analytics: true, marketing: false, savedAt: RECENT }),
    );

    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));

    const switches = screen.getAllByRole("switch");
    expect(switches[1]!.getAttribute("aria-checked")).toBe("true");
  });

  it("restores saved prefs on Cancel when saved prefs exist", () => {
    localStorage.setItem(
      "cookie_preferences",
      JSON.stringify({ essential: true, analytics: true, marketing: false, savedAt: RECENT }),
    );

    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));

    const switches = screen.getAllByRole("switch");
    fireEvent.click(switches[1]!); // toggle analytics OFF
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    fireEvent.click(screen.getByText("Manage Cookies"));
    const switchesAfter = screen.getAllByRole("switch");
    expect(switchesAfter[1]!.getAttribute("aria-checked")).toBe("true");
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

  afterEach(() => {
    delete (window as unknown as { posthog?: typeof posthog }).posthog;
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
    // Analytics defaults off; save directly.
    fireEvent.click(screen.getByRole("button", { name: "Save Preferences" }));

    expect(posthog.opt_out_capturing).toHaveBeenCalled();
    expect(posthog.reset).toHaveBeenCalled();
    expect(posthog.opt_in_capturing).not.toHaveBeenCalled();
  });
});
