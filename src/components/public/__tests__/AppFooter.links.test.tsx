import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { AppFooter, foldsFooterLinks } from "../AppFooter";
import { PublicLanguageProvider } from "../PublicLanguageContext";
import { isWhatsAppGroupLink, socialPlatformLabel } from "../social-icons";
import { APP_UI_STRINGS } from "@/lib/public/ui-strings-app";
import type { Page } from "@/types";

const GROUP_URL = "https://chat.whatsapp.com/HVDl63DWHhb7U0Skn4guzy";
const LINKS = [
  { platform: "whatsapp", url: GROUP_URL },
  { platform: "instagram", url: "https://www.instagram.com/fest/" },
  { platform: "facebook", url: "https://www.facebook.com/fest" },
  { platform: "email", url: "info@fest.test" },
];

/** An app page with both plugin buttons (bell + account) ready, as on Bachata Beyond. */
function appPage(over: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    app_mode: true,
    app_notifications: true,
    app_accounts: true,
    app_backend_url: "https://abcdefghijklmnopqrst.supabase.co",
    app_backend_anon_key: "sb_publishable_x",
    app_push_public_key: "B" + "A".repeat(86),
    social_links: LINKS,
    ...over,
  } as unknown as Page;
}

describe("AppFooter folds its links when the row would not fit", () => {
  it("folds only past four round buttons, and never a single link", () => {
    expect(foldsFooterLinks(2, 4)).toBe(true);
    expect(foldsFooterLinks(2, 3)).toBe(true);
    expect(foldsFooterLinks(2, 2)).toBe(false);
    expect(foldsFooterLinks(0, 4)).toBe(false);
    expect(foldsFooterLinks(0, 5)).toBe(true);
    expect(foldsFooterLinks(4, 1)).toBe(false);
  });

  it("keeps the links as their own buttons when they fit", () => {
    render(<AppFooter page={appPage({ app_notifications: false, app_accounts: false })} />);
    expect(screen.getByRole("link", { name: "Instagram" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Contact and social links" })).not.toBeInTheDocument();
  });

  it("icons look (default): the first two links' icons stacked, +N for the rest, opening a sheet that lists them all", async () => {
    const user = userEvent.setup();
    render(<AppFooter page={appPage()} />);
    expect(screen.queryByRole("link", { name: "Instagram" })).not.toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Contact and social links" });
    expect(button).toHaveAttribute("data-app-footer-links", "icons");
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(button).toHaveTextContent("+2");
    expect(button.querySelectorAll("svg")).toHaveLength(2);

    await user.click(button);
    const sheet = await screen.findByRole("dialog", { name: "Contact and social links" });
    expect(sheet).not.toHaveTextContent(/follow/i);
    expect(within(sheet).getByRole("link", { name: "WhatsApp group" })).toHaveAttribute("href", GROUP_URL);
    expect(within(sheet).getByRole("link", { name: "Instagram" })).toHaveAttribute("target", "_blank");
    expect(within(sheet).getByRole("link", { name: "Facebook" })).toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: "Email" })).toHaveAttribute("href", "mailto:info@fest.test");

    await user.click(within(sheet).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("contact look: a translated \"Contact\" label whose accessible name starts with it", () => {
    render(<PublicLanguageProvider value="es"><AppFooter page={appPage({ app_footer_links: "contact" } as Partial<Page>)} /></PublicLanguageProvider>);
    const button = screen.getByRole("button", { name: "Contacto y redes sociales" });
    expect(button).toHaveAttribute("data-app-footer-links", "contact");
    expect(button).toHaveTextContent("Contacto");
  });

  it("an unfolded WhatsApp group link is named as a group too", () => {
    render(<AppFooter page={appPage({ app_notifications: false, app_accounts: false, social_links: LINKS.slice(0, 2) })} />);
    expect(screen.getByRole("link", { name: "WhatsApp group" })).toBeInTheDocument();
  });
});

describe("WhatsApp group links", () => {
  it("tells a group invite from a chat with one number", () => {
    expect(isWhatsAppGroupLink("https://chat.whatsapp.com/abc")).toBe(true);
    expect(isWhatsAppGroupLink("chat.whatsapp.com/abc")).toBe(true);
    expect(isWhatsAppGroupLink("https://wa.me/34600000000")).toBe(false);
    expect(socialPlatformLabel("whatsapp", "de", "https://chat.whatsapp.com/abc")).toBe("WhatsApp-Gruppe");
    expect(socialPlatformLabel("whatsapp", "de", "https://wa.me/1")).toBe("WhatsApp");
    expect(socialPlatformLabel("whatsapp", "de")).toBe("WhatsApp");
  });

  it("the new strings cover all eight app languages", () => {
    for (const key of ["appFooterLinks", "appFooterContact", "socialWhatsAppGroup"] as const) {
      expect(Object.keys(APP_UI_STRINGS[key]).sort(), key).toEqual(["ca", "de", "en", "es", "fr", "it", "nl", "pt"]);
    }
  });
});
