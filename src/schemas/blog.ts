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
  tags: z.array(z.string()),
  published: z.boolean(),
  published_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  seo_title: z.string().nullable().optional(),
  seo_description: z.string().nullable().optional(),
  focus_keyword: z.string().nullable().optional(),
});
