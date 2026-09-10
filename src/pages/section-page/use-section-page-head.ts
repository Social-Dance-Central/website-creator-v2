import { useDocumentHead } from "@/hooks/public/use-document-head";
import { useSchemaOrg } from "@/hooks/public/use-schema-org";
import { toCSS } from "@/lib/colors";
import { subPageHeadFields, isAdvancedSeoEnabled, resolveSubPageCanonical } from "@/lib/public/subpage-head";
import type { Page, Section, EffectiveColors, StyleSettings } from "@/types";

interface SectionPageHeadOptions {
  page: Page | null;
  translatedPage: Page | null;
  mainSection: Section | undefined;
  slug: string | undefined;
  currentLanguage: string;
  enabledLanguages: string[];
  colors: EffectiveColors;
  styleSettings: StyleSettings;
  isPreview: boolean;
}

/** Apply translated sub-page SEO and structured data, preserving preview suppression. */
export function useSectionPageHead({
  page, translatedPage, mainSection, slug, currentLanguage,
  enabledLanguages, colors, styleSettings, isPreview,
}: SectionPageHeadOptions): void {
  const translatedMainSection = translatedPage?.sections?.find(
    (section) => section.page_slug === slug && section.show &&
      (section.navigation_mode === "page" ||
        (section.navigation_mode === "hidden" && section.hidden_location === "page")),
  );
  const headFields = translatedPage ? subPageHeadFields(translatedPage, translatedMainSection) : {};
  const content = mainSection?.type === "metadata" ? mainSection.content : undefined;
  const noindex = isAdvancedSeoEnabled(content) && content?.noindex === true;

  useDocumentHead({
    ...headFields,
    favicon: page?.favicon,
    ogImage: translatedPage?.seo_image,
    ogImageAlt: translatedPage?.og_image_alt,
    canonicalUrl: resolveSubPageCanonical(page ?? undefined, content, slug),
    robotsIndex: noindex ? false : page?.robots_index,
    robotsFollow: page?.robots_follow,
    twitterCardType: page?.twitter_card_type,
    enabledLanguages,
    defaultLanguage: page?.default_language || "en",
    currentLanguage,
    fontHeading: styleSettings.fontHeading,
    fontBody: styleSettings.fontBody,
    themeColor: toCSS(colors.background),
  });
  useSchemaOrg({
    page: translatedPage,
    logo: colors.logo,
    currentLanguage,
    enabledLanguages,
    enabled: !isPreview,
  });
}
