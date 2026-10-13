import { z } from "zod";

export const blogPostSchema = z.object({
  id: z.string(),
  page_id: z.string(),
  slug: z.string(),
  title: z.string(),
  content: z.string(),
  featured_image: z.string().nullable(),
  featured_image_alt: z.string().nullable().optional(),
  excerpt: z.string(),
  author: z.string(),
  // Nullable/optional: legacy or imported blog_posts rows may have a null or
  // absent `tags` column. Render sites guard with `post.tags ?? []`.
  tags: z.array(z.string()).nullish(),
  published: z.boolean(),
  published_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  seo_title: z.string().nullable().optional(),
  seo_description: z.string().nullable().optional(),
  focus_keyword: z.string().nullable().optional(),
  // Optional end-of-article call to action: on/off switch + button label + destination.
  cta_enabled: z.boolean().nullable().optional(),
  cta_text: z.string().nullable().optional(),
  cta_url: z.string().nullable().optional(),
});
