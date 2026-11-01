/**
 * @file AppHeader.tsx
 * @description App-mode sub-page header (Settings → App → Page header: "App"):
 * a sticky bar with a back button on the left and the logo centred. The back
 * button returns to the parent page (or home for a top-level page); the logo always
 * returns home. Replaces the site navbar on app-mode sub-pages — the menus ARE the
 * navigation, so there is no hamburger menu. On the right, an empty
 * generic actions slot (HeaderActionsSlotTarget) that sections can fill.
 * Same home-navigation semantics as NavigationHeader's logo: switches the editor
 * preview pane, or a react-router <Link to="/"> on the published site. Export-safe.
 */

import { Link } from "react-router";
import { ArrowLeft } from "lucide-react";
import { cdnImage, handleImgVariantError, imgVariantRecoveryRef } from "@/lib/public/image-cdn";
import { t } from "@/lib/public/ui-strings";
import { usePublicLanguageCode } from "../PublicLanguageContext";
import { HeaderActionsSlotTarget } from "./header-actions-slot";

interface AppHeaderProps {
  logo?: string;
  logoAlt?: string;
  /** Fallback text when there is no logo. */
  title?: string;
  /** Slug of the parent page the back button returns to; null/omitted = home. */
  backSlug?: string | null;
  backgroundColor: string;
  textColor: string;
  isPreview?: boolean;
  onPreviewNavigate?: (slug: string | null) => void;
}

export function AppHeader({
  logo,
  logoAlt,
  title,
  backSlug = null,
  backgroundColor,
  textColor,
  isPreview = false,
  onPreviewNavigate,
}: AppHeaderProps) {
  const lang = usePublicLanguageCode();
  const logoNode = logo ? (
    <img
      src={cdnImage(logo, { width: 400, profile: "nearLossless" })}
      alt={logoAlt ?? title ?? t("appLogo", lang)}
      decoding="async"
      onError={handleImgVariantError(logo)}
      ref={imgVariantRecoveryRef(logo)}
      className="h-10 w-auto max-w-44 object-contain"
    />
  ) : (
    <span className="text-lg font-bold" style={{ fontFamily: "var(--font-heading)" }}>{title ?? t("appHome", lang)}</span>
  );

  const homeClass = "flex items-center justify-center rounded-full transition-opacity hover:opacity-80";
  const goTo = (slug: string | null, child: React.ReactNode, className: string, label: string) =>
    isPreview && onPreviewNavigate ? (
      <button type="button" aria-label={label} className={className} onClick={() => { onPreviewNavigate(slug); }}>
        {child}
      </button>
    ) : (
      <Link to={slug ? `/${slug}` : "/"} aria-label={label} className={className}>
        {child}
      </Link>
    );

  return (
    <header
      data-app-header
      className="sticky top-0 z-50 pt-[env(safe-area-inset-top)] backdrop-blur-md"
      style={{
        backgroundColor: `color-mix(in srgb, ${backgroundColor} 85%, transparent)`,
        color: textColor,
        borderBottom: `1px solid color-mix(in srgb, ${textColor} 12%, transparent)`,
      }}
    >
      <div className="relative mx-auto flex h-16 max-w-4xl items-center justify-center px-4">
        <div className="absolute left-3">
          {goTo(backSlug, <ArrowLeft className="h-6 w-6" />, `${homeClass} h-10 w-10`, t(backSlug ? "appBack" : "appBackHome", lang))}
        </div>
        {goTo(null, logoNode, homeClass, t("appHome", lang))}
        {/* Empty actions slot: whatever the page's sections portal into it (see header-actions-slot). */}
        <HeaderActionsSlotTarget />
      </div>
    </header>
  );
}
