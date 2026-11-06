import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppInstallBanner } from "@/components/public/AppInstallBanner";
import { NotificationPrompt } from "../NotificationPrompt";
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";
import { CookieBanner } from "@/components/public/CookieBanner";
import { APP_FOOTER_OFFSET_BOTTOM } from "@/components/public/app-footer-offset";
import { setCookieBannerShowing, setInstallBannerShowing } from "@/lib/public/install-banner-state";
import type { PushNotifications } from "@/hooks/public/use-push-notifications";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";

function push(): PushNotifications {
  return {
    state: "default",
    shouldPrompt: true,
    isIosNonStandalone: false,
    registered: false,
    registration: "off",
    busy: false,
    outcome: null,
    enable: vi.fn(async () => undefined),
    disable: vi.fn(async () => undefined),
    dismiss: vi.fn(),
    clearOutcome: vi.fn(),
  };
}

/** Mirrors PageChrome: the banner is mounted only when the App mode setting is on. */
function renderChrome(installBanner: boolean) {
  return render(
    <PublicLanguageProvider value="en">
      {installBanner && <AppInstallBanner appName="BB26" />}
      <NotificationPrompt push={push()} />
    </PublicLanguageProvider>,
  );
}

function fireInstallEvent() {
  const event = new Event("beforeinstallprompt") as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
  event.prompt = vi.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome: "dismissed" });
  act(() => { window.dispatchEvent(event); });
}

describe("NotificationPrompt vs the install banner (APP-CONSIST-2)", () => {
  beforeEach(() => {
    localStorage.clear();
    delete window.__sdcInstallPrompt;
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ANDROID);
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  });
  afterEach(() => {
    setInstallBannerShowing(false);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("shows when the install banner setting is off (Android, not installed)", () => {
    renderChrome(false);
    expect(screen.getByText("Stay updated!")).toBeInTheDocument();
  });

  it("shows when the banner is on but the browser never fires beforeinstallprompt", () => {
    renderChrome(true);
    expect(screen.queryByRole("region", { name: /^Install/ })).not.toBeInTheDocument();
    expect(screen.getByText("Stay updated!")).toBeInTheDocument();
  });

  it("waits while the banner is visible, and returns when it is dismissed", async () => {
    const user = userEvent.setup();
    renderChrome(true);
    expect(screen.getByText("Stay updated!")).toBeInTheDocument();
    fireInstallEvent();
    expect(screen.getByRole("region", { name: /^Install/ })).toBeInTheDocument();
    expect(screen.queryByText("Stay updated!")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.queryByRole("region", { name: /^Install/ })).not.toBeInTheDocument();
    expect(screen.getByText("Stay updated!")).toBeInTheDocument();
  });

  it("returns when the banner unmounts", () => {
    const { unmount } = renderChrome(true);
    fireInstallEvent();
    expect(screen.queryByText("Stay updated!")).not.toBeInTheDocument();
    unmount();
    renderChrome(false);
    expect(screen.getByText("Stay updated!")).toBeInTheDocument();
  });
});

/** The cookie banner on a site with a tracker and no decision yet. */
function cookieBanner() {
  return (
    <CookieBanner
      effectiveColorPrimary="#3b82f6"
      effectiveColorFooterBg="#0f172a"
      effectiveColorBorder="#334155"
      effectiveColorText="#ffffff"
      effectiveColorSecondaryText="#94a3b8"
      effectiveColorButtonText="#111111"
    />
  );
}

describe("the cookie banner goes first among the bottom cards (round-6 APP-CONSIST-8)", () => {
  beforeEach(() => {
    localStorage.clear();
    delete window.__sdcInstallPrompt;
    (window as unknown as { posthog?: unknown }).posthog = { set_config: vi.fn(), opt_in_capturing: vi.fn(), opt_out_capturing: vi.fn(), reset: vi.fn() };
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ANDROID);
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  });
  afterEach(() => {
    delete (window as unknown as { posthog?: unknown }).posthog;
    setInstallBannerShowing(false);
    setCookieBannerShowing(false);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("sits above the compact app footer like the other bottom cards", () => {
    render(cookieBanner());
    expect(screen.getByRole("region", { name: "Cookie notice" }).style.bottom).toBe(APP_FOOTER_OFFSET_BOTTOM);
  });

  it("the install banner and the notifications prompt wait until a cookie choice is made", async () => {
    const user = userEvent.setup();
    render(
      <PublicLanguageProvider value="en">
        {cookieBanner()}
        <AppInstallBanner appName="BB26" />
        <NotificationPrompt push={push()} />
      </PublicLanguageProvider>,
    );
    fireInstallEvent();
    expect(screen.getByRole("region", { name: "Cookie notice" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /^Install/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Stay updated!")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Necessary only" }));
    expect(screen.queryByRole("region", { name: "Cookie notice" })).not.toBeInTheDocument();
    // Then the install banner, and the prompt after it.
    expect(screen.getByRole("region", { name: /^Install/ })).toBeInTheDocument();
    expect(screen.queryByText("Stay updated!")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.getByText("Stay updated!")).toBeInTheDocument();
  });
});
