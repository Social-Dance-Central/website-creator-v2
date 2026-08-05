/**
 * CookieConsent tests.
 * Tests: dialog trigger, toggle switches, save/cancel behavior, localStorage persistence.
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

  it("renders the Essential, Analytics, and Marketing categories", () => {
    open();
    expect(screen.getByText("Essential")).toBeTruthy();
    expect(screen.getByText("Analytics")).toBeTruthy();
    expect(screen.getByText("Marketing")).toBeTruthy();
  });

  it("renders the Save Preferences button", () => {
    open();
    expect(screen.getByRole("button", { name: "Save Preferences" })).toBeTruthy();
  });

  it("renders the Cancel button", () => {
    open();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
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

  it("persists preferences to localStorage on save", () => {
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    fireEvent.click(screen.getByRole("button", { name: "Save Preferences" }));

    const raw = localStorage.getItem("cookie_preferences");
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed.essential).toBe(true);
    expect(typeof parsed.savedAt).toBe("string");
  });

  it("saves analytics=true when the Analytics switch is toggled on before saving", () => {
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));

    // Find the Analytics switch and toggle it
    const switches = screen.getAllByRole("switch");
    // switches[0] = Essential (disabled), switches[1] = Analytics, switches[2] = Marketing
    fireEvent.click(switches[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Save Preferences" }));

    const parsed = JSON.parse(localStorage.getItem("cookie_preferences")!);
    // analytics was toggled from false → true
    expect(parsed.analytics).toBe(true);
  });

  it("saves marketing=true when the Marketing switch is toggled on before saving", () => {
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));

    const switches = screen.getAllByRole("switch");
    fireEvent.click(switches[2]!);
    fireEvent.click(screen.getByRole("button", { name: "Save Preferences" }));

    const parsed = JSON.parse(localStorage.getItem("cookie_preferences")!);
    expect(parsed.marketing).toBe(true);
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

  it("resets toggles to false when Cancel is clicked with no saved prefs", () => {
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));

    // Toggle Analytics on
    const switches = screen.getAllByRole("switch");
    fireEvent.click(switches[1]!);

    // Cancel — should revert to false
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    // Reopen to verify state: aria-checked should be false after revert
    fireEvent.click(screen.getByText("Manage Cookies"));
    const switchesAfter = screen.getAllByRole("switch");
    // aria-checked=false means the switch is off
    expect(switchesAfter[1]!.getAttribute("aria-checked")).toBe("false");
  });
});

// ---------------------------------------------------------------------------
// LocalStorage persistence — loading saved prefs on mount
// ---------------------------------------------------------------------------
describe("CookieConsent — loading saved preferences", () => {
  it("loads saved analytics=true from localStorage on mount", () => {
    const prefs = {
      essential: true,
      analytics: true,
      marketing: false,
      savedAt: new Date().toISOString(),
    };
    localStorage.setItem("cookie_preferences", JSON.stringify(prefs));

    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));

    const switches = screen.getAllByRole("switch");
    // Analytics switch should be checked: aria-checked="true"
    expect(switches[1]!.getAttribute("aria-checked")).toBe("true");
  });

  it("loads saved marketing=true from localStorage on mount", () => {
    const prefs = {
      essential: true,
      analytics: false,
      marketing: true,
      savedAt: new Date().toISOString(),
    };
    localStorage.setItem("cookie_preferences", JSON.stringify(prefs));

    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));

    const switches = screen.getAllByRole("switch");
    expect(switches[2]!.getAttribute("aria-checked")).toBe("true");
  });

  it("restores saved prefs on Cancel when saved prefs exist", () => {
    const prefs = {
      essential: true,
      analytics: true,
      marketing: false,
      savedAt: new Date().toISOString(),
    };
    localStorage.setItem("cookie_preferences", JSON.stringify(prefs));

    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));

    // Toggle analytics OFF
    const switches = screen.getAllByRole("switch");
    fireEvent.click(switches[1]!);

    // Cancel should restore analytics=true
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    // Reopen and verify: analytics should be back to checked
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
  };

  beforeEach(() => {
    posthog.set_config.mockClear();
    posthog.opt_in_capturing.mockClear();
    posthog.opt_out_capturing.mockClear();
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

  it("opts out when Analytics is saved off", () => {
    render(<CookieConsent {...DEFAULT_PROPS} />);
    fireEvent.click(screen.getByText("Manage Cookies"));
    // Analytics defaults off; save directly.
    fireEvent.click(screen.getByRole("button", { name: "Save Preferences" }));

    expect(posthog.opt_out_capturing).toHaveBeenCalled();
    expect(posthog.opt_in_capturing).not.toHaveBeenCalled();
  });
});
