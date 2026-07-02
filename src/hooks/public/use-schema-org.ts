import { useEffect } from "react";
import { toPlainText } from "@/lib/public/rich-text";
import type { Page, Section } from "@/types";

interface UseSchemaOrgArgs {
  page: Page | null;
  logo?: string;
  currentLanguage?: string;
  enabledLanguages?: string[];
  enabled?: boolean;
}

const SCHEMA_ORG_SELECTOR = '[data-schema-org="true"]';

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

  const rawItems = (infoSection.content as Record<string, unknown> | undefined)?.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0) return null;

  const mainEntity = (rawItems as Array<Record<string, unknown>>).flatMap((item) => {
    const titleVal = item["title"];
    const contentVal = item["content"];
    const question = stripHtmlTags(typeof titleVal === "string" ? titleVal : "");
    const answer = stripHtmlTags(typeof contentVal === "string" ? contentVal : "");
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

/**
 * Injects Schema.org JSON-LD structured data into the document head on the live
 * public pages, mirroring the v1 editor's `useSchemaOrg`. Emits an Organization
 * block (only when a business name is present) and a WebSite block (always),
 * matching v1's exact field-presence conditions.
 *
 * Head injection/cleanup follows the style of `use-document-head.ts`. The whole
 * payload lives in a single `<script type="application/ld+json">` tag found or
 * created via the `[data-schema-org="true"]` selector, so concurrent callers /
 * re-renders never produce duplicate tags.
 *
 * Pass `enabled: false` (editor preview) to skip injection entirely; a null
 * `page` is also skipped. The hook is always invoked unconditionally by callers —
 * the skip happens inside the effect.
 */
export function useSchemaOrg({
  page,
  logo,
  currentLanguage,
  enabledLanguages,
  enabled = true,
}: UseSchemaOrgArgs): void {
  useEffect(() => {
    if (!enabled || !page) return;

    const origin = typeof window !== "undefined" ? window.location.origin : "";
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

    const json = JSON.stringify(schemas);
    const existing = document.querySelector<HTMLScriptElement>(SCHEMA_ORG_SELECTOR);
    if (existing !== null) {
      existing.textContent = json;
    } else {
      const script = document.createElement("script");
      script.type = "application/ld+json";
      script.setAttribute("data-schema-org", "true");
      script.textContent = json;
      document.head.appendChild(script);
    }

    return () => {
      document.querySelector(SCHEMA_ORG_SELECTOR)?.remove();
    };
  }, [page, logo, currentLanguage, enabledLanguages, enabled]);
}
