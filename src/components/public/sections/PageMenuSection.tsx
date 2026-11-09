/**
 * @file PageMenuSection.tsx
 * @description Page menu section: one full-width button per sub-page of a page
 * (default: the page this section sits on; or the site's top-level pages, or a
 * chosen page). App mode only (offered in the picker only for app-mode sites; an
 * existing one renders nothing while app mode is off). Builds nested app
 * menus: Home → "Info" → its sub-pages. Items come from the same navigation tree
 * as the navbar (buildPageMenuItems), rendering is the shared PageMenu.
 * Export-safe.
 */
import { useMemo } from "react";
import { PageMenu } from "@/components/public/PageMenu";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";
import { buildNavItems, buildPageMenuItems } from "@/components/public/navigation/build-nav-items";
import { publishedSections } from "@/lib/public/section-navigation";
import type { AppMenuStyle } from "@/lib/public/app-config";
import type { EffectiveColors, Page, Section, StyleSettings } from "@/types";

interface PageMenuSectionProps {
  /** Page whose sub-pages are listed; null = the site's top-level pages. */
  parentId: string | null;
  menuStyle: AppMenuStyle;
  page: Page;
  /** All sections of the page (the navbar's source). */
  sections: Section[];
  effectiveColors: EffectiveColors;
  styleSettings: StyleSettings;
}

export default function PageMenuSection({ parentId, sections, ...rest }: PageMenuSectionProps) {
  const lang = usePublicLanguageCode();
  const visible = useMemo(() => publishedSections(sections), [sections]);
  const items = useMemo(() => buildPageMenuItems(buildNavItems(visible), parentId), [visible, parentId]);
  return (
    <PageMenu
      {...rest}
      items={items}
      sections={visible}
      ariaLabel={t("pageMenuLabel", lang)}
      emptyHint="No sub-pages yet. Add pages under this one in the Pages tab (they need a URL)."
      dataAttrs={{ "data-page-menu": true }}
      className="px-0 py-0"
    />
  );
}
