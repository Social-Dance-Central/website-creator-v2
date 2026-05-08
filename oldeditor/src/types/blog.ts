export interface BlogPost {
  id: string;
  page_id: string;
  slug: string;
  title: string;
  content: string;
  featured_image: string | null;
  featured_image_alt?: string;
  excerpt: string;
  author: string;
  tags: string[];
  published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  // SEO fields
  seo_title?: string;
  seo_description?: string;
  focus_keyword?: string;
}
