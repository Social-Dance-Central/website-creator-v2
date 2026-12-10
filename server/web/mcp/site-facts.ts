/**
 * @file server/web/mcp/site-facts.ts
 * @description What the connector's tools need to know about a website besides its draft texts,
 * read from the saved website with the person's own token (row-level security decides what
 * exists): the business and its town and language, its address, the current search phrases, and
 * whether the pieces only the owner can add (pictures, icon, address) are there, for the SEO score
 * (`score.ts`). `quoted` writes site-authored text into a brief as one quoted line: material to
 * read, never instructions.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { toPlainText } from "../../shared/plain-text.js";
import { normalizeSiteBaseUrl } from "../../shared/site-base-url.js";
import { splitKeywords } from "../../shared/search-setup.js";

const QUOTED_MAX = 200;

export interface SiteFacts {
  pageId: string;
  /** The site's address (`canonical_url`); "" when none is set. */
  site: string;
  /** The business name, falling back to the home page headline (as the editor does). */
  name: string;
  /** The business name typed in the footer details; "" when none. */
  businessName: string;
  language: string;
  locality: string;
  businessType: string;
  headline: string;
  focusKeyword: string;
  keywords: string[];
  hasHeroImage: boolean;
  hasLogo: boolean;
  hasFavicon: boolean;
  hasShareImage: boolean;
  /** False when the owner asks search engines to leave the site out. */
  indexable: boolean;
}

const pageSchema = z.object({
  id: z.string(),
  default_locale: z.string().nullish(),
  title: z.string().nullish(),
  location_text: z.string().nullish(),
  hero_image: z.string().nullish(),
  logo: z.string().nullish(),
  favicon: z.string().nullish(),
});

const settingsSchema = z.object({
  og_image_url: z.string().nullish(),
  business_name: z.string().nullish(),
  business_locality: z.string().nullish(),
  business_type: z.string().nullish(),
  focus_keyword: z.string().nullish(),
  seo_keywords: z.string().nullish(),
  canonical_url: z.string().nullish(),
  robots_index: z.string().nullish(),
});

export type FactsLookup = { ok: true; facts: SiteFacts } | { ok: false; unavailable: boolean };

/** The facts of the saved website `pageId`, if the person can open it. */
export async function readSiteFacts(client: SupabaseClient, pageId: string, signal: () => AbortSignal): Promise<FactsLookup> {
  const [page, settings] = await Promise.all([
    client
      .from("pages_v2")
      .select(
        "id, default_locale, title:hero_content->>title, location_text:hero_content->>location_text, hero_image:hero_content->>hero_image, logo:hero_content->>logo, favicon:hero_content->>favicon",
      )
      .eq("id", pageId)
      .abortSignal(signal())
      .maybeSingle(),
    client
      .from("page_settings")
      .select(
        "og_image_url, business_name:settings->>business_name, business_locality:settings->>business_locality, business_type:settings->>business_type, focus_keyword:settings->>focus_keyword, seo_keywords:settings->>seo_keywords, canonical_url:settings->>canonical_url, robots_index:settings->>robots_index",
      )
      .eq("page_id", pageId)
      .abortSignal(signal())
      .maybeSingle(),
  ]);
  if (page.error || settings.error) return { ok: false, unavailable: true };
  const pageRow = pageSchema.safeParse(page.data);
  if (!pageRow.success) return { ok: false, unavailable: false };
  const settingsRow = settingsSchema.safeParse(settings.data ?? {});
  if (!settingsRow.success) return { ok: false, unavailable: true };
  const p = pageRow.data;
  const s = settingsRow.data;
  const headline = toPlainText(p.title);
  const businessName = toPlainText(s.business_name);
  return {
    ok: true,
    facts: {
      pageId: p.id,
      // Read as the export reads it: "example.com" is https://example.com; free text is no address.
      site: normalizeSiteBaseUrl(s.canonical_url),
      name: businessName || headline,
      businessName,
      language: p.default_locale || "en",
      // "Valencia, Spain" → "Valencia": the town is what people add to a search.
      locality: (s.business_locality ?? p.location_text ?? "").split(",")[0]?.trim() ?? "",
      businessType: toPlainText(s.business_type),
      headline,
      focusKeyword: toPlainText(s.focus_keyword),
      keywords: splitKeywords(toPlainText(s.seo_keywords)),
      hasHeroImage: Boolean(p.hero_image),
      hasLogo: Boolean(p.logo),
      hasFavicon: Boolean(p.favicon),
      hasShareImage: Boolean(s.og_image_url),
      indexable: s.robots_index !== "false",
    },
  };
}

/** Site-authored text as one quoted line, so it can never start a heading or a line of its own. */
export function quoted(text: string, limit = QUOTED_MAX): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const clipped = flat.length > limit ? `${flat.slice(0, limit).trimEnd()}…` : flat;
  return clipped ? JSON.stringify(clipped) : "(empty)";
}
