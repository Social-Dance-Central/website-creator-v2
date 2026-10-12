/**
 * @file AppMenu.tsx
 * @description App-mode home menu: one full-width button per page (and external
 * link) of the site, in navigation order. Rendered by PublicLanding in place of
 * the home page's sections when `page.app_mode === true`, so the site opens like
 * a phone app whose main screen is a menu of its pages.
 *
 * Buttons reuse the shared CTA renderer + anchor resolver (same as the Links
 * section), so a tap navigates inside the editor preview (PreviewNav context),
 * client-side on the published site, and via a plain `<a href>` without JS.
 * Chrome-free / site-theme only: this ships to exports.
 */

import { useMemo } from "react";
import { CtaButtonView } from "@/components/public/shared/CtaButton";
import { usePreviewNav } from "@/components/public/PreviewNavContext";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { usePublicStyles } from "@/hooks/public/use-public-styles";
import { buildCtaAnchorProps } from "@/lib/public/cta-link";
import { buildAppMenuItems, buildNavItems } from "./navigation/build-nav-items";
import type { EffectiveColors, Page, Section, StyleSettings } from "@/types";

interface AppMenuProps {
  page: Page;
  /** All visible sections (incl. page nodes) — the same source as the navbar. */
  sections: Section[];
  effectiveColors: EffectiveColors;
  styleSettings: StyleSettings;
}

export function AppMenu({ page, sections, effectiveColors, styleSettings }: AppMenuProps) {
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
    <nav aria-label="App menu" data-app-menu className="mx-auto flex w-full max-w-md flex-col gap-3 px-6 py-8">
      {items.map((item, index) => {
        // Pages resolve through their section id (internal-page link); external
        // links through their URL — the same vocabulary as any CTA.
        const type = item.type === "external" ? "url" : "scroll-to-section";
        const target = item.type === "external" ? item.target : item.id;
        const anchor = buildCtaAnchorProps(type, target, { previewNavigate, previewDoc, sections });
        return (
          <CtaButtonView
            key={item.id}
            config={{ label: item.label, type, target }}
            anchor={anchor}
            getButtonStyle={getButtonStyle}
            getCtaAnimationClass={getButtonAnimationClass}
            getAnimationSpeedClass={getAnimationSpeedClass}
            size="lg"
            animationDelay={`${String(index * 0.05)}s`}
            className="h-auto min-h-[52px] w-full whitespace-normal py-3 text-center"
          />
        );
      })}
    </nav>
  );
}
