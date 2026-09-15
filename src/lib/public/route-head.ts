/**
 * @file route-head.ts
 * @description Pure per-route SEO `<head>` model builder for the static export
 * prerender. `buildRouteHead(route, page, blogPosts)` returns a `HeadModel` for the
 * home, section (`/<slug>`), blog-index (`/blog`) and blog-post (`/blog/<slug>`)
 * routes, mirroring the exact precedence the client hooks use
 * (`use-document-head.ts`, `use-schema-org.ts`, the `SectionPagePreview` /
 * `SectionPage` sub-page head, and the exported Blog / BlogPost templates).
 *
 * The prerender emits the DEFAULT-language document (crawler-correct + hydration-
 * deterministic), so `currentLanguage === defaultLanguage` and no translation merge
 * is needed here — `page` is already the default-language page. `head-serialize.ts`
 * turns a `HeadModel` into the `<head>` HTML that gets spliced into each route.
 *
 * No React / DOM / editor deps — safe to ship into exported sites.
 */
import type { BlogPost, Page, Section } from "@/types";
import { SDC_DEFAULTS } from "@/lib/public/branding-defaults";
import { toStr } from "@/lib/public/coerce";
import { normalizeSiteBaseUrl } from "@/lib/public/normalize-site-base-url";
import { isAdvancedSeoEnabled, subPageHeadFields } from "@/lib/public/subpage-head";
import { buildSchemaOrgSchemas } from "@/lib/public/schema-org";

export interface HeadModel {
  /** `<html lang>` for the route (always the page default at prerender time). */
  lang: string;
  title?: string;
  description?: string;
  /** Absolute canonical URL, or undefined when no usable base is configured. */
  canonicalUrl?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  ogImageAlt?: string;
  ogType: string;
  twitterCardType: string;
  robotsIndex: boolean;
  robotsFollow: boolean;
  enabledLanguages: string[];
  defaultLanguage: string;
  currentLanguage: string;
  /** Schema.org JSON-LD (rendered into the `data-schema-org="true"` script). */
  schemas: Record<string, unknown>[];
  /** BlogPosting JSON-LD for `/blog/<slug>` (rendered into `#blog-post-jsonld`). */
  blogPostSchema?: Record<string, unknown>;
}

/** enabled/default languages via the same pure derivation as `usePublicLanguage`. */
function resolveLanguages(page: Page): { enabledLanguages: string[]; defaultLanguage: string } {
  const defaultLanguage = page.default_language || "en";
  const enabledLanguages =
    page.enabled_languages && page.enabled_languages.length > 0
      ? page.enabled_languages
      : [defaultLanguage];
  return { enabledLanguages, defaultLanguage };
}

/** The sub-page's "main" section — same filter as SectionPage / SectionPagePreview. */
function findMainSection(sections: Section[], slug: string): Section | undefined {
  return sections.find(
    (s) =>
      s.page_slug === slug &&
      s.show &&
      (s.navigation_mode === "page" ||
        (s.navigation_mode === "hidden" && s.hidden_location === "page")),
  );
}

function joinCanonical(base: string, path: string): string | undefined {
  if (!base) return undefined;
  return `${base}${path}`;
}

