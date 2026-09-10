/**
 * @file schema-org.ts
 * @description Pure, shared builders for the public site's SEO metadata: the
 * Schema.org JSON-LD payload and the Open Graph locale mapping. Extracted from
 * `use-schema-org.ts` / `use-document-head.ts` so the static export prerender
 * (`route-head.ts` → `head-serialize.ts`) and the client hooks emit byte-identical
 * output — no DOM, no React, safe to ship into exported sites.
 */
import { toPlainText } from "@/lib/public/rich-text";
import { toFaqItems } from "@/lib/public/section-items";
import { readArr, sectionFields } from "@/lib/public/section-fields";
import type { Page, Section } from "@/types";

/** Strip HTML tags and decode common entities for JSON-LD text content. */
function stripHtmlTags(html: string): string {
  if (!html) return "";
  let text = html
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
  text = text.replace(/<[^>]*>/g, "");
  return text.replace(/\s+/g, " ").trim();
}

/** Build a FAQPage schema from the first visible info section, or null if none. */
function buildFaqSchema(sections: Section[]): Record<string, unknown> | null {
  const infoSection = sections.find((s) => s.show && s.type === "info");
  if (!infoSection) return null;

  // `sectionFields` + `readArr` check the key against `infoContentSchema` at compile time
  // and the value at runtime (an exported site renders its stored JSON raw, so the
  // declared type is not a guarantee). `toFaqItems` then drops entries whose title or
  // content is not a string — exactly what the per-item guards here used to do.
  const rawItems = readArr(sectionFields(infoSection, "info"), "items");
  if (!rawItems || rawItems.length === 0) return null;

  const mainEntity = toFaqItems(rawItems).flatMap((item) => {
    const question = stripHtmlTags(item.title);
    const answer = stripHtmlTags(item.content);
    if (!question || !answer) return [];
    return [{
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    }];
  });

  if (mainEntity.length === 0) return null;

  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity,
  };
}

export interface SchemaOrgArgs {
  page: Page;
  logo?: string;
  currentLanguage?: string;
  enabledLanguages?: string[];
  /** Absolute site origin used for the `url` fields (e.g. the canonical base). */
  origin?: string;
}

/**
 * Build the Schema.org JSON-LD payload: an Organization block (only when a business
 * name is present), a WebSite block (always), and a FAQPage block (from the first
 * visible info section). Mirrors the v1 editor's field-presence conditions exactly.
 */
export function buildSchemaOrgSchemas({
  page,
  logo,
  currentLanguage,
  enabledLanguages,
  origin = "",
}: SchemaOrgArgs): Record<string, unknown>[] {
  const schemas: Record<string, unknown>[] = [];

  // Organization schema — only when a business name is present.
  if (page.business_name) {
    const orgSchema: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: page.business_name,
      description: page.business_description ?? page.seo_description,
      url: page.business_website ?? origin,
    };

    if (logo) {
      orgSchema.logo = logo;
    }
    if (page.business_email) {
      orgSchema.email = page.business_email;
    }
    if (page.business_phone) {
      orgSchema.telephone = page.business_phone;
    }
    if (page.business_address) {
      orgSchema.address = {
        "@type": "PostalAddress",
        streetAddress: page.business_address,
      };
    }

    const socialUrls = (page.social_links ?? [])
      .map((link) => link.url)
      .filter((url): url is string => Boolean(url));
    if (socialUrls.length > 0) {
      orgSchema.sameAs = socialUrls;
    }

    schemas.push(orgSchema);
  }

  // WebSite schema — always emitted.
  const websiteSchema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: page.seo_title ?? toPlainText(page.title),
    description: page.seo_description ?? toPlainText(page.tagline),
    url: origin,
  };

  if (currentLanguage) {
    websiteSchema.inLanguage = currentLanguage;
  }
  if (enabledLanguages && enabledLanguages.length > 1) {
    websiteSchema.availableLanguage = enabledLanguages.map((lang) => ({
      "@type": "Language",
      name: lang,
    }));
  }

  schemas.push(websiteSchema);

  // FAQPage schema — built from the first visible info section's items.
  const faqSchema = buildFaqSchema(page.sections ?? []);
  if (faqSchema !== null) {
    schemas.push(faqSchema);
  }

  return schemas;
}

/** Map a language code to its Open Graph locale (`en` → `en_US`, …). */
export function getOgLocale(langCode: string): string {
  const localeMap: Record<string, string> = {
    en: "en_US",
    es: "es_ES",
    pt: "pt_BR",
    fr: "fr_FR",
    de: "de_DE",
    it: "it_IT",
    nl: "nl_NL",
    pl: "pl_PL",
    ru: "ru_RU",
    ja: "ja_JP",
    ko: "ko_KR",
    zh: "zh_CN",
    ar: "ar_SA",
    he: "he_IL",
    tr: "tr_TR",
    sv: "sv_SE",
    no: "nb_NO",
    da: "da_DK",
    fi: "fi_FI",
    el: "el_GR",
  };
  return localeMap[langCode] || `${langCode}_${langCode.toUpperCase()}`;
}
