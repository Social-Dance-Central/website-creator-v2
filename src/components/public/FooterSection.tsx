/**
 * @file FooterSection.tsx
 * @description Footer component with business info, social links, and legal links.
 */

import { Music, MessageCircle, Pin, AtSign } from "lucide-react";
import { toPlainText } from "@/lib/public/rich-text";
import type { Page, SocialLink, FooterLink } from "@/types";

interface FooterSectionProps {
  page: Page;
  effectiveColorFooterBg: string;
  effectiveColorBorder: string;
  effectiveColorSecondaryText: string;
  effectiveColorLink: string;
  effectiveColorPrimary: string;
  effectiveColorText: string;
  fontHeading: string;
  isPreview?: boolean;
  onPreviewNavigate?: (slug: string | null) => void;
  /** Optional language switcher element to render in the footer */
  languageSwitcher?: React.ReactNode;
}

/** Returns a simple SVG icon for social platforms (using non-deprecated lucide icons where possible). */
function getSocialIcon(platform: string) {
  // Use simple inline SVGs for deprecated brand icons; lucide non-brand icons for the rest
  switch (platform) {
    case "facebook":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
        </svg>
      );
    case "instagram":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="0.5" fill="currentColor" />
        </svg>
      );
    case "twitter":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case "youtube":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M22.54 6.42a2.78 2.78 0 0 0-1.95-1.97C18.88 4 12 4 12 4s-6.88 0-8.59.45A2.78 2.78 0 0 0 1.46 6.42 29 29 0 0 0 1 12a29 29 0 0 0 .46 5.58 2.78 2.78 0 0 0 1.95 1.97C5.12 20 12 20 12 20s6.88 0 8.59-.45a2.78 2.78 0 0 0 1.95-1.97A29 29 0 0 0 23 12a29 29 0 0 0-.46-5.58z" />
          <polygon points="9.75 15.02 15.5 12 9.75 8.98 9.75 15.02" fill="white" />
        </svg>
      );
    case "tiktok":    return <Music className="h-5 w-5" />;
    case "linkedin":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
          <rect x="2" y="9" width="4" height="12" />
          <circle cx="4" cy="4" r="2" />
        </svg>
      );
    case "threads":   return <AtSign className="h-5 w-5" />;
    case "pinterest": return <Pin className="h-5 w-5" />;
    case "whatsapp":  return <MessageCircle className="h-5 w-5" />;
    default:          return null;
  }
}

/**
 * Whether a resolved CSS color (hex `#rrggbb`/`#rgb` or `hsl(h s% l%)`, as
 * produced by `toCSS`) reads as dark, so footer text can auto-contrast. Falls
 * back to `false` (treat as light) for any unrecognized format, preserving the
 * previous token-driven colors.
 */
