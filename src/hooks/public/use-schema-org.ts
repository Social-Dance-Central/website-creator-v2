import { useEffect } from "react";
import type { Page, Section } from "@/types";
import { buildSchemaOrgSchemas } from "@/lib/public/schema-org";

interface UseSchemaOrgArgs {
  page: Page | null;
  /** Sections rendered on the current route (drives the route-scoped FAQPage block). */
  routeSections?: Section[];
  /** The sub-page's node (its "Event details"). Omit on the home page. */
  pageNode?: Section;
  logo?: string;
  currentLanguage?: string;
  enabledLanguages?: string[];
  enabled?: boolean;
}

const SCHEMA_ORG_SELECTOR = '[data-schema-org="true"]';

/**
 * Injects Schema.org JSON-LD structured data into the document head on the live
 * public pages, mirroring the v1 editor's `useSchemaOrg`. Emits an Organization
 * block (only when a business name is present) and a WebSite block (always),
 * matching v1's exact field-presence conditions.
 *
 * The payload itself is built by the shared, pure `buildSchemaOrgSchemas`
 * (`@/lib/public/schema-org`) so the static export prerender and this hook stay in
 * lock-step. Head injection/cleanup follows the style of `use-document-head.ts`.
 * The whole payload lives in a single `<script type="application/ld+json">` tag
 * found or created via the `[data-schema-org="true"]` selector, so concurrent
 * callers / re-renders never produce duplicate tags.
 *
 * Pass `enabled: false` (editor preview) to skip injection entirely; a null
 * `page` is also skipped. The hook is always invoked unconditionally by callers —
 * the skip happens inside the effect.
 */
export function useSchemaOrg({
  page,
  routeSections,
  pageNode,
  logo,
  currentLanguage,
  enabledLanguages,
  enabled = true,
}: UseSchemaOrgArgs): void {
  useEffect(() => {
    if (!enabled || !page) return;

    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const schemas = buildSchemaOrgSchemas({
      page,
      sections: routeSections,
      pageNode,
      logo,
      currentLanguage,
      enabledLanguages,
      origin,
    });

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
  }, [page, routeSections, pageNode, logo, currentLanguage, enabledLanguages, enabled]);
}
