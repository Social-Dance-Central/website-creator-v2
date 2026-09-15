import type { BlogPost } from "@/types";

/**
 * The `BlogPosting` JSON-LD for a blog article, shared by BOTH places an exported
 * site emits it so they can never diverge:
 *   1. the baked static-export head — `buildRouteHead` in route-head.ts (prerender/build time,
 *      serialized into `#blog-post-jsonld` by head-serialize.ts), and
 *   2. the exported runtime page — the `BLOG_POST_PAGE` template in scaffold.ts, whose
 *      `useEffect` re-injects `#blog-post-jsonld` on client hydration + SPA nav.
 * If these disagreed the structured data would flip after hydration or on client-side
 * navigation between posts, so both MUST call this single source of truth.
 *
 * `base` is the normalized site base: the prerender passes the build-time base; the
 * client passes `getSiteBaseUrl()`, which resolves to the same origin at runtime.
 *
 * The returned object has `undefined` fields dropped (via `JSON.parse(JSON.stringify)`),
 * so callers can serialize it directly.
 *
 * No React / DOM / editor deps — safe to ship into exported sites.
 */
export function buildBlogPostSchema(post: BlogPost, base: string): Record<string, unknown> {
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