function isDarkColor(css: string): boolean {
  const c = (css || "").trim();
  if (c.startsWith("#")) {
    let h = c.slice(1);
    if (h.length === 3) h = h.split("").map((x) => x + x).join("");
    if (h.length !== 6) return false;
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55;
  }
  const hsl = c.match(/hsl\(\s*[\d.]+\s+[\d.]+%\s+([\d.]+)%/i);
  if (hsl) return parseFloat(hsl[1] ?? "100") < 55;
  return false;
}

export function FooterSection({
  page,
  effectiveColorFooterBg,
  effectiveColorBorder,
  effectiveColorSecondaryText,
  effectiveColorLink,
  effectiveColorPrimary,
  effectiveColorText,
  fontHeading,
  isPreview = false,
  onPreviewNavigate,
  languageSwitcher,
}: FooterSectionProps) {
  // Footer text color: an explicit user-chosen `color_footer_text` wins;
  // otherwise auto-contrast against the (often dark) footer background so text
  // stays legible without a dedicated token.
  const explicitFooterText = page.color_footer_text?.trim();
  const footerIsDark = isDarkColor(effectiveColorFooterBg);
  const footerHeadingColor = explicitFooterText || (footerIsDark ? "#ffffff" : effectiveColorText);
  const footerBodyColor = explicitFooterText || (footerIsDark ? "rgba(255,255,255,0.82)" : effectiveColorSecondaryText);
  const footerLinkColor = explicitFooterText || (footerIsDark ? "#ffffff" : effectiveColorLink);
  const footerIconColor = explicitFooterText || (footerIsDark ? "#ffffff" : effectiveColorPrimary);
  const footerIconBg = explicitFooterText
    ? `${explicitFooterText}26`
    : footerIsDark
      ? "rgba(255,255,255,0.14)"
      : `${effectiveColorPrimary}26`;

  return (
    <footer
      className="border-t py-12"
      style={{
        backgroundColor: effectiveColorFooterBg,
        borderColor: effectiveColorBorder,
      }}
    >
      <div className="container mx-auto px-6">
        {/* Business info */}
        <div className="grid md:grid-cols-2 gap-8 mb-8">
          <div>
            <h3
              className="font-bold text-lg mb-4"
              style={{ fontFamily: `'${fontHeading}', system-ui, sans-serif`, color: footerHeadingColor }}
            >
              {page.business_name ?? toPlainText(page.title)}
            </h3>
            {page.business_description && (
              <p style={{ color: footerBodyColor}} className="mb-4">
                {page.business_description}
              </p>
            )}
          </div>
          <div className="space-y-2 text-sm" style={{ color: footerBodyColor}}>
            {page.business_address && <p>{page.business_address}</p>}
            {page.business_email && <p>{page.business_email}</p>}
            {page.business_phone && <p>{page.business_phone}</p>}
            {page.business_website && (
              <a
                href={page.business_website.startsWith("http") ? page.business_website : `https://${page.business_website}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline"
                style={{ color: footerLinkColor }}
              >
                {page.business_website}
              </a>
            )}
          </div>
        </div>

        {/* Social links */}
        {page.social_links && page.social_links.length > 0 && (
          <div className="flex justify-center gap-4 mb-8">
            {page.social_links.map((link: SocialLink) => {
              const icon = getSocialIcon(link.platform);
              if (!icon) return null;
              return (
                <a
                  key={`${link.platform}-${link.url}`}
                  href={link.url.startsWith("http") ? link.url : `https://${link.url}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-full transition-colors hover:opacity-80"
                  style={{
                    backgroundColor: footerIconBg,
                    color: footerIconColor,
                  }}
                  aria-label={link.platform}
                >
                  {icon}
                </a>
              );
            })}
          </div>
        )}

        {/* Footer links */}
        {page.footer_links && page.footer_links.length > 0 && (
          <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 mb-8">
            {page.footer_links.map((link: FooterLink) => {
              if (!link.label || !link.target) return null;
              const itemKey = `${link.type}-${link.target}-${link.label}`;

              if (link.type === "internal") {
                const handleClick = (e: React.MouseEvent) => {
                  if (isPreview && onPreviewNavigate) {
                    e.preventDefault();
                    onPreviewNavigate(link.target);
                  }
                };
                return (
                  <a
                    key={itemKey}
                    href={`/${link.target}`}
                    onClick={handleClick}
                    className="text-sm hover:underline transition-colors"
                    style={{ color: footerBodyColor}}
                  >
                    {link.label}
                  </a>
                );
              }

              return (
                <a
                  key={itemKey}
                  href={link.target.startsWith("http") ? link.target : `https://${link.target}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm hover:underline transition-colors"
                  style={{ color: footerBodyColor}}
                >
                  {link.label}
                </a>
              );
            })}
          </div>
        )}

        {/* Language switcher slot */}
        {languageSwitcher && (
          <div className="flex justify-center mb-8">{languageSwitcher}</div>
        )}

        {/* Bottom bar */}
        <div
          className="flex flex-col md:flex-row justify-between items-center gap-4 pt-8 border-t text-sm"
          style={{ borderColor: effectiveColorBorder, color: footerBodyColor}}
        >
          <p>© {new Date().getFullYear()} {page.business_name ?? toPlainText(page.title)}</p>
          {page.show_footer_branding !== false && (
            <a
              href="https://socialdancecentral.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 hover:opacity-80 transition-opacity"
              style={{ color: footerBodyColor}}
            >
              <img
                src="/branding/sdc-symbol.png"
                alt="Social Dance Central"
                className="h-5 w-5 opacity-60"
              />
              <span>Powered by Social Dance Central</span>
            </a>
          )}
        </div>
      </div>
    </footer>
  );
}
