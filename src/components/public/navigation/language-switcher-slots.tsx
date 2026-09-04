/**
 * @file language-switcher-slots.tsx
 * @description Single source of truth for WHERE the public language picker renders and with
 * what colors/style. The three public renderers (PublicLanding, SectionPage, SectionPagePreview)
 * used to wire the switcher inconsistently — the navbar (default) position was silently dead on
 * the home page and in preview, `hero`/`footer` were dead everywhere, and position/style/colors
 * were ignored on the navbar path. Centralizing the gating + node construction here keeps them in
 * sync.
 *
 * Gating (all must hold, else no picker anywhere):
 *   - `page.enable_language_picker === true` (master opt-in, default off)
 *   - `enabledLanguages.length > 1`
 *   - position !== "hidden"
 *
 * The navbar slot is rendered by NavigationHeader from `navbarProps`; hero/footer/floating slots
 * are ready-to-render nodes.
 */
import type { ReactNode } from "react";
import type { Page } from "@/types";
import { LanguageSwitcher, type LanguageSwitcherStyle } from "./LanguageSwitcher";
import { FloatingLanguageSwitcher } from "../FloatingLanguageSwitcher";

export type SwitcherPlacement = "navbar" | "hero" | "footer" | "floating";

/** Resolved (CSS-ready) color strings for the two contexts the switcher can live in. */
export interface SwitcherColors {
  /** Nav bar foreground/background — used for the navbar placement. */
  navText: string;
  nav: string;
  /** Page foreground/background — used for hero/footer/floating placements. */
  text: string;
  background: string;
}

type SwitcherPage = Pick<
  Page,
  | "enable_language_picker"
  | "language_switcher_position"
  | "language_switcher_style"
  | "language_switcher_text_color"
  | "language_switcher_bg_color"
>;

export interface NavbarSwitcherProps {
  currentLanguage: string;
  enabledLanguages: string[];
  onLanguageChange: (lang: string) => void;
  languageSwitcherPosition: "navbar";
  languageSwitcherStyle: LanguageSwitcherStyle;
  languageSwitcherTextColor: string;
  languageSwitcherBgColor: string;
}

export interface LanguageSwitcherSlots {
  placement: SwitcherPlacement | null;
  /** Spread onto <NavigationHeader> when the picker lives in the navbar; otherwise null. */
  navbarProps: NavbarSwitcherProps | null;
  heroNode: ReactNode;
  footerNode: ReactNode;
  floatingNode: ReactNode;
}

interface BuildArgs {
  page: SwitcherPage;
  enabledLanguages: string[];
  currentLanguage: string;
  onLanguageChange: (lang: string) => void;
  colors: SwitcherColors;
}

/** Where the picker should render, or null when it must not render at all. */
export function resolveSwitcherPlacement(
  page: SwitcherPage,
  enabledLanguages: string[],
): SwitcherPlacement | null {
  if (page.enable_language_picker !== true) return null;
  if (enabledLanguages.length <= 1) return null;
  const pos = page.language_switcher_position ?? "navbar";
  if (pos === "hidden") return null;
  if (pos === "hero" || pos === "footer" || pos === "floating") return pos;
  return "navbar";
}

const EMPTY: LanguageSwitcherSlots = {
  placement: null,
  navbarProps: null,
  heroNode: null,
  footerNode: null,
  floatingNode: null,
};

/** Build the switcher slot(s) for the resolved placement. Returns all-null when disabled. */
export function buildLanguageSwitcherSlots(args: BuildArgs): LanguageSwitcherSlots {
  const { page, enabledLanguages, currentLanguage, onLanguageChange, colors } = args;
  const placement = resolveSwitcherPlacement(page, enabledLanguages);
  if (!placement) return EMPTY;

  const style = (page.language_switcher_style ?? "dropdown") as LanguageSwitcherStyle;
  const customText = page.language_switcher_text_color;
  const customBg = page.language_switcher_bg_color;

  if (placement === "navbar") {
    return {
      ...EMPTY,
      placement,
      navbarProps: {
        currentLanguage,
        enabledLanguages,
        onLanguageChange,
        languageSwitcherPosition: "navbar",
        languageSwitcherStyle: style,
        languageSwitcherTextColor: customText ?? colors.navText,
        languageSwitcherBgColor: customBg ?? colors.nav,
      },
    };
  }

  if (placement === "floating") {
    return {
      ...EMPTY,
      placement,
      floatingNode: (
        <FloatingLanguageSwitcher
          currentLanguage={currentLanguage}
          enabledLanguages={enabledLanguages}
          onLanguageChange={onLanguageChange}
          textColor={customText ?? colors.text}
          backgroundColor={customBg ?? colors.background}
          displayStyle={style}
        />
      ),
    };
  }

  // hero | footer — same inline switcher, positioned by the consuming section.
  const node = (
    <LanguageSwitcher
      currentLanguage={currentLanguage}
      enabledLanguages={enabledLanguages}
      onLanguageChange={onLanguageChange}
      textColor={customText ?? colors.text}
      backgroundColor={customBg ?? colors.background}
      displayStyle={style}
    />
  );

  return {
    ...EMPTY,
    placement,
    heroNode: placement === "hero" ? node : null,
    footerNode: placement === "footer" ? node : null,
  };
}
