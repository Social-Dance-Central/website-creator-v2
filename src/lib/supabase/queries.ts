import { getSupabaseClient } from "./client";
import { pageSchema } from "@/schemas/page";
import { blogPostSchema } from "@/schemas/blog";
import { logger } from "@/lib/logger";
import { rpcResponseToAppPage, appPageToDbWrites } from "./adapters";
import type { RpcFullPage } from "./adapters";
import type { Page, BlogPost } from "@/types";

export async function fetchPage(pageId: string): Promise<Page | null> {
  const supabase = getSupabaseClient();
  const response = await supabase.rpc("get_full_page", { p_page_id: pageId });

  if (response.error) {
    logger.error("Failed to fetch page", { pageId, error: response.error.message });
    return null;
  }

  const rpcData = response.data as RpcFullPage | null;
  if (!rpcData) {
    logger.warn("Page not found or not authorized", { pageId });
    return null;
  }

  const appPage = rpcResponseToAppPage(rpcData);

  const result = pageSchema.safeParse(appPage);
  if (!result.success) {
    logger.warn("Page data failed validation", { pageId, errors: result.error.flatten().fieldErrors });
    return null;
  }

  return result.data;
}

export async function savePage(page: Page): Promise<boolean> {
  const supabase = getSupabaseClient();
  const { page: pagePayload, settings, sections } = appPageToDbWrites(page);

  const { error } = await supabase.rpc("save_full_page", {
    p_page_id: page.id,
    p_page: pagePayload,
    p_settings: settings,
    p_sections: sections,
  });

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
