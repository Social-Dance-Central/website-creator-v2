/**
 * The compact app footer's own chrome contracts (round-6 APP-CONSIST-2/6/7):
 * - a footer that first renders nothing (no branding, no socials) and appears once a plugin
 *   button registers in its slot still publishes `--app-footer-offset`;
 * - the folded Contact button says whether its sheet is open (`aria-expanded`), like the bell;
 * - the plugin buttons counted for folding (`footerSlotButtons`) are exactly the buttons
 *   AppPluginChrome puts in the slot.
 */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useId } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { AppFooter } from "../AppFooter";
import { AppPluginChrome } from "../AppPluginChrome";
import { APP_FOOTER_OFFSET_VAR } from "../app-footer-offset";
import { AppFooterSlotProvider, FOOTER_SLOT_PLUGINS, footerSlotButtons, useAppFooterSlot } from "../app-footer-slot";
import { resolveAppConfig } from "@/lib/public/app-config";
import type { Page } from "@/types";

const BACKEND = {
  app_backend_url: "https://abcdefghijklmnopqrst.supabase.co",
  app_backend_anon_key: "sb_publishable_x",
  app_push_public_key: "B" + "A".repeat(86),
};

const LINKS = [
  { platform: "instagram", url: "https://www.instagram.com/fest/" },
  { platform: "facebook", url: "https://www.facebook.com/fest" },
  { platform: "tiktok", url: "https://www.tiktok.com/@fest" },
  { platform: "email", url: "info@fest.test" },
];

/** A slot filler like the bell / account button: registers itself after mount. */
function Filler() {
  const slot = useAppFooterSlot();
  const id = useId();
  const want = slot?.want;
  const unwant = slot?.unwant;
  useEffect(() => {
    want?.(id);
    return () => { unwant?.(id); };
  }, [want, unwant, id]);
  return null;
}

const offset = () => document.documentElement.style.getPropertyValue(APP_FOOTER_OFFSET_VAR);

afterEach(() => { document.documentElement.style.removeProperty(APP_FOOTER_OFFSET_VAR); });

describe("AppFooter offset when the footer appears after mount (APP-CONSIST-2)", () => {
  it("publishes --app-footer-offset once a plugin button makes an otherwise empty footer render", async () => {
    const page = { id: "p", app_mode: true, show_footer_branding: false, social_links: [] } as unknown as Page;
    const { container } = render(
      <AppFooterSlotProvider available>
        <Filler />
        <AppFooter page={page} />
      </AppFooterSlotProvider>,
    );
    await waitFor(() => { expect(container.querySelector("[data-app-footer]")).not.toBeNull(); });
    await waitFor(() => { expect(offset()).toMatch(/^\d+px$/); });
  });

  it("removes it again when the footer goes away", async () => {
    const page = { id: "p", app_mode: true, show_footer_branding: false, social_links: [] } as unknown as Page;
    const view = render(
      <AppFooterSlotProvider available>
        <Filler />
        <AppFooter page={page} />
      </AppFooterSlotProvider>,
    );
    await waitFor(() => { expect(offset()).not.toBe(""); });
    view.rerender(<AppFooterSlotProvider available><AppFooter page={page} /></AppFooterSlotProvider>);
    await waitFor(() => { expect(offset()).toBe(""); });
  });
});

describe("AppFooter folded links button (APP-CONSIST-6)", () => {
  it("says whether its sheet is open", async () => {
    const page = { id: "p", app_mode: true, social_links: LINKS, ...BACKEND, app_notifications: true, app_accounts: true } as unknown as Page;
    render(<AppFooter page={page} />);
    const button = screen.getByRole("button", { name: "Contact and social links" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(button);
    await screen.findByRole("dialog", { name: "Contact and social links" });
    expect(button).toHaveAttribute("aria-expanded", "true");
  });
});

describe("footer slot plugins (APP-CONSIST-7)", () => {
  const combos = [
    { app_notifications: false, app_accounts: false },
    { app_notifications: true, app_accounts: false },
    { app_notifications: false, app_accounts: true },
    { app_notifications: true, app_accounts: true },
  ];

  it.each(combos)("counts exactly the buttons AppPluginChrome puts in the footer slot (%o)", async (flags) => {
    const page = { id: "p", app_mode: true, social_links: [], ...BACKEND, ...flags } as unknown as Page;
    const app = resolveAppConfig(page);
    const { container } = render(
      <AppFooterSlotProvider available>
        <AppPluginChrome page={page} app={app} isPreview isApp appScreen="home" useCompactFooter />
        <AppFooter page={page} />
      </AppFooterSlotProvider>,
    );
    const expected = footerSlotButtons(app);
    await waitFor(() => {
      const slot = container.querySelector("[data-app-footer-actions]");
      expect(slot?.querySelectorAll(":scope > button, :scope > * > button").length ?? 0).toBe(expected);
    });
    expect(expected).toBe(FOOTER_SLOT_PLUGINS.filter((flag) => app[flag]).length);
  });
});
