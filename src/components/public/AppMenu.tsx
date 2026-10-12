/**
 * @file AppMenu.tsx
 * @description App-mode home menu: one full-width button per page (and external
 * link) of the site, in navigation order. Rendered by PublicLanding in place of
 * the home page's sections when `page.app_mode === true`, so the site opens like
 * a phone app whose main screen is a menu of its pages.
 *
 * Three looks (Settings → App → Menu buttons, `app_menu_style`):
 *  - theme   — the site's own CTA button (CtaButtonView), like the Links section
 *  - glass   — translucent dark pills with a hairline border, heading font, caps
 *  - outline — transparent pills with a primary-colour border, heading font, caps
 * glass/outline read the theme CSS variables from PageChrome's root, so they follow
 * the site colours and heading font. Every look staggers in (unless animations are
 * off) and navigates via the shared anchor resolver: inside the editor preview
 * (PreviewNav context), client-side on the published site, plain `<a href>` without JS.
 * Chrome-free / site-theme only: this ships to exports.
 */

import { useMemo } from "react";
import { CtaButtonView } from "@/components/public/shared/CtaButton";
import { usePreviewNav } from "@/components/public/PreviewNavContext";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { usePublicStyles } from "@/hooks/public/use-public-styles";
import { buildCtaAnchorProps } from "@/lib/public/cta-link";
import { cn } from "@/lib/utils";
import type { AppMenuStyle } from "@/lib/public/app-config";
import { buildAppMenuItems, buildNavItems } from "./navigation/build-nav-items";
import type { EffectiveColors, Page, Section, StyleSettings } from "@/types";

interface AppMenuProps {
  page: Page;
  /** All visible sections (incl. page nodes) — the same source as the navbar. */
  sections: Section[];
  effectiveColors: EffectiveColors;
  styleSettings: StyleSettings;
  menuStyle?: AppMenuStyle;
  className?: string;
}

/** Pill look shared by the glass and outline styles (theme CSS vars from PageChrome). */
const PILL_BASE =
  "flex min-h-[52px] w-full items-center justify-center rounded-full px-6 py-3 text-center " +
  "text-base font-bold uppercase tracking-wider transition-all duration-200 " +
  "hover:scale-[1.03] hover:border-[var(--accent)] " +
  "hover:shadow-[0_0_24px_color-mix(in_srgb,var(--glow-color)_35%,transparent)] " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";

const PILL_STYLE: Record<Exclude<AppMenuStyle, "theme">, React.CSSProperties> = {
  glass: {
    backgroundColor: "color-mix(in srgb, var(--background) 70%, transparent)",
    border: "1px solid color-mix(in srgb, var(--heading-color) 25%, transparent)",
    color: "var(--heading-color)",
    fontFamily: "var(--font-heading)",
    backdropFilter: "blur(12px)",
    WebkitBackdropFilter: "blur(12px)",
    boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
  },
  outline: {
    backgroundColor: "transparent",
    border: "2px solid var(--primary)",
    color: "var(--primary)",
    fontFamily: "var(--font-heading)",
  },
};

export function AppMenu({
  page,
  sections,
  effectiveColors,
  styleSettings,
  menuStyle = "theme",
  className,
}: AppMenuProps) {
  const previewNavigate = usePreviewNav();
  const previewDoc = usePreviewDocument();
  const { getButtonStyle, getButtonAnimationClass, getAnimationSpeedClass } = usePublicStyles(styleSettings, {
    accent: effectiveColors.accent,
    primary: effectiveColors.primary,
    gradientStart: effectiveColors.gradientStart,
    gradientEnd: effectiveColors.gradientEnd,
    buttonText: effectiveColors.buttonText,
    buttonGradientStart: page.button_gradient_start,
    buttonGradientEnd: page.button_gradient_end,
  });

  const items = useMemo(() => buildAppMenuItems(buildNavItems(sections)), [sections]);
  const animate = styleSettings.animationStyle !== "none";

  if (items.length === 0) {
    // Only the editor preview explains the empty menu; a published site with no
    // pages simply shows the hero.
    return previewNavigate !== null ? (
      <p
        data-app-menu-empty
        className="mx-auto my-8 max-w-md rounded-xl border-2 border-dashed px-6 py-8 text-center text-sm opacity-70"
      >
        Add pages in the Pages tab to build your app menu.
      </p>
    ) : null;
  }

  return (
    <nav
      aria-label="App menu"
      data-app-menu
      data-app-menu-style={menuStyle}
      className={cn("mx-auto flex w-full max-w-md flex-col gap-3 px-6 py-8", className)}
    >
      {items.map((item, index) => {
        // Pages resolve through their section id (internal-page link); external
        // links through their URL — the same vocabulary as any CTA.
        const type = item.type === "external" ? "url" : "scroll-to-section";
        const target = item.type === "external" ? item.target : item.id;
        const anchor = buildCtaAnchorProps(type, target, { previewNavigate, previewDoc, sections });
        const delay = animate ? `${String(index * 0.06)}s` : undefined;

        if (menuStyle === "theme") {
          return (
            <CtaButtonView
              key={item.id}
              config={{ label: item.label, type, target }}
              anchor={anchor}
              getButtonStyle={getButtonStyle}
              getCtaAnimationClass={getButtonAnimationClass}
              getAnimationSpeedClass={getAnimationSpeedClass}
              size="lg"
              animationDelay={delay}
              className="h-auto min-h-[52px] w-full whitespace-normal py-3 text-center"
            />
          );
        }

        const pillClass = cn(PILL_BASE, animate && "animate-fade-in-up");
        const pillStyle: React.CSSProperties = {
          ...PILL_STYLE[menuStyle],
          ...(delay ? { animationDelay: delay, animationFillMode: "both" } : {}),
        };
        return anchor ? (
          <a key={item.id} {...anchor} className={pillClass} style={pillStyle}>
            {item.label}
          </a>
        ) : (
          <span key={item.id} className={pillClass} style={pillStyle}>
            {item.label}
          </span>
        );
      })}
    </nav>
  );
}
