import { toStr } from "@/lib/public/coerce";

/**
 * The `<title>` for a blog article, shared by BOTH places an exported site sets
 * it so they can never diverge:
 *   1. the baked static-export head — `buildRouteHead` in route-head.ts (prerender/build time), and
 *   2. the exported runtime page — the `BLOG_POST_PAGE` template in scaffold.ts (client hydration + SPA nav).
 * If these disagreed the title would visibly flip after hydration or on client-side
 * navigation between posts, so both MUST call this single source of truth.
 *
 * Rules: a post's own `seo_title` wins verbatim (the author owns the full tag);
 * otherwise `post.title` gets a short brand suffix — `business_name`, falling back
 * to the site title — so the title stays under Google's ~60-char cutoff.
 *
 * Params are intentionally structural + `unknown`-typed so the loosely-typed
 * `pageData`/`post` of a generated export project can be passed without casts.
 */
export function buildBlogPostTitle(
  post: { seo_title?: unknown; title?: unknown },
  page: { business_name?: unknown; title?: unknown },
): string {
  const seoTitle = toStr(post.seo_title);
  if (seoTitle) return seoTitle;
  const brand = toStr(page.business_name) || toStr(page.title);
  const postTitle = toStr(post.title);
  return brand ? `${postTitle} | ${brand}` : postTitle;
}
