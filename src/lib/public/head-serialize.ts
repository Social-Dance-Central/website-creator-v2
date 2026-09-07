/**
 * @file head-serialize.ts
 * @description Serialize a `HeadModel` (`route-head.ts`) into the `<head>` HTML that
 * the export prerender splices into each route's `<!--ROUTE_HEAD:START-->…END-->`
 * region. Emits the EXACT selectors/attributes the client hooks query
 * (`use-document-head.ts` `updateMetaTag` names, `link[rel=canonical]`,
 * `[data-schema-org="true"]`, `#blog-post-jsonld`) so the post-hydration effects
 * update those tags in place instead of duplicating them. Everything is HTML-escaped.
 *
 * Pure + dependency-light (only the shared `getOgLocale`) — safe to ship into exports.
 */
import { getOgLocale } from "@/lib/public/schema-org";
import type { HeadModel } from "@/lib/public/route-head";

/** HTML-escape for attribute values and text nodes. */
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/** Serialize a JSON-LD payload safely inside a `<script>` (escape `<`). */
function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function metaName(name: string, content: string): string {
  return `<meta name="${escapeHtml(name)}" content="${escapeHtml(content)}" />`;
}

function metaProperty(property: string, content: string): string {
  return `<meta property="${escapeHtml(property)}" content="${escapeHtml(content)}" />`;
}

export function serializeHead(model: HeadModel): string {
  const lines: string[] = [];

  if (model.title) {
    lines.push(`<title>${escapeHtml(model.title)}</title>`);
  }
  if (model.description) {
    lines.push(metaName("description", model.description));
  }

  // Canonical + og:url. When a base is configured we bake the absolute URL; when it
  // is not, fall back to the shell's runtime dynamic-url script (data-dynamic-url).
  if (model.canonicalUrl) {
    lines.push(`<link rel="canonical" href="${escapeHtml(model.canonicalUrl)}" />`);
    lines.push(metaProperty("og:url", model.canonicalUrl));
  } else {
    lines.push(`<link rel="canonical" href="" data-dynamic-url="true" />`);
    lines.push(`<meta property="og:url" content="" data-dynamic-url="true" />`);
  }

  lines.push(metaProperty("og:type", model.ogType));

  if (model.ogTitle) {
    lines.push(metaProperty("og:title", model.ogTitle));
    lines.push(metaName("twitter:title", model.ogTitle));
  }
  if (model.ogDescription) {
    lines.push(metaProperty("og:description", model.ogDescription));
    lines.push(metaName("twitter:description", model.ogDescription));
  }
  if (model.ogImage) {
    lines.push(
      `<meta property="og:image" content="${escapeHtml(model.ogImage)}" data-local-path="${escapeHtml(model.ogImage)}" />`,
    );
    lines.push(
      `<meta name="twitter:image" content="${escapeHtml(model.ogImage)}" data-local-path="${escapeHtml(model.ogImage)}" />`,
    );
  }
  if (model.ogImageAlt) {
    lines.push(metaProperty("og:image:alt", model.ogImageAlt));
    lines.push(metaName("twitter:image:alt", model.ogImageAlt));
  }

  lines.push(metaName("twitter:card", model.twitterCardType));

  const robots = `${model.robotsIndex ? "index" : "noindex"}, ${model.robotsFollow ? "follow" : "nofollow"}`;
  lines.push(metaName("robots", robots));

  // hreflang alternates + x-default — only with a real base and >1 language,
  // mirroring use-document-head.ts (non-default languages carry `?lang=`).
  if (model.enabledLanguages.length > 1 && model.canonicalUrl) {
    const baseUrl = model.canonicalUrl;
    for (const lang of model.enabledLanguages) {
      const href =
        lang === model.defaultLanguage
          ? baseUrl
          : `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}lang=${lang}`;
      lines.push(`<link rel="alternate" hreflang="${escapeHtml(lang)}" href="${escapeHtml(href)}" />`);
    }
    lines.push(`<link rel="alternate" hreflang="x-default" href="${escapeHtml(baseUrl)}" />`);
  }

  // og:locale (+ alternates) — mirrors use-document-head.ts (>1 language only).
  if (model.enabledLanguages.length > 1) {
    lines.push(metaProperty("og:locale", getOgLocale(model.currentLanguage)));
    for (const lang of model.enabledLanguages.filter((l) => l !== model.currentLanguage)) {
      lines.push(metaProperty("og:locale:alternate", getOgLocale(lang)));
    }
  }

  // JSON-LD (Schema.org) — into the [data-schema-org="true"] script the hook reuses.
  if (model.schemas.length > 0) {
    lines.push(
      `<script type="application/ld+json" data-schema-org="true">${serializeJsonLd(model.schemas)}</script>`,
    );
  }

  // BlogPosting JSON-LD — into the #blog-post-jsonld script the BlogPost page reuses.
  if (model.blogPostSchema) {
    lines.push(
      `<script type="application/ld+json" id="blog-post-jsonld">${serializeJsonLd(model.blogPostSchema)}</script>`,
    );
  }

  return lines.join("\n    ");
}
