/**
 * @file AppFooter.tsx
 * @description Compact app-mode footer (Settings → App → Footer: "Compact"):
 * the Social Dance Central logo badge (honours `show_footer_branding`) on
 * the left and round buttons on the right: first the actions slot
 * (app-footer-slot), where plugins add a button with the same round look (the
 * Notifications plugin's bell, and the Accounts plugin's account button), then the social links.
 * Rendered on the app home screen instead of the full FooterSection; app
 * sub-pages show no footer.
 * Reads the theme CSS variables set by PageChrome. Export-safe.
 */

import type { CSSProperties } from "react";
import { getSocialIcon, socialLinkAnchor, socialPlatformLabel } from "./social-icons";
import { usePublicLanguageCode } from "./PublicLanguageContext";
import { AppFooterSlotTarget, useAppFooterSlot } from "./app-footer-slot";
import type { Page, SocialLink } from "@/types";

/** The footer's round icon button, shared by the social links and slot fillers. */
export const APP_FOOTER_ICON_CLASS =
  "flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] [&_svg]:h-4 [&_svg]:w-4";
export const APP_FOOTER_ICON_STYLE: CSSProperties = {
  color: "var(--heading-color)",
  backgroundColor: "color-mix(in srgb, var(--background) 70%, transparent)",
  border: "1px solid color-mix(in srgb, var(--heading-color) 20%, transparent)",
  backdropFilter: "blur(12px)",
  WebkitBackdropFilter: "blur(12px)",
};

interface AppFooterProps {
  page: Page;
}

export function AppFooter({ page }: AppFooterProps) {
  const lang = usePublicLanguageCode();
  const socials = (page.social_links ?? []).filter((link: SocialLink) => getSocialIcon(link.platform));
  const showBranding = page.show_footer_branding !== false;
  const slotWanted = useAppFooterSlot()?.wanted === true;
  if (!showBranding && socials.length === 0 && !slotWanted) return null;

  return (
    <footer
      data-app-footer
      className="relative z-10 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4"
    >
      <div className="mx-auto flex max-w-md items-center justify-between gap-4">
        {showBranding ? (
          <a
            href="https://socialdancecentral.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex shrink-0 items-center hover:opacity-80"
          >
            <img src="/branding/sdc-logo.png" alt="Social Dance Central" className="h-7 w-auto" />
          </a>
        ) : (
          <span />
        )}
        <div className="flex gap-3">
          {/* Plugin buttons (e.g. the notifications bell) portal in here, ahead of the socials. */}
          <AppFooterSlotTarget />
          {socials.map((link: SocialLink) => (
            <a
              key={`${link.platform}-${link.url}`}
              {...socialLinkAnchor(link)}
              aria-label={socialPlatformLabel(link.platform, lang)}
              className={APP_FOOTER_ICON_CLASS}
              style={APP_FOOTER_ICON_STYLE}
            >
              {getSocialIcon(link.platform)}
            </a>
          ))}
        </div>
      </div>
    </footer>
  );
}
