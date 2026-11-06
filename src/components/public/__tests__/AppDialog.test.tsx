/**
 * Keyboard and ARIA behaviour of AppDialog, the one modal of the festival app's overlays: focus moves in
 * and is trapped (Tab cycles), Escape and a tap outside close it, focus returns to the opener, the page
 * behind is inert, two dialogs never stack, and the real overlays (the Accounts sheet and the announcement
 * popup) get all of it.
 */
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

/** Tab once and expect focus to end up inside the dialog (Base UI's wrap-around guards redirect asynchronously). */
async function tabInside(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, shift = false) {
  await user.tab({ shift });
  await waitFor(() => { expect(dialog.contains(document.activeElement)).toBe(true); });
}

import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import { AppDialog } from "../AppDialog";
import { AccountSheet } from "../account/AccountSheet";
import { NotificationPopup } from "../notifications/NotificationPopup";
import { PublicLanguageProvider } from "../PublicLanguageContext";
import type { AccountApi } from "@/lib/public/attendee-account";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";

function Page() {
  const [open, setOpen] = useState(false);
  return (
    <div data-theme-root>
      <button type="button" onClick={() => { setOpen(true); }}>Open</button>
      <a href="#behind">Behind</a>
      {open && (
        <AppDialog onClose={() => { setOpen(false); }} label="Test dialog">
          <button type="button">First</button>
          <input aria-label="Name" />
          <button type="button">Last</button>
        </AppDialog>
      )}
    </div>
  );
}

describe("AppDialog", () => {
  it("moves focus in, traps Tab inside, closes on Escape and returns focus to the opener", async () => {
    const user = userEvent.setup();
    render(<Page />);
    const opener = screen.getByRole("button", { name: "Open" });
    await user.click(opener);
    const dialog = await screen.findByRole("dialog", { name: "Test dialog" });
    // The first field takes focus.
    await waitFor(() => { expect(screen.getByLabelText("Name")).toHaveFocus(); });
    // Tab cycles within the dialog and never reaches the page behind.
    const seen = new Set<Element | null>();
    for (let i = 0; i < 8; i++) {
      await tabInside(user, dialog);
      seen.add(document.activeElement);
    }
    await tabInside(user, dialog, true);
    expect(seen.size).toBeGreaterThan(1);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("makes the page behind inert while it is open and closes on a tap outside", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole("button", { name: "Open" }));
    await screen.findByRole("dialog");
    // Hidden from assistive technology (and not reachable) while the dialog is open.
    expect(screen.queryByRole("link", { name: "Behind" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("dialog").parentElement as HTMLElement);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Behind" })).toBeInTheDocument();
  });

  it("never shows two dialogs at once: the one opened last wins and the earlier one returns after it", async () => {
    const user = userEvent.setup();
    function Two() {
      const [second, setSecond] = useState(false);
      return (
        <div data-theme-root>
          <AppDialog onClose={() => undefined} label="Sheet">
            <button type="button" onClick={() => { setSecond(true); }}>Raise popup</button>
          </AppDialog>
          {second && (
            <AppDialog onClose={() => { setSecond(false); }} label="Popup">
              <button type="button">Got it</button>
            </AppDialog>
          )}
        </div>
      );
    }
    render(<Two />);
    await user.click(await screen.findByRole("button", { name: "Raise popup" }));
    expect(await screen.findByRole("dialog", { name: "Popup" })).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    await user.keyboard("{Escape}");
    expect(await screen.findByRole("dialog", { name: "Sheet" })).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("has no accessibility violations", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole("button", { name: "Open" }));
    // (The dialog itself: Base UI's own off-screen focus guards are not part of what we render.)
    expect(await axe(await screen.findByRole("dialog"))).toHaveNoViolations();
  });
});

describe("the app overlays on AppDialog", () => {
  const accountApi = {
    account: null,
    onChange: () => () => undefined,
    pendingSignIn: () => null,
    countDevices: async () => 0,
  } as unknown as AccountApi;

  it("the Accounts sheet traps focus, closes on Escape, restores focus and passes axe", async () => {
    const user = userEvent.setup();
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <PublicLanguageProvider value="en">
          <div data-theme-root>
            <button type="button" onClick={() => { setOpen(true); }}>Account</button>
            {open && <AccountSheet api={accountApi} account={null} onClose={() => { setOpen(false); }} />}
          </div>
        </PublicLanguageProvider>
      );
    }
    render(<Host />);
    const opener = screen.getByRole("button", { name: "Account" });
    await user.click(opener);
    const dialog = await screen.findByRole("dialog", { name: "Sign in" });
    await waitFor(() => { expect(screen.getByLabelText("Email")).toHaveFocus(); });
    for (let i = 0; i < 6; i++) await tabInside(user, dialog);
    expect(await axe(dialog)).toHaveNoViolations();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("the announcement popup takes focus, closes on Escape and returns focus", async () => {
    const user = userEvent.setup();
    const listeners = new Set<(e: MessageEvent) => void>();
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        addEventListener: (_: string, l: (e: MessageEvent) => void) => listeners.add(l),
        removeEventListener: (_: string, l: (e: MessageEvent) => void) => listeners.delete(l),
      },
    });
    try {
      const backend = { url: "https://x.supabase.co", anonKey: "k" } as unknown as AppBackendPublic;
      const { unmount } = render(
        <PublicLanguageProvider value="en">
          <div data-theme-root>
            <button type="button">Menu</button>
            <NotificationPopup appName="Fest" backend={backend} />
          </div>
        </PublicLanguageProvider>,
      );
      const opener = screen.getByRole("button", { name: "Menu" });
      opener.focus();
      act(() => {
        for (const l of listeners) l({ data: { type: "PUSH_RECEIVED", title: "Doors open", body: "Come in", kind: "urgent" } } as MessageEvent);
      });
      const dialog = await screen.findByRole("dialog");
      await waitFor(() => { expect(screen.getByRole("button", { name: "Got it!" })).toHaveFocus(); });
      for (let i = 0; i < 4; i++) await tabInside(user, dialog);
      expect(await axe(dialog)).toHaveNoViolations();
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(opener).toHaveFocus();
      unmount();
    } finally {
      Reflect.deleteProperty(navigator, "serviceWorker");
    }
  });
});
