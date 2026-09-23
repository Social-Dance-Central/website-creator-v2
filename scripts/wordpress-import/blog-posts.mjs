/**
 * @file scripts/wordpress-import/blog-posts.mjs
 * @description Convert WP posts (model.posts) into `blog_posts` rows for the target
 * page. Blog posts persist independently of save_full_page (own table, REST upsert
 * on `id`). Content is the post's Gutenberg markup with block-comment scaffolding
 * stripped to clean rich HTML (the editor renders it via RichTextContent).
 */
import { randomUUID } from "node:crypto";

/** Strip `<!-- wp:… -->` / `<!-- /wp:… -->` block delimiters, keep the inner HTML. */
export function stripBlockComments(html) {
  return (html || "")
    .replace(/<!--\s*\/?wp:[a-z0-9/-]+(\s+\{[\s\S]*?\})?\s*\/?\s*-->/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * @param model  parsed WXR model (has .posts and .attachments)
 * @param pageId target pages_v2 id the posts belong to
 * @returns blog_posts rows (published posts only, newest first)
 */
export function buildBlogPosts(model, pageId) {
  const attById = model.attachments || {};
  return model.posts
    .filter((p) => p.status === "publish" && p.slug && p.slug !== "hello-world")
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .map((p) => {
      const featured = p.featuredImageId && attById[p.featuredImageId]
        ? attById[p.featuredImageId]
        : null;
      return {
        id: randomUUID(),
        page_id: pageId,
        slug: p.slug,
        title: p.title,
        content: stripBlockComments(p.html),
        excerpt: (p.excerpt || "").trim(),
        featured_image: featured?.url || null,
        featured_image_alt: featured?.alt || null,
        author: "Terra Livre Resort",
        seo_title: p.seo?.title || null,
        seo_description: p.seo?.description || null,
        focus_keyword: null,
        published: true,
        published_at: p.date ? new Date(p.date.replace(" ", "T") + "Z").toISOString() : null,
        tags: p.tags && p.tags.length ? p.tags : [],
      };
    });
}
