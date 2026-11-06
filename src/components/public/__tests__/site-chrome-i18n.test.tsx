/**
 * APP-CONSIST-16: the site chrome's accessible names (menu button, submenu toggles,
 * language switchers, cookie banner, gallery arrows and lightbox) come from ui-strings
 * in the page language, like the app chrome right next to them. English reads as before
 * (the components' own tests pin it); here Spanish.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { PublicLanguageProvider } from "../PublicLanguageContext";
import { CookieBanner } from "../CookieBanner";
import { FloatingLanguageSwitcher } from "../FloatingLanguageSwitcher";
import { LanguageSwitcher } from "../navigation/LanguageSwitcher";
import { MobileMenu } from "../navigation/MobileMenu";
import { NavigationHeader } from "../navigation/NavigationHeader";
import EnhancedGallerySection from "../sections/EnhancedGallerySection";
import FormSection from "../sections/FormSection";
import VideoSection from "../sections/VideoSection";
import ScheduleTutorial from "../sections/schedule/ScheduleTutorial";
import { HeroScrollIndicator } from "../hero/HeroScrollIndicator";
import { HeroSection } from "../hero/HeroSection";
import { StackedLayout } from "../hero/layouts/StackedLayout";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import type { Page, Section, StyleSettings } from "@/types";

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
    // The visible counter (APP-CONSIST-4): "1 de 2", not "1 of 2".
    expect(screen.getByText("1 de 2")).toBeInTheDocument();
  });
});

const STYLE: StyleSettings = {
  animationStyle: "none",
  animationSpeed: "normal",
  ctaAnimationType: "none",
  floatingCtaAnimationType: "none",
  bottomCtaAnimationType: "none",
  sectionAnimationType: "none",
  cardBorderRadius: "md",
  cardShadowIntensity: "normal",
  gradientDirection: "to-br",
  buttonStyle: "solid",
  buttonAnimationType: "none",
  buttonAnimationDefault: false,
  fontHeading: "Inter",
  fontBody: "Inter",
};

function HeroHarness({ page }: { page: Page }) {
  const effectiveColors = useEffectiveColors(page);
  return <HeroSection page={page} effectiveColors={effectiveColors} styleSettings={STYLE} />;
}

describe("the rest of the site chrome in the page language (round-6 APP-CONSIST-4)", () => {
  it("names the close button of the site's dialogs (ui/dialog) in the page language", async () => {
    render(es(<ScheduleTutorial open onClose={vi.fn()} container={document.body} inHeader />));
    expect(await screen.findByRole("button", { name: "Cerrar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
  });

  it("form file field: \"Elegir archivo\"", () => {
    render(es(<FormSection fields={[{ id: "cv", label: "CV", type: "file" }]} />));
    expect(screen.getByRole("button", { name: /Elegir archivo/ })).toBeInTheDocument();
  });

  it("navbar: the default Home link and the logo's fallback alt", () => {
    render(es(<NavigationHeader sections={[]} showHomeNavLink logo="https://example.com/logo.png" />));
    expect(screen.getAllByText("Inicio").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("img", { name: "Logotipo" }).length).toBeGreaterThan(0);
  });

  it("compact language switcher: its tooltip", () => {
    render(es(<LanguageSwitcher currentLanguage="es" enabledLanguages={["en", "es"]} onLanguageChange={vi.fn()} displayStyle="compact" />));
    expect(screen.getByRole("button", { name: "Cambiar idioma" })).toHaveAttribute("title", "Actual: Español. Haz clic para cambiar.");
  });

  it("hero: the scroll button, the logo alt and the stacked image alt", () => {
    render(es(<HeroScrollIndicator />));
    expect(screen.getByRole("button", { name: "Ir a la siguiente sección" })).toBeInTheDocument();

    const page = { id: "p1", owner_id: "o1", title: "", hero_layout: "centered", show_hero_logo: true, logo: "https://example.com/logo.png" } as unknown as Page;
    const hero = render(es(<HeroHarness page={page} />));
    expect(hero.getAllByRole("img", { name: "Logotipo" }).length).toBeGreaterThan(0);
    hero.unmount();

    render(es(
      <StackedLayout
        {...({
          page: { title: "" } as Page,
          heightClass: "",
          showMediaCard: true,
          hasMedia: true,
          animationClass: "",
          animationSpeedClass: "",
          fontHeading: "Inter",
          headingColor: "#000",
          taglineColor: "#000",
          effectiveHeroImage: "https://example.com/hero.jpg",
        } as unknown as Parameters<typeof StackedLayout>[0])}
      />,
    ));
    expect(screen.getByRole("img", { name: "Imagen principal" })).toBeInTheDocument();
  });

  it("video embed: the frame title", () => {
    const { container } = render(es(<VideoSection videoUrl="https://www.youtube.com/watch?v=dQw4w9WgXcQ" />));
    expect(container.querySelector("iframe")).toHaveAttribute("title", "Vídeo");
  });
});

describe("section placeholders and hints in the page language (wave 9.6)", () => {
  it("gallery: an image without alt text is named \"Imagen N de la galería\", in the grid and the lightbox", () => {
    const images = ["https://example.com/1.jpg", { url: "https://example.com/2.jpg" }, { url: "https://example.com/3.jpg", altText: "Pista" }];
    const { container } = render(es(<EnhancedGallerySection images={images} layout="grid" />));
    expect(screen.getByRole("img", { name: "Imagen 1 de la galería" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Imagen 2 de la galería" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Pista" })).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/Gallery image/);
    fireEvent.click(container.querySelector(".cursor-pointer") ?? container);
    const lightbox = screen.getByRole("dialog", { name: "Imagen 1 de la galería" });
    expect(within(lightbox).getByRole("img", { name: "Imagen 1 de la galería" })).toBeInTheDocument();
  });

  it("form file field: the accepted types hint", () => {
    render(es(<FormSection fields={[{ id: "cv", label: "CV", type: "file", acceptedFileTypes: ".pdf,.jpg" }]} />));
    expect(screen.getByText("Formatos admitidos: .pdf,.jpg")).toBeInTheDocument();
    expect(screen.queryByText(/Accepted:/)).not.toBeInTheDocument();
  });

  it("video: no video yet, an unplayable link and the <video> fallback text", () => {
    const empty = render(es(<VideoSection videoUrl="" />));
    expect(empty.getByText("Aún no hay ningún vídeo")).toBeInTheDocument();
    empty.unmount();

    const invalid = render(es(<VideoSection videoUrl="https://example.com/not-a-video" />));
    expect(invalid.getByText("Enlace de vídeo no válido")).toBeInTheDocument();
    invalid.unmount();

    const { container } = render(es(<VideoSection videoType="upload" videoUrl="https://example.com/v.mp4" />));
    expect(container.querySelector("video")).toHaveTextContent("Tu navegador no puede reproducir este vídeo.");
  });
  // All eight languages and their {placeholders}: ui-strings.test.ts's chrome* guard.
});
