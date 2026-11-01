import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { AppFooter } from "../AppFooter";
import { AppMenu } from "../AppMenu";
import { PublicLanguageProvider } from "../PublicLanguageContext";
import PageMenuSection from "../sections/PageMenuSection";
import { socialPlatformLabel } from "../social-icons";
import { APP_UI_STRINGS } from "@/lib/public/ui-strings-app";
import type { EffectiveColors, Page, Section, StyleSettings } from "@/types";

const node = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, type: "metadata", label: id, show: true, sort_order: 0, layout: "card", navigation_mode: "page", content: {}, ...extra }) as unknown as Section;
const SECTIONS = [node("Info", { page_slug: "info" }), node("Venue", { page_slug: "venue", parent_section_id: "Info" })];
const menuProps = {
  page: { id: "p", sections: SECTIONS } as unknown as Page,
  sections: SECTIONS,
  effectiveColors: {} as EffectiveColors,
  styleSettings: { animationStyle: "none" } as StyleSettings,
};

describe("app chrome accessible names go through ui-strings", () => {
  it("AppMenu: translated nav label (en default, es in Spanish)", () => {
    const { unmount } = render(<MemoryRouter><AppMenu {...menuProps} /></MemoryRouter>);
    expect(screen.getByRole("navigation", { name: "App menu" })).toBeInTheDocument();
    unmount();
    render(<MemoryRouter><PublicLanguageProvider value="es"><AppMenu {...menuProps} /></PublicLanguageProvider></MemoryRouter>);
    expect(screen.getByRole("navigation", { name: "Menú de la app" })).toBeInTheDocument();
  });

  it("PageMenuSection: translated nav label", () => {
    render(
      <MemoryRouter>
        <PublicLanguageProvider value="ca">
          <PageMenuSection parentId="Info" menuStyle="glass" {...menuProps} />
        </PublicLanguageProvider>
      </MemoryRouter>,
    );
    expect(screen.getByRole("navigation", { name: "Menú de la pàgina" })).toBeInTheDocument();
  });

  it("AppFooter: social links are named by a human label, not the stored platform id", () => {
    const page = {
      id: "p",
      social_links: [
        { platform: "instagram", url: "https://instagram.com/x" },
        { platform: "email", url: "hi@fest.test" },
      ],
    } as unknown as Page;
    render(<PublicLanguageProvider value="es"><AppFooter page={page} /></PublicLanguageProvider>);
    expect(screen.getByRole("link", { name: "Instagram" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Correo electrónico" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "instagram" })).not.toBeInTheDocument();
  });

  it("socialPlatformLabel: brands are language-independent, unknown ids pass through", () => {
    expect(socialPlatformLabel("youtube", "de")).toBe("YouTube");
    expect(socialPlatformLabel("twitter", undefined)).toBe("X (Twitter)");
    expect(socialPlatformLabel("email", "de")).toBe("E-Mail");
    expect(socialPlatformLabel("mastodon", "en")).toBe("mastodon");
  });

  it("the new keys cover all eight app languages", () => {
    for (const key of ["appMenuLabel", "pageMenuLabel", "appShareIcon", "socialEmail"] as const) {
      expect(Object.keys(APP_UI_STRINGS[key]).sort(), key).toEqual(["ca", "de", "en", "es", "fr", "it", "nl", "pt"]);
    }
  });
});
