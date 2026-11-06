/**
 * @file AppFooter.tsx
 * @description Compact app-mode footer (Settings → App → Footer: "Compact"):
 * the Social Dance Central logo badge (honours `show_footer_branding`) on
 * the left and round buttons on the right: first the actions slot
 * (app-footer-slot), where plugins add a button with the same round look (the
 * Notifications plugin's bell, and the Accounts plugin's account button), then the social links.
 * When those would make more than four round buttons (they no longer fit a phone), the
 * contact & social links fold into ONE button that opens a sheet listing them
 * (AppFooterLinksSheet, loaded only when opened, behind OptionalChromeBoundary so a chunk
 * that can't load never blanks the app): Settings → App → "Contact button" picks its look,
 * the first links' own icons stacked (default) or a "Contact" label. The plugin buttons are
 * counted from the page's settings (`footerSlotButtons`, app-footer-slot).
 * Rendered on the app home screen instead of the full FooterSection; app
 * sub-pages show no footer.
 * While on screen it publishes its visible height (app-footer-offset, fed the element by a
 * callback ref, so a footer that appears after mount publishes too) so the install banner,
 * the notifications prompt and the cookie banner sit above it, not over its buttons.
 * Reads the theme CSS variables set by PageChrome. Export-safe.
 */

import { Suspense, useState, type CSSProperties } from "react";
import { MessagesSquare } from "lucide-react";
import { getSocialIcon, socialLinkAnchor, socialPlatformLabel } from "./social-icons";
import { usePublicLanguageCode } from "./PublicLanguageContext";
import { AppFooterSlotTarget, footerSlotButtons, useAppFooterSlot } from "./app-footer-slot";
import { useAppFooterOffset } from "./app-footer-offset";
import { useAppConfig } from "./AppConfigContext";
import { OptionalChromeBoundary } from "./OptionalChromeBoundary";
import type { AppFooterLinks } from "@/lib/public/app-config";
import { lazyWithReload } from "@/lib/lazy-with-reload";
import { t } from "@/lib/public/ui-strings";
import type { Page, SocialLink } from "@/types";

const AppFooterLinksSheet = lazyWithReload(() => import("./AppFooterLinksSheet").then((m) => ({ default: m.AppFooterLinksSheet })));

/** Round buttons that fit beside the badge on a 360 px phone; past this the links fold into one button. */
const MAX_ROUND_BUTTONS = 4;
/** How many links' icons the folded "icons" button shows before "+N". */
const STACKED_ICONS = 2;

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

/**
 * Whether the links fold into one button: the plugin buttons (bell, account) plus one
 * button per link would pass MAX_ROUND_BUTTONS. A single link never folds.
 */
export function foldsFooterLinks(pluginButtons: number, links: number): boolean {
  return links >= 2 && pluginButtons + links > MAX_ROUND_BUTTONS;
}

/** The one button the links fold into: the links' icons stacked, or a "Contact" label. */
function FoldedLinksButton({ links, look, lang, open, onOpen }: { links: readonly SocialLink[]; look: AppFooterLinks; lang: string; open: boolean; onOpen: () => void }) {
  const more = links.length - STACKED_ICONS;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t("appFooterLinks", lang)}
      aria-haspopup="dialog"
      aria-expanded={open}
      data-app-footer-links={look}
      className={`flex h-10 shrink-0 items-center gap-2 rounded-full transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] ${look === "contact" ? "pl-3 pr-4" : "pl-1.5 pr-3"}`}
      style={APP_FOOTER_ICON_STYLE}
    >
      {look === "contact" ? (
        <>
          <MessagesSquare className="h-4 w-4" aria-hidden />
          <span className="text-[15px] font-semibold">{t("appFooterContact", lang)}</span>
        </>
      ) : (
        <>
          <span className="flex" aria-hidden>
            {links.slice(0, STACKED_ICONS).map((link, index) => (
              <span
                key={`${link.platform}-${link.url}`}
                className={`flex h-7 w-7 items-center justify-center rounded-full [&_svg]:h-3.5 [&_svg]:w-3.5 ${index > 0 ? "-ml-2.5" : ""}`}
                style={{ backgroundColor: "color-mix(in srgb, var(--heading-color) 14%, var(--background))", border: "2px solid var(--background)" }}
              >
                {getSocialIcon(link.platform)}
              </span>
            ))}
          </span>
          {more > 0 && <span className="text-[13px] font-bold" aria-hidden>+{more}</span>}
        </>
      )}
    </button>
  );
}

export function AppFooter({ page }: AppFooterProps) {
  const lang = usePublicLanguageCode();
  const socials = (page.social_links ?? []).filter((link: SocialLink) => getSocialIcon(link.platform));
  const showBranding = page.show_footer_branding !== false;
  const slotWanted = useAppFooterSlot()?.wanted === true;
  const [sheetOpen, setSheetOpen] = useState(false);
  // A callback ref's element: the footer may first render nothing and appear once a plugin button registers.
  const [footerEl, setFooterEl] = useState<HTMLElement | null>(null);
  useAppFooterOffset(footerEl);
  const { app } = useAppConfig(page);
  if (!showBranding && socials.length === 0 && !slotWanted) return null;
  // Known from the page's settings (not the slot, which fills after mount), so the prerendered row is already folded.
  const folded = foldsFooterLinks(footerSlotButtons(app), socials.length);

  return (
    <footer
      ref={setFooterEl}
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
          {folded ? (
            <FoldedLinksButton links={socials} look={app.footerLinks} lang={lang} open={sheetOpen} onOpen={() => { setSheetOpen(true); }} />
          ) : socials.map((link: SocialLink) => (
            <a
              key={`${link.platform}-${link.url}`}
              {...socialLinkAnchor(link)}
              aria-label={socialPlatformLabel(link.platform, lang, link.url)}
              className={APP_FOOTER_ICON_CLASS}
              style={APP_FOOTER_ICON_STYLE}
            >
              {getSocialIcon(link.platform)}
            </a>
          ))}
        </div>
      </div>
      {sheetOpen && (
        <OptionalChromeBoundary name="footer links sheet" onError={() => { setSheetOpen(false); }}>
          <Suspense fallback={null}>
            <AppFooterLinksSheet links={socials} lang={lang} onClose={() => { setSheetOpen(false); }} />
          </Suspense>
        </OptionalChromeBoundary>
      )}
    </footer>
  );
}
