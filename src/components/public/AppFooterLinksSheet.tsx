/**
 * @file AppFooterLinksSheet.tsx
 * @description The sheet the compact app footer's folded links button opens (AppFooter):
 * one row per contact & social link (icon + name, 16px), with no visible heading; its
 * accessible name is the button's ("Contact and social links"). An AppDialog (focus
 * trapped and restored, Escape / a tap outside / the close button close it). AppFooter
 * loads this module lazily, only when the sheet opens, so the dialog stays out of the
 * startup bundle. Export-safe.
 */
import { X } from "lucide-react";
import { AppDialog } from "./AppDialog";
import { APP_HAIRLINE } from "./app-surface";
import { getSocialIcon, socialLinkAnchor, socialPlatformLabel } from "./social-icons";
import { t } from "@/lib/public/ui-strings";
import type { SocialLink } from "@/types";

interface AppFooterLinksSheetProps {
  links: readonly SocialLink[];
  lang: string;
  onClose: () => void;
}

export function AppFooterLinksSheet({ links, lang, onClose }: AppFooterLinksSheetProps) {
  return (
    <AppDialog onClose={onClose} label={t("appFooterLinks", lang)} placement="sheet" data={{ "data-app-footer-links-sheet": "" }} className="rounded-2xl px-6 pb-3 pt-12">
      <button type="button" onClick={onClose} aria-label={t("accountClose", lang)} className="absolute right-3 top-3 p-1 opacity-80 hover:opacity-100">
        <X className="h-5 w-5" aria-hidden />
      </button>
      <ul>
        {links.map((link, index) => (
          <li key={`${link.platform}-${link.url}`} style={index > 0 ? { borderTop: `1px solid ${APP_HAIRLINE}` } : undefined}>
            <a
              {...socialLinkAnchor(link)}
              onClick={onClose}
              className="flex min-h-12 items-center gap-4 py-2 text-base font-semibold hover:opacity-80 [&_svg]:h-5 [&_svg]:w-5"
            >
              {getSocialIcon(link.platform)}
              {socialPlatformLabel(link.platform, lang, link.url)}
            </a>
          </li>
        ))}
      </ul>
    </AppDialog>
  );
}
