import { getSupabaseClient } from "./client";
import { pageSchema } from "@/schemas/page";
import { blogPostSchema } from "@/schemas/blog";
import { logger } from "@/lib/logger";
import { parseSection } from "@/schemas/section";
import { rpcResponseToAppPage, appPageToDbWrites } from "./adapters";
import type { RpcFullPage } from "./adapters";
import type { Page, BlogPost } from "@/types";

/** Lightweight summary of a page for the multi-page selector. */
export interface PageSummary {
  id: string;
  title: string;
  slug: string;
  status: string;
  updated_at: string;
}

/** Shape of the columns selected by {@link listMyPages}. */
interface PageSummaryRow {
  id: string;
  slug: string | null;
  status: string | null;
  updated_at: string;
  hero_content: { title?: unknown } | null;
}

/** Map a raw pages_v2 row to a {@link PageSummary} (title from hero_content, slug fallback). */
export function mapRowToPageSummary(row: PageSummaryRow): PageSummary {
  const heroTitle = typeof row.hero_content?.title === "string" ? row.hero_content.title : "";
  const slug = row.slug ?? "";
  return {
    id: row.id,
    title: heroTitle || slug || "Untitled",
    slug,
    status: row.status ?? "draft",
    updated_at: row.updated_at,
  };
}

/**
 * List every page the current user can edit (owned + accepted-collaborator),
 * ordered most-recently-updated first. Relies on RLS — no explicit owner filter.
 * Returns [] on error.
 */
export async function listMyPages(): Promise<PageSummary[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("pages_v2")
    .select("id, slug, status, updated_at, hero_content")
    .order("updated_at", { ascending: false });

  if (error) {
    logger.error("Failed to list pages", { error: error.message });
    return [];
  }

  return (data as PageSummaryRow[]).map(mapRowToPageSummary);
}

/**
 * Create a new page (pages_v2 row + matching page_settings row) for the current
 * user and return its id. Generates a unique slug so it never collides with an
 * existing page. Used both for first-login auto-create and the "New Page" action.
 */
export async function createPage(opts?: { title?: string; slug?: string }): Promise<string | null> {
  const supabase = getSupabaseClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");

  const slug = opts?.slug ?? `page-${crypto.randomUUID().slice(0, 8)}`;

  const { data: newPage, error: createError } = await supabase
    .from("pages_v2")
    .insert({
      owner_id: user.id,
      slug,
      status: "draft",
      default_locale: "en",
      hero_layout: "centered",
      hero_content: { title: opts?.title ?? "Untitled Page", tagline: "" },
      social_links: [],
    })
    .select("id")
    .single();

  if (createError) {
    logger.error("Failed to create page", {
      code: createError.code,
      message: createError.message,
      details: createError.details,
      hint: createError.hint,
    });
    return null;
  }

  const newId = String(newPage.id);

  const { error: settingsError } = await supabase
    .from("page_settings")
    .insert({ page_id: newId, settings: {} });

  if (settingsError) {
    logger.error("Failed to create page settings", { pageId: newId, error: settingsError.message });
  }

  return newId;
}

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
