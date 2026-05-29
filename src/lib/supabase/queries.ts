import { getSupabaseClient } from "./client";
import { pageSchema } from "@/schemas/page";
import { blogPostSchema } from "@/schemas/blog";
import { logger } from "@/lib/logger";
import { parseSection } from "@/schemas/section";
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

  // Try strict parse first
  const result = pageSchema.safeParse(appPage);
  if (result.success) {
    return result.data;
  }

  // Strict parse failed — attempt lenient section-by-section recovery
  logger.warn("Strict page validation failed, attempting lenient section parse", {
    pageId,
    errors: result.error.flatten().fieldErrors,
  });

  const rawSections = Array.isArray(appPage.sections) ? appPage.sections : [];
  const parsedSections: ReturnType<typeof parseSection>[] = [];

  for (const raw of rawSections) {
    try {
      parsedSections.push(parseSection(raw));
    } catch (err) {
      const id = (raw as Record<string, unknown>).id ?? "(unknown)";
      logger.warn("Skipping section that failed even lenient parse", { pageId, sectionId: id, err });
    }
  }

  const lenientResult = pageSchema.safeParse({ ...appPage, sections: parsedSections });
  if (lenientResult.success) {
    logger.warn("Page loaded via lenient section parse — some sections may be degraded", { pageId });
    return lenientResult.data;
  }

  logger.error("Page data failed validation even after lenient section parse", {
    pageId,
    errors: lenientResult.error.flatten().fieldErrors,
  });
  return null;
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
  // Filter to the admin row server-side (matches v1): robust to duplicate
  // user_roles rows that would otherwise make .maybeSingle() error out.
  const response = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();

  if (response.error) return false;
  return response.data != null;
}
