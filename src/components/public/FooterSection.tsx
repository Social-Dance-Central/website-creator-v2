/**
 * @file FooterSection.tsx
 * @description Footer component with business info, social links, and legal links.
 */

import { useEffect, useState } from "react";
import { Music, MessageCircle, Pin, AtSign } from "lucide-react";
import { toPlainText } from "@/lib/public/rich-text";
import { resolveFooterTextColors } from "@/lib/public/color-contrast";
import { useCtaAnchorProps } from "@/lib/public/cta-link";
import { BackgroundMedia } from "./BackgroundMedia";
import {
  getFooterPaddingY,
  getFooterMaxWidth,
  getFooterBlockGap,
  getFooterColumns,
  getFooterJustifyClass,
  getFooterTextAlignClass,
  getFooterBottomAlignClass,
  getFooterHeadingSize,
  getFooterBodySize,
  getFooterLinkClass,
  getFooterSocialShapeRadius,
  getFooterBackgroundStyle,
} from "@/lib/public/footer-style";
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
  // stays legible without a dedicated token. Shared with CookieBanner via
  // `resolveFooterTextColors` so the banner (which sits on the same footer
  // background) can't drift from the footer.
  const {
    heading: footerHeadingColor,
    body: footerBodyColor,
    link: footerLinkColor,
    icon: footerIconColor,
    iconBg: footerIconBg,
  } = resolveFooterTextColors({
    footerBg: effectiveColorFooterBg,
    override: page.color_footer_text,
    text: effectiveColorText,
    secondaryText: effectiveColorSecondaryText,
    link: effectiveColorLink,
    primary: effectiveColorPrimary,
  });

  // Make the footer phone a WhatsApp click-to-chat link, reusing the CTA anchor
  // so it inherits the exact Meta Pixel ("Contact") + Google (cta_click / Ads
  // conversion) tracking that CTA buttons fire. Returns null when the number has
  // no digits (falls back to plain text below); tracking is consent-gated and a
  // no-op in the editor preview.
  const whatsappAnchor = useCtaAnchorProps("whatsapp", page.business_phone);

  // Copyright year: seed from `new Date()` at render (matches build/prerender
  // time, so SSR output and the first client paint agree — no hydration
  // mismatch), then self-correct post-hydration via an effect so a long-lived
  // exported/cached page doesn't show a stale year forever without a republish
  // (M-4).
  const [copyrightYear, setCopyrightYear] = useState(() => new Date().getFullYear());
  useEffect(() => {
    setCopyrightYear(new Date().getFullYear());
  }, []);

  // Footbar — deep footer personalization. Every helper below defaults to
  // today's hardcoded value (see src/lib/public/footer-style.ts), so an
  // untouched page renders byte-identical. "image" bg type only takes effect
  // once an image is actually set — otherwise it falls back to solid, mirroring
  // the same "no image → no image layer" guard used by SectionWrapper.
  const rawBgType = page.footer_bg_type ?? "solid";
  const footerBgImage = rawBgType === "image" ? page.footer_bg_image : undefined;
  const isImageBg = !!footerBgImage;
  const effectiveBgType = rawBgType === "image" && !isImageBg ? "solid" : rawBgType;
  const footerBgStyle = getFooterBackgroundStyle(
    effectiveBgType,
    page.footer_gradient_start,
    page.footer_gradient_end,
    effectiveColorFooterBg,
  );
  const showTopBorder = page.footer_show_top_border !== false;
  const showBottomDivider = page.footer_show_bottom_divider !== false;
  const linkClass = getFooterLinkClass(page.footer_link_style);
  const blockGapClass = getFooterBlockGap(page.footer_block_gap);

  return (
    <footer
      className={`${showTopBorder ? "border-t" : ""} ${getFooterPaddingY(page.footer_padding_y)} ${isImageBg ? "relative overflow-hidden" : ""}`}
      style={{
        ...(isImageBg ? {} : footerBgStyle),
        borderColor: effectiveColorBorder,
      }}
    >
      {footerBgImage && (
        <BackgroundMedia
          image={footerBgImage}
          imageMobile={page.footer_bg_image_mobile}
          focal={page.footer_bg_focal}
          overlayOpacity={(page.footer_overlay_opacity ?? 0) * 100}
        />
      )}
      <div
        className={`${getFooterMaxWidth(page.footer_max_width)} ${isImageBg ? "relative z-10" : ""}`}
      >
        {/* Business info */}
        <div className={`grid ${getFooterColumns(page.footer_columns)} gap-8 ${blockGapClass}`}>
          <div className={getFooterTextAlignClass(page.footer_business_align)}>
            <h3
              className={`font-bold ${getFooterHeadingSize(page.footer_heading_size)} mb-4`}
              style={{ fontFamily: `'${fontHeading}', system-ui, sans-serif`, color: footerHeadingColor }}
            >
              {page.business_name ?? toPlainText(page.title)}
            </h3>
            {page.business_description && (
              <p style={{ color: footerBodyColor}} className={`mb-4 ${getFooterBodySize(page.footer_body_size)}`}>
                {page.business_description}
              </p>
            )}
          </div>
          <div
            className={`space-y-2 text-sm ${getFooterTextAlignClass(page.footer_business_align)}`}
            style={{ color: footerBodyColor}}
          >
            {page.business_address && <p>{page.business_address}</p>}
            {page.business_email && <p>{page.business_email}</p>}
            {page.business_phone &&
              (whatsappAnchor ? (
                <a
                  {...whatsappAnchor}
                  className={linkClass}
                  style={{ color: footerLinkColor }}
                >
                  {page.business_phone}
                </a>
              ) : (
                <p>{page.business_phone}</p>
              ))}
            {page.business_website && (
              <a
                href={page.business_website.startsWith("http") ? page.business_website : `https://${page.business_website}`}
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
                style={{ color: footerLinkColor }}
              >
                {page.business_website}
              </a>
            )}
          </div>
        </div>

        {/* Social links */}
        {page.social_links && page.social_links.length > 0 && (
          <div className={`flex ${getFooterJustifyClass(page.footer_social_align)} gap-4 ${blockGapClass}`}>
            {page.social_links.map((link: SocialLink) => {
              const icon = getSocialIcon(link.platform);
              if (!icon) return null;
              return (
                <a
                  key={`${link.platform}-${link.url}`}
                  href={link.url.startsWith("http") ? link.url : `https://${link.url}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`p-3 ${getFooterSocialShapeRadius(page.footer_social_icon_shape)} transition-colors hover:opacity-80`}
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
          <div className={`flex flex-wrap ${getFooterJustifyClass(page.footer_links_align)} gap-x-6 gap-y-2 ${blockGapClass}`}>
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
                    className={`text-sm ${linkClass} transition-colors`}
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
                  className={`text-sm ${linkClass} transition-colors`}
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
          <div className={`flex justify-center ${blockGapClass}`}>{languageSwitcher}</div>
        )}

        {/* Bottom bar */}
        <div
          className={`flex flex-col md:flex-row items-center gap-4 text-sm ${getFooterBottomAlignClass(page.footer_bottom_align)} ${showBottomDivider ? "pt-8 border-t" : ""}`}
          style={{ borderColor: effectiveColorBorder, color: footerBodyColor}}
        >
          <p>© {copyrightYear} {page.business_name ?? toPlainText(page.title)}</p>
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
                width={238}
                height={256}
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
