import { getSupabaseClient } from "./client";
import { pageSchema } from "@/schemas/page";
import { blogPostSchema } from "@/schemas/blog";
import { logger } from "@/lib/logger";
import type { Page, BlogPost } from "@/types";

export async function fetchPage(pageId: string, userId: string): Promise<Page | null> {
  const supabase = getSupabaseClient();
  const response = await supabase
    .from("pages_v2")
    .select("*")
    .eq("id", pageId)
    .eq("owner_id", userId)
    .single();

  if (response.error) {
    logger.error("Failed to fetch page", { pageId, error: response.error.message });
    return null;
  }

  const result = pageSchema.safeParse(response.data as unknown);
  if (!result.success) {
    logger.warn("Page data failed validation", { pageId, errors: result.error.flatten().fieldErrors });
    return null;
  }

  return result.data;
}

export async function savePage(page: Page): Promise<boolean> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("pages_v2")
    .update(page)
    .eq("id", page.id)
    .eq("owner_id", page.owner_id);

  if (error) {
    logger.error("Failed to save page", { pageId: page.id, error: error.message });
    return false;
  }

  return true;
}

export async function fetchBlogPosts(pageId: string): Promise<BlogPost[]> {
  const supabase = getSupabaseClient();
  const response = await supabase
    .from("blog_posts")
    .select("*")
    .eq("page_id", pageId)
    .order("created_at", { ascending: false });

  if (response.error) {
    logger.error("Failed to fetch blog posts", { pageId, error: response.error.message });
    return [];
  }

  return (response.data as unknown[]).flatMap((row) => {
    const result = blogPostSchema.safeParse(row);
    return result.success ? [result.data] : [];
  });
}

export async function saveBlogPost(post: BlogPost): Promise<boolean> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("blog_posts")
    .upsert(post, { onConflict: "page_id,slug" });

  if (error) {
    logger.error("Failed to save blog post", { postId: post.id, error: error.message });
    return false;
  }

  return true;
}

export async function deleteBlogPost(postId: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("blog_posts")
    .delete()
    .eq("id", postId);

  if (error) {
    logger.error("Failed to delete blog post", { postId, error: error.message });
    return false;
  }

  return true;
}

export async function checkIsAdmin(userId: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  const response = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .single();

  if (response.error) return false;
  const row = response.data as { role: string };
  return row.role === "admin";
}
