import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PublicLanguageProvider } from "../PublicLanguageContext";
import { AppInstallBanner, INSTALL_BANNER_DISMISSED_KEY, installPlatform } from "../AppInstallBanner";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const INSTAGRAM = `${IPHONE} Instagram 300.0`;

describe("installPlatform", () => {
  it("offers Android and iOS flows on phones only", () => {
    expect(installPlatform({ userAgent: ANDROID }, false)).toBe("android");
    expect(installPlatform({ userAgent: IPHONE }, false)).toBe("ios");
    // iPadOS masquerades as a Mac; touch points reveal it.
    expect(installPlatform({ userAgent: DESKTOP, maxTouchPoints: 5 }, false)).toBe("ios");
  });

  it("never on desktop, inside the installed app or in in-app browsers", () => {
    expect(installPlatform({ userAgent: DESKTOP, maxTouchPoints: 0 }, false)).toBeNull();
    expect(installPlatform({ userAgent: ANDROID }, true)).toBeNull();
    expect(installPlatform({ userAgent: INSTAGRAM }, false)).toBeNull();
  });
});

describe("AppInstallBanner", () => {
  let ua: string;

  beforeEach(() => {
    localStorage.clear();
    ua = ANDROID;
    vi.spyOn(navigator, "userAgent", "get").mockImplementation(() => ua);
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    delete window.__sdcInstallPrompt;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function installEvent(outcome: "accepted" | "dismissed") {
    const event = new Event("beforeinstallprompt") as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
    event.prompt = vi.fn().mockResolvedValue(undefined);
    event.userChoice = Promise.resolve({ outcome });
    return event;
  }

  it("Android: shows Install once the browser offers it and opens its dialog", async () => {
    const user = userEvent.setup();
    render(<AppInstallBanner appName="BB 2026" />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const event = installEvent("accepted");
    act(() => { window.dispatchEvent(event); });
    expect(screen.getByRole("dialog", { name: "Install BB 2026" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Install" }));
    expect(event.prompt).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Android: uses an install event captured before React loaded", () => {
    window.__sdcInstallPrompt = installEvent("dismissed");
    render(<AppInstallBanner appName="BB 2026" />);
    expect(screen.getByRole("button", { name: "Install" })).toBeInTheDocument();
  });

  it("iPhone: shows the Share → Add to Home Screen steps after a moment", () => {
    vi.useFakeTimers();
    ua = IPHONE;
    render(<AppInstallBanner appName="BB 2026" />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2500); });
    expect(screen.getByText(/Add to Home Screen/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Install" })).not.toBeInTheDocument();
  });

  it("iPhone: the Share icon has a translated accessible name and the app name is inserted literally", () => {
    vi.useFakeTimers();
    ua = IPHONE;
    render(
      <PublicLanguageProvider value="es">
        <AppInstallBanner appName="Fiesta $& $1" />
      </PublicLanguageProvider>,
    );
    act(() => { vi.advanceTimersByTime(2500); });
    expect(screen.getByLabelText("Compartir")).toBeInTheDocument();
    expect(screen.queryByLabelText("Share")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-label", "Instala Fiesta $& $1");
  });

  it("'Not now' hides it and keeps it hidden on the next visit", async () => {
    const user = userEvent.setup();
    const view = render(<AppInstallBanner appName="BB 2026" />);
    act(() => { window.dispatchEvent(installEvent("dismissed")); });
    await user.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(localStorage.getItem(INSTALL_BANNER_DISMISSED_KEY)).not.toBeNull();

    view.unmount();
    render(<AppInstallBanner appName="BB 2026" />);
    act(() => { window.dispatchEvent(installEvent("dismissed")); });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("stays hidden on desktop even when Chrome offers an install", () => {
    ua = DESKTOP;
    render(<AppInstallBanner appName="BB 2026" />);
    act(() => { window.dispatchEvent(installEvent("dismissed")); });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
