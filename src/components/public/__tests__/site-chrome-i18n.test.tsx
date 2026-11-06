/**
 * APP-CONSIST-16: the site chrome's accessible names (menu button, submenu toggles,
 * language switchers, cookie banner, gallery arrows and lightbox) come from ui-strings
 * in the page language, like the app chrome right next to them. English reads as before
 * (the components' own tests pin it); here Spanish.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { Section } from "@/types";
import { PublicLanguageProvider } from "../PublicLanguageContext";
import { CookieBanner } from "../CookieBanner";
import { FloatingLanguageSwitcher } from "../FloatingLanguageSwitcher";
import { LanguageSwitcher } from "../navigation/LanguageSwitcher";
import { MobileMenu } from "../navigation/MobileMenu";
import { NavigationHeader } from "../navigation/NavigationHeader";
import EnhancedGallerySection from "../sections/EnhancedGallerySection";

const es = (node: ReactNode) => (
  <MemoryRouter>
    <PublicLanguageProvider value="es">{node}</PublicLanguageProvider>
  </MemoryRouter>
);

afterEach(() => {
  delete (window as unknown as { posthog?: unknown }).posthog;
  localStorage.clear();
});

describe("site chrome accessible names in the page language", () => {
  it("navbar: the menu button", () => {
    const sections = [{ id: "about", label: "Sobre", type: "about", show: true, navigation_mode: "menu", layout: "card", background_type: "default", content: {} }] as unknown as Section[];
    render(es(<NavigationHeader sections={sections} />));
    fireEvent.click(screen.getByRole("button", { name: "Abrir menú" }));
    expect(screen.getByRole("button", { name: "Cerrar menú" })).toBeInTheDocument();
  });

  it("mobile menu: the submenu toggle", () => {
    const child = { id: "venue", label: "Lugar", type: "scroll", target: "venue" } as const;
    render(es(
      <MobileMenu
        navItems={[{ id: "info", label: "Info", type: "scroll", target: "info", children: [child] }]}
        textColor="#fff"
        isPreview={false}
        onNavClick={vi.fn()}
        onClose={vi.fn()}
      />,
    ));
    expect(screen.getByRole("button", { name: "Mostrar u ocultar el submenú de Info" })).toBeInTheDocument();
  });

  it("language switchers", () => {
    render(es(
      <>
        <LanguageSwitcher currentLanguage="es" enabledLanguages={["en", "es"]} onLanguageChange={vi.fn()} />
        <FloatingLanguageSwitcher currentLanguage="es" enabledLanguages={["en", "es"]} onLanguageChange={vi.fn()} />
      </>,
    ));
    expect(screen.getByRole("button", { name: "Seleccionar idioma" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cambiar idioma" })).toBeInTheDocument();
  });

  it("cookie banner", () => {
    (window as unknown as { posthog?: unknown }).posthog = { set_config: vi.fn(), opt_in_capturing: vi.fn(), opt_out_capturing: vi.fn(), reset: vi.fn() };
    render(es(
      <CookieBanner
        effectiveColorPrimary="#3b82f6"
        effectiveColorFooterBg="#0f172a"
        effectiveColorBorder="#334155"
        effectiveColorText="#ffffff"
        effectiveColorSecondaryText="#94a3b8"
        effectiveColorButtonText="#111111"
      />,
    ));
    expect(screen.getByRole("region", { name: "Aviso de cookies" })).toBeInTheDocument();
  });

  it("gallery arrows and lightbox", () => {
    const images = [{ url: "https://example.com/1.jpg", altText: "Uno" }, { url: "https://example.com/2.jpg", altText: "Dos" }];
    const { container, unmount } = render(es(<EnhancedGallerySection images={images} layout="strip" />));
    expect(screen.getByLabelText("Desplazar a la izquierda")).toBeInTheDocument();
    expect(screen.getByLabelText("Desplazar a la derecha")).toBeInTheDocument();
    unmount();
    const grid = render(es(<EnhancedGallerySection images={images} layout="grid" />));
    fireEvent.click(grid.container.querySelector(".cursor-pointer") ?? container);
    expect(screen.getByLabelText("Cerrar la imagen ampliada")).toBeInTheDocument();
    expect(screen.getByLabelText("Imagen anterior")).toBeInTheDocument();
    expect(screen.getByLabelText("Imagen siguiente")).toBeInTheDocument();
  });
});
