import { getSupabaseClient } from "./client";
import { pageSchema } from "@/schemas/page";
import { blogPostSchema } from "@/schemas/blog";
import { logger } from "@/lib/logger";
import { rpcResponseToAppPage, appPageToDbWrites } from "./adapters";
import type { RpcFullPage } from "./adapters";
import type { Page, BlogPost } from "@/types";

export async function fetchPage(pageId: string): Promise<Page | null> {
  const supabase = getSupabaseClient();

  // Try the new normalized schema RPC first
  const response = await supabase.rpc("get_full_page", { p_page_id: pageId });

  if (!response.error && response.data) {
    const rpcData = response.data as RpcFullPage | null;
    if (rpcData) {
      const appPage = rpcResponseToAppPage(rpcData);
      const result = pageSchema.safeParse(appPage);
      if (result.success) {
        return result.data;
      }
      logger.warn("Page data failed validation", { pageId, errors: result.error.flatten().fieldErrors });
    }
  }

  // Fallback: load directly from the legacy flat pages table
  const { data, error } = await supabase
    .from("pages")
    .select("*")
    .eq("id", pageId)
    .single();

  if (error || !data) {
    logger.error("Failed to fetch page", { pageId, error: error?.message ?? "not found" });
    return null;
  }

  const result = pageSchema.safeParse(data);
  if (!result.success) {
    // If strict validation fails, return the raw data cast as Page
    // (legacy rows have extra/missing fields that Zod may reject)
    return data as unknown as Page;
  }

  return result.data;
}

export async function savePage(page: Page): Promise<boolean> {
  const supabase = getSupabaseClient();

  // Try the new normalized schema RPC first
  const { page: pagePayload, settings, sections } = appPageToDbWrites(page);
  const rpcResult = await supabase.rpc("save_full_page", {
    p_page_id: page.id,
    p_page: pagePayload,
    p_settings: settings,
    p_sections: sections,
  });

  if (!rpcResult.error) {
    return true;
  }

  // Fallback: save directly to the legacy flat pages table
  const { error } = await supabase
    .from("pages")
    .update(page as unknown as Record<string, unknown>)
    .eq("id", page.id);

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
