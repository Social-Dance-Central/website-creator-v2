/**
 * @file AppFooter.tsx
 * @description Compact app-mode footer (Settings → App → Footer: "Compact"):
 * the "Powered by Social Dance Central" badge (honours `show_footer_branding`) on
 * the left and round social-link buttons on the right. Rendered on the app home
 * screen instead of the full FooterSection; app sub-pages show no footer.
 * Reads the theme CSS variables set by PageChrome. Export-safe.
 */

import { getSocialIcon } from "./social-icons";
import type { Page, SocialLink } from "@/types";

interface AppFooterProps {
  page: Page;
}

export function AppFooter({ page }: AppFooterProps) {
  const socials = (page.social_links ?? []).filter((link: SocialLink) => getSocialIcon(link.platform));
  const showBranding = page.show_footer_branding !== false;
  if (!showBranding && socials.length === 0) return null;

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
            className="flex items-center gap-2 text-xs font-semibold hover:opacity-80"
            style={{ color: "var(--heading-color)" }}
          >
            <span>Powered by</span>
            <img src="/branding/sdc-logo.png" alt="Social Dance Central" className="h-6 w-auto" />
          </a>
        ) : (
          <span />
        )}
        <div className="flex gap-3">
          {socials.map((link: SocialLink) => (
            <a
              key={`${link.platform}-${link.url}`}
              href={link.url.startsWith("http") ? link.url : `https://${link.url}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={link.platform}
              className="flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] [&_svg]:h-4 [&_svg]:w-4"
              style={{
                color: "var(--heading-color)",
                backgroundColor: "color-mix(in srgb, var(--background) 70%, transparent)",
                border: "1px solid color-mix(in srgb, var(--heading-color) 20%, transparent)",
                backdropFilter: "blur(12px)",
                WebkitBackdropFilter: "blur(12px)",
              }}
            >
              {getSocialIcon(link.platform)}
            </a>
          ))}
        </div>
      </div>
    </footer>
  );
}
