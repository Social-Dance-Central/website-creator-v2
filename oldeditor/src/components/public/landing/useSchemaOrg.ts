/**
 * @file useSchemaOrg.ts
 * @description Hook for generating Schema.org JSON-LD structured data
 */

import { useMemo } from "react";
import type { Page } from "@/types/page";

interface UseSchemaOrgProps {
  page: Page;
  logo?: string;
  currentLanguage?: string;
  enabledLanguages?: string[];
}

interface SocialLink {
  url?: string;
  platform?: string;
}

export function useSchemaOrg({ page, logo, currentLanguage, enabledLanguages }: UseSchemaOrgProps) {
  const schemas = useMemo(() => {
    const result: Record<string, unknown>[] = [];

    // Organization schema
    if (page.business_name) {
      const orgSchema: Record<string, unknown> = {
        "@context": "https://schema.org",
        "@type": "Organization",
        name: page.business_name,
        description: page.business_description || page.seo_description,
        url: page.business_website || window.location.origin,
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
      
      // Add social links
      const socialLinks = Array.isArray(page.social_links) ? page.social_links as SocialLink[] : [];
      const socialUrls = socialLinks
        .filter((link: SocialLink) => link.url)
        .map((link: SocialLink) => link.url);
      
      if (socialUrls.length > 0) {
        orgSchema.sameAs = socialUrls;
      }
      
      result.push(orgSchema);
    }

    // WebSite schema with language support
    const websiteSchema: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: page.seo_title || page.title,
      description: page.seo_description || page.tagline,
      url: window.location.origin,
    };

    // Add language information
    if (currentLanguage) {
      websiteSchema.inLanguage = currentLanguage;
    }

    // Add available languages if multiple are enabled
    if (enabledLanguages && enabledLanguages.length > 1) {
      websiteSchema.availableLanguage = enabledLanguages.map((lang) => ({
        "@type": "Language",
        name: lang,
      }));
    }

    result.push(websiteSchema);

    return result;
  }, [page, logo, currentLanguage, enabledLanguages]);

  return schemas;
}