export function buildRouteHead(route: string, page: Page, blogPosts: BlogPost[]): HeadModel {
  const base = normalizeSiteBaseUrl(page.canonical_url);
  const { enabledLanguages, defaultLanguage } = resolveLanguages(page);
  const currentLanguage = defaultLanguage;
  const logo = page.logo ?? SDC_DEFAULTS.logo;

  const baseModel = {
    lang: defaultLanguage,
    ogType: "website",
    twitterCardType: page.twitter_card_type || "summary_large_image",
    robotsIndex: page.robots_index !== false,
    robotsFollow: page.robots_follow !== false,
    enabledLanguages,
    defaultLanguage,
    currentLanguage,
  } satisfies Partial<HeadModel>;

  const schemas = buildSchemaOrgSchemas({
    page,
    logo,
    currentLanguage,
    enabledLanguages,
    origin: base,
  });

  // ── Blog post: /blog/<slug> ──────────────────────────────────────────────────
  if (route.startsWith("/blog/")) {
    const slug = route.slice("/blog/".length);
    const post = blogPosts.find((p) => p.slug === slug);
    const siteTitle = toStr(page.title);
    // Short brand suffix keeps blog <title>s under Google's ~60-char cutoff.
    // When the post sets its own seo_title we use it verbatim (author owns the full title);
    // otherwise we append the short business_name (falling back to the site title).
    const brand = toStr(page.business_name) || siteTitle;
    return {
      ...baseModel,
      title: post
        ? post.seo_title
          ? post.seo_title
          : `${post.title}${brand ? ` | ${brand}` : ""}`
        : undefined,
      description: post ? post.seo_description || post.excerpt || undefined : undefined,
      ogTitle: post ? post.seo_title || post.title : undefined,
      ogDescription: post ? post.seo_description || post.excerpt || undefined : undefined,
      ogImage: post?.featured_image || undefined,
      ogImageAlt: post?.featured_image_alt || undefined,
      canonicalUrl: post ? joinCanonical(base, `/blog/${post.slug}`) : undefined,
      schemas,
      blogPostSchema: post ? buildBlogPostSchema(post, base) : undefined,
    };
  }

  // ── Blog index: /blog ────────────────────────────────────────────────────────
  if (route === "/blog" && !findMainSection(page.sections ?? [], "blog")) {
    const siteTitle = toStr(page.title);
    const title = siteTitle ? `Blog - ${siteTitle}` : "Blog";
    const description = toStr(page.seo_description) || "Read our latest blog posts";
    return {
      ...baseModel,
      title,
      description,
      ogTitle: title,
      ogDescription: description,
      ogImage: toStr(page.seo_image) || undefined,
      ogImageAlt: toStr(page.og_image_alt) || undefined,
      canonicalUrl: joinCanonical(base, "/blog"),
      schemas,
    };
  }

  // ── Section sub-page: /<slug> ────────────────────────────────────────────────
  if (route !== "/") {
    const slug = route.replace(/^\//, "");
    const mainSection = findMainSection(page.sections ?? [], slug);
    const headFields = subPageHeadFields(page, mainSection);
    // `Section` is a real discriminated union here, so the `metadata` check narrows
    // `content` to what `metadataContentSchema` declares — no cast needed.
    const mainSectionContent =
      mainSection?.type === "metadata" ? mainSection.content : undefined;
    const subPageNoindex =
      isAdvancedSeoEnabled(mainSectionContent) && mainSectionContent?.noindex === true;
    return {
      ...baseModel,
      title: headFields.title,
      description: headFields.description,
      ogTitle: headFields.ogTitle,
      ogDescription: headFields.ogDescription,
      ogImage: toStr(page.seo_image) || undefined,
      ogImageAlt: toStr(page.og_image_alt) || undefined,
      canonicalUrl: isAdvancedSeoEnabled(mainSectionContent) && mainSectionContent?.canonical_url?.trim()
        ? mainSectionContent.canonical_url.trim()
        : joinCanonical(base, `/${slug}`),
      robotsIndex: subPageNoindex ? false : baseModel.robotsIndex,
      schemas,
    };
  }

  // ── Home: / ──────────────────────────────────────────────────────────────────
  const title = toStr(page.title) || "Website";
  const description = toStr(page.seo_description, toStr(page.tagline));
  const ogTitle = toStr(page.og_title, title);
  const ogDescription = toStr(page.og_description, description);
  return {
    ...baseModel,
    title,
    description,
    ogTitle,
    ogDescription,
    ogImage: toStr(page.seo_image) || undefined,
    ogImageAlt: toStr(page.og_image_alt) || undefined,
    canonicalUrl: joinCanonical(base, "/"),
    schemas,
  };
}

/**
 * BlogPosting JSON-LD, mirroring the exported BlogPost template's useEffect
 * (`BLOG_POST_PAGE` in scaffold.ts) so the baked `#blog-post-jsonld` and the
 * client-injected one agree. `base` is the normalized site base (the client uses
 * `getSiteBaseUrl()`, which resolves to the same origin at runtime).
 */
function buildBlogPostSchema(post: BlogPost, base: string): Record<string, unknown> {
  const image = post.featured_image
    ? post.featured_image.startsWith("http")
      ? post.featured_image
      : base + (post.featured_image.startsWith("/") ? post.featured_image : `/${post.featured_image}`)
    : undefined;

  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.seo_title || post.title,
    description: post.seo_description || post.excerpt || "",
    author: post.author ? { "@type": "Person", name: post.author } : undefined,
    datePublished: post.published_at || post.created_at,
    dateModified: post.updated_at,
    image,
    url: `${base}/blog/${post.slug}`,
    mainEntityOfPage: { "@type": "WebPage", "@id": `${base}/blog/${post.slug}` },
    ...(post.tags && post.tags.length > 0 ? { keywords: post.tags.join(", ") } : {}),
  };

  // Drop undefined fields (matches the template's JSON.parse(JSON.stringify(...))).
  return JSON.parse(JSON.stringify(schema)) as Record<string, unknown>;
}
