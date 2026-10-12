/**
 * @file AppHeader.tsx
 * @description App-mode sub-page header (Settings → App → Sub-page header: "App"):
 * a sticky bar with a back button on the left and the logo centred, both returning
 * to the app's home screen (the pages menu). Replaces the site navbar on app-mode
 * sub-pages — the home menu IS the navigation, so there is no hamburger menu.
 * Same home-navigation semantics as NavigationHeader's logo: switches the editor
 * preview pane, or a react-router <Link to="/"> on the published site. Export-safe.
 */

import { Link } from "react-router";
import { ArrowLeft } from "lucide-react";
import { cdnImage, handleImgVariantError } from "@/lib/public/image-cdn";

interface AppHeaderProps {
  logo?: string;
  logoAlt?: string;
  /** Fallback text when there is no logo. */
  title?: string;
  backgroundColor: string;
  textColor: string;
  isPreview?: boolean;
  onPreviewNavigate?: (slug: string | null) => void;
}

export function AppHeader({
  logo,
  logoAlt,
  title,
  backgroundColor,
  textColor,
  isPreview = false,
  onPreviewNavigate,
}: AppHeaderProps) {
  const logoNode = logo ? (
    <img
      src={cdnImage(logo, { width: 400, profile: "nearLossless" })}
      alt={logoAlt ?? title ?? "Logo"}
      decoding="async"
      onError={handleImgVariantError(logo)}
      className="h-10 w-auto object-contain"
    />
  ) : (
    <span className="text-lg font-bold" style={{ fontFamily: "var(--font-heading)" }}>{title ?? "Home"}</span>
  );

  const homeClass = "flex items-center justify-center rounded-full transition-opacity hover:opacity-80";
  const goHome = (child: React.ReactNode, className: string, label: string) =>
    isPreview && onPreviewNavigate ? (
      <button type="button" aria-label={label} className={className} onClick={() => { onPreviewNavigate(null); }}>
        {child}
      </button>
    ) : (
      <Link to="/" aria-label={label} className={className}>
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
          {goHome(<ArrowLeft className="h-6 w-6" />, `${homeClass} h-10 w-10`, "Back to home")}
        </div>
        {goHome(logoNode, homeClass, "Home")}
      </div>
    </header>
  );
}
