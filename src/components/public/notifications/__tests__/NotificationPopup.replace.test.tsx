/**
 * Round-6 APP-CONSIST-12: a second push arriving while the popup shows one announcement
 * replaces it. The replaced announcement was on screen (reported shown, so never bannered),
 * so it is reported read too: the bell must not keep counting it.
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationPopup } from "../NotificationPopup";
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";

const FIRST = "11111111-1111-4111-8111-111111111111";
const SECOND = "22222222-2222-4222-8222-222222222222";

const listeners = new Set<(e: MessageEvent) => void>();
const push = (id: string, title: string) => {
  act(() => {
    for (const l of listeners) l({ data: { type: "PUSH_RECEIVED", id, title, body: "" } } as MessageEvent);
  });
};

beforeEach(() => {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      addEventListener: (_: string, l: (e: MessageEvent) => void) => listeners.add(l),
      removeEventListener: (_: string, l: (e: MessageEvent) => void) => listeners.delete(l),
    },
  });
});

afterEach(() => {
  cleanup(); // unmount before the stub goes away (the popup removes its listener)
  listeners.clear();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

describe("NotificationPopup replacing an announcement", () => {
  it("reports the replaced announcement read, and the new one read when closed", async () => {
    const onShown = vi.fn();
    const onRead = vi.fn();
    const backend = { url: "https://x.supabase.co", anonKey: "k" } as unknown as AppBackendPublic;
    render(
      <PublicLanguageProvider value="en">
        <div data-theme-root>
          <NotificationPopup appName="Fest" backend={backend} onShown={onShown} onRead={onRead} />
        </div>
      </PublicLanguageProvider>,
    );
    push(FIRST, "Doors open");
    expect(await screen.findByRole("dialog", { name: "Doors open" })).toBeInTheDocument();
    expect(onRead).not.toHaveBeenCalled();

    push(SECOND, "Room change");
    expect(await screen.findByRole("dialog", { name: "Room change" })).toBeInTheDocument();
    expect(onShown).toHaveBeenCalledWith(FIRST);
    expect(onShown).toHaveBeenCalledWith(SECOND);
    expect(onRead).toHaveBeenCalledWith(FIRST);
    expect(onRead).not.toHaveBeenCalledWith(SECOND);

    await userEvent.click(screen.getByRole("button", { name: "Got it!" }));
    expect(onRead).toHaveBeenLastCalledWith(SECOND);
    expect(onRead).toHaveBeenCalledTimes(2);
  });

  it("does not report anything read when the same announcement arrives twice", async () => {
    const onRead = vi.fn();
    const backend = { url: "https://x.supabase.co", anonKey: "k" } as unknown as AppBackendPublic;
    render(
      <PublicLanguageProvider value="en">
        <div data-theme-root>
          <NotificationPopup appName="Fest" backend={backend} onRead={onRead} />
        </div>
      </PublicLanguageProvider>,
    );
    push(FIRST, "Doors open");
    push(FIRST, "Doors open");
    expect(await screen.findByRole("dialog", { name: "Doors open" })).toBeInTheDocument();
    expect(onRead).not.toHaveBeenCalled();
  });
});
