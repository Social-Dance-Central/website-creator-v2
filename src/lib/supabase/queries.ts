import { getSupabaseClient } from "./client";
import { pluralize } from "@/lib/editor/format";
import { validatePageRoutes } from "@/lib/page-nodes";
import { pageSchema, lenientPageSchema } from "@/schemas/page";
import { blogPostSchema } from "@/schemas/blog";
import { logger } from "@/lib/logger";
import { parseSection } from "@/schemas/section";
import { rpcResponseToAppPage, appPageToDbWrites } from "./adapters";
import type { RpcFullPage } from "./adapters";
import type { Page, BlogPost } from "@/types";

/** The current user's effective role on a page, surfaced as a tag in the selector. */
export type PageRole = "owner" | "admin" | "editor" | "viewer";

/** Lightweight summary of a page for the multi-page selector. */
export interface PageSummary {
  id: string;
  title: string;
  slug: string;
  status: string;
  updated_at: string;
  /** The current user's role on this page (owner / admin / collaborator role). */
  userRole: PageRole;
}

/** Shape of the columns selected by {@link listMyPages}. */
interface PageSummaryRow {
  id: string;
  owner_id: string | null;
  slug: string | null;
  status: string | null;
  updated_at: string;
  hero_content: { title?: unknown } | null;
}

/**
 * Map a raw pages_v2 row to a {@link PageSummary} (title from hero_content, slug
 * fallback). The role is derived from ownership, the caller's collaborator map,
 * and global-admin status — see {@link listMyPages}.
 */
export function mapRowToPageSummary(
  row: PageSummaryRow,
  opts: { userId?: string; roleByPage: Map<string, string>; isAdmin: boolean },
): PageSummary {
  const heroTitle = typeof row.hero_content?.title === "string" ? row.hero_content.title : "";
  const slug = row.slug ?? "";
  return {
    id: row.id,
    title: heroTitle || slug || "Untitled",
    slug,
    status: row.status ?? "draft",
    updated_at: row.updated_at,
    userRole: resolvePageRole(row, opts),
  };
}

/**
 * Resolve the current user's role on a page. Precedence: owner of the row →
 * explicit collaborator role → global admin → viewer fallback.
 */
function resolvePageRole(
  row: PageSummaryRow,
  { userId, roleByPage, isAdmin }: { userId?: string; roleByPage: Map<string, string>; isAdmin: boolean },
): PageRole {
  if (userId && row.owner_id === userId) return "owner";
  const collabRole = roleByPage.get(row.id);
  if (collabRole === "admin" || collabRole === "editor" || collabRole === "viewer") {
    return collabRole;
  }
  if (isAdmin) return "admin";
  return "viewer";
}

/**
 * List every page the current user can edit (owned + accepted-collaborator),
 * ordered most-recently-updated first. Relies on RLS — no explicit owner filter.
 * Each page carries the user's {@link PageRole}; pass the caller's global-admin
 * flag so non-owned pages tag as "admin" when applicable. Failures reject.
 */
export async function listMyPages(isAdmin = false): Promise<PageSummary[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("pages_v2")
    .select("id, owner_id, slug, status, updated_at, hero_content")
    .order("updated_at", { ascending: false });

  if (error) {
    logger.error("Failed to list pages", { error: error.message });
    throw new Error("Could not load pages. Please try again.");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const userId = user?.id;

  // Fetch the user's accepted collaborator roles once so non-owned pages can be
  // tagged with their real role (editor/viewer). If RLS blocks this select the
  // map is empty and those pages fall back to admin/viewer in resolvePageRole.
  const roleByPage = new Map<string, string>();
  if (userId) {
    const { data: collabRows, error: collabError } = await supabase
      .from("page_collaborators")
      .select("page_id, role")
      .eq("user_id", userId)
      .not("accepted_at", "is", null);

    if (collabError) {
      logger.warn("Failed to list collaborator roles for page tags", { error: collabError.message });
    } else {
      for (const r of (collabRows as { page_id: string; role: string }[] | null) ?? []) {
        roleByPage.set(r.page_id, r.role);
      }
    }
  }

  return (data as PageSummaryRow[]).map((row) =>
    mapRowToPageSummary(row, { userId, roleByPage, isAdmin }),
  );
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
    throw new Error(createError.message || "Failed to create page");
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

export class IncompletePageError extends Error {
  constructor(readonly recoveryData: unknown) {
    super("Saved content could not be loaded safely. Download the original data before contacting support.");
  }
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

  let appPage: ReturnType<typeof rpcResponseToAppPage>;
  try { appPage = rpcResponseToAppPage(rpcData); }
  catch { throw new IncompletePageError(rpcData); }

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
  const droppedSectionIds: string[] = [];

  for (const raw of rawSections) {
    try {
      parsedSections.push(parseSection(raw));
    } catch (err) {
      const rawId = (raw as Record<string, unknown>).id;
      const id = typeof rawId === "string" ? rawId : "(unknown)";
      droppedSectionIds.push(id);
      logger.error("Skipping section that failed even lenient parse", { pageId, sectionId: id, err });
    }
  }

  // A dropped section is silent data loss in waiting: it is absent from the
  // editor's in-memory page, so a save would delete it server-side. Name the ids
  // at error level — the user-facing half is the `loadWarning` set below, which
  // raises the recovery banner and makes `savePage` refuse outright.
  if (droppedSectionIds.length > 0) {
    logger.error("Sections could not be loaded and would be deleted by a save", {
      pageId,
      sectionIds: droppedSectionIds,
    });
  }

  // Validate against the lenient page schema, whose `sections` accept the
  // strict-or-unknown union — otherwise a section salvaged only as an unknown
  // shape would fail the strict `pageSchema.sections` array here and re-null the
  // whole page (defeating the point of the section-by-section recovery).
  const lenientResult = lenientPageSchema.safeParse({ ...appPage, sections: parsedSections });
  if (lenientResult.success) {
    logger.warn("Page loaded via lenient section parse — some sections may be degraded", { pageId });
    // Cast: the lenient schema's `sections` union includes the unknown-section
    // shape, which the app `Section` type doesn't enumerate. Section content is
    // read defensively downstream, so a degraded section is safe to surface.
    //
    // Only block (via `loadWarning`, which raises the recovery banner and makes
    // `savePage` refuse) when a section was ACTUALLY dropped — that is the real
    // data-loss case, because the dropped section would be deleted server-side by
    // a save. A page that merely missed the strict `pageSchema` but kept every
    // section through the lenient parse is safe to edit and save; loading it
    // silently restores the pre-#393 behavior (the strict/lenient scaffolding
    // predates #393; only the blocking `loadWarning` stamp was added by it).
    if (droppedSectionIds.length > 0) {
      return { ...lenientResult.data,
        loadWarning: "Some saved content could not be loaded safely. Download the original data and reload before saving.",
        recoveryData: rpcData,
      } as unknown as Page;
    }
    return lenientResult.data as unknown as Page;
  }

  logger.error("Page data failed validation even after lenient section parse", {
    pageId,
    errors: lenientResult.error.flatten().fieldErrors,
  });
  throw new IncompletePageError(rpcData);
}

export class SaveConflictError extends Error { override name = "SaveConflictError"; }

/**
 * Persist the whole page through the versioned `save_full_page_v2` RPC and
 * return the new revision.
 *
 * Throws (never resolves a boolean) so the reason survives to the caller, which
 * surfaces `error.message` to the user — a swallowed failure left the editor
 * showing an "error" dot with no explanation (A-27). Refuses outright when the
 * page loaded degraded, when there is no baseline revision, or when the
 * serializer lost every section (A-21).
 *
 * `loadWarning` is now only set by `fetchPage` when a section was genuinely
 * dropped (real data loss), so this refusal is correctly scoped to that case — a
 * benign strict-parse miss that kept every section carries no `loadWarning` and
 * saves normally.
 */
export async function savePage(page: Page, baseline: Page = page): Promise<number> {
  if (page.loadWarning || baseline.loadWarning) throw new Error(page.loadWarning ?? baseline.loadWarning);
  if (baseline.version === undefined) throw new Error("Reload required: download your draft and reload before saving.");
  // The DB trigger `validate_page_navigation` rejects the whole save for one bad
  // page URL with no indication which; fail first with a message naming the page.
  const routeProblems = validatePageRoutes(page.sections ?? []);
  if (routeProblems[0]) throw new Error(`Can't save: ${routeProblems[0].message}. Fix it in the Pages tab.`);
  const supabase = getSupabaseClient();
  const { page: pagePayload, settings, sections, translations } = appPageToDbWrites(page);

  // The save deletes every baseline section that is absent from `sections`. If
  // the in-memory page still has sections but serialization produced none,
  // something upstream lost them — refuse rather than persist the deletion (A-21).
  const liveSectionCount = page.sections?.length ?? 0;
  if (liveSectionCount > 0 && sections.length === 0) {
    logger.error("Refusing to save an empty sections payload", { pageId: page.id, liveSectionCount });
    throw new Error(
      `Refusing to save: ${pluralize(liveSectionCount, "section")} in the editor serialized to none, which would delete them.`,
    );
  }

  const previous = appPageToDbWrites(baseline);
  const { data, error } = await supabase.rpc("save_full_page_v2", {
    p_page_id: page.id, p_page: pagePayload, p_settings: settings,
    p_sections: sections, p_translations: translations, p_expected_version: baseline.version,
    p_deletions: {
      sections: previous.sections.filter(s => !sections.some(next => next.id === s.id)).map(s => s.id),
      pageTranslations: previous.translations.page.filter(t => !translations.page.some(next => next.locale === t.locale)).map(t => t.locale),
      sectionTranslations: previous.translations.sections.filter(t => !translations.sections.some(next => next.section_id === t.section_id && next.locale === t.locale))
        .map(t => ({ section_id: t.section_id, locale: t.locale })),
    },
  }) as { data: unknown; error: { code?: string; message: string } | null };
  if (error) {
    if (error.code === "40001") throw new SaveConflictError("This page changed in another session. Download your draft and reload to continue.");
    throw new Error(error.message || "Couldn't save. Please try again.");
  }
  if (typeof data !== "number") throw new Error("Save response was incomplete. Reload to check the saved page.");
  return data;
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
    throw new Error("Could not load blog posts. Please try again.");
  }

  return (response.data as unknown[]).map((row) => {
    const result = blogPostSchema.safeParse(row);
    if (!result.success) throw new Error("Some blog posts could not be loaded safely. Please contact support.");
    return result.data;
  });
}

export async function saveBlogPost(post: BlogPost): Promise<boolean> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("blog_posts")
    // Conflict on the primary key (the row's true identity), not (page_id,slug):
    // renaming a post's slug produces no (page_id,slug) conflict, so an upsert
    // keyed on that would attempt an INSERT carrying the existing id → PK
    // violation. The UNIQUE(page_id, slug) constraint still surfaces genuine
    // duplicate-slug collisions as an error.
    .upsert(post, { onConflict: "id" });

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

// ---------------------------------------------------------------------------
// Collaborators (page sharing)
// ---------------------------------------------------------------------------

/** A row of {@link page_collaborators} as surfaced to the editor UI. */
export interface Collaborator {
  id: string;
  user_id: string;
  role: string;
  invited_email: string | null;
  accepted_at: string | null;
  invited_at: string;
}

/** Shape of a row returned by the {@link listCollaborators} select. */
interface CollaboratorRow {
  id: string;
  user_id: string;
  role: string;
  invited_email: string | null;
  accepted_at: string | null;
  invited_at: string;
}

/** Result of the `add_collaborator` RPC (jsonb). */
export interface AddCollaboratorResult {
  status: string;
  user_id?: string;
  role?: string;
}

/**
 * List the collaborators of a page, oldest invite first. Owners can SELECT
 * their own pages' collaborator rows directly under RLS. Returns [] on error.
 */
export async function listCollaborators(pageId: string): Promise<Collaborator[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("page_collaborators")
    .select("id, user_id, role, invited_email, accepted_at, invited_at")
    .eq("page_id", pageId)
    .order("invited_at", { ascending: true });

  if (error) {
    logger.error("Failed to list collaborators", { pageId, error: error.message });
    return [];
  }

  return (data as CollaboratorRow[]).map((row) => ({
    id: row.id,
    user_id: row.user_id,
    role: row.role,
    invited_email: row.invited_email,
    accepted_at: row.accepted_at,
    invited_at: row.invited_at,
  }));
}

/**
 * Map an `add_collaborator` RPC error to a human message. The RPC raises typed
 * exceptions (SQLSTATE via `USING ERRCODE`) for the non-happy paths, and
 * PostgREST returns its own codes when the function/columns are missing (a DB
 * that never had the collaborator migration applied). We surface the specific
 * cause rather than a blanket "try again" so failures are diagnosable.
 */
function describeAddCollaboratorError(error: { code?: string; message: string }): string {
  switch (error.code) {
    case "42501": // caller is neither the page owner nor an app-admin
      return "You don't have permission to add collaborators to this page.";
    case "22023": // invalid role / empty email
      return "Enter a valid email and pick a role.";
    case "P0002": // page not found
      return "This page no longer exists.";
    case "PGRST202": // PostgREST: function not found in schema cache
      return "Collaborators aren't enabled on this environment yet (the add_collaborator database migration hasn't been applied).";
    default:
      // Surface the real error text — it is far more useful than "try again".
      return `Couldn't add collaborator: ${error.message}`;
  }
}

/**
 * Invite a collaborator by email via the owner-only `add_collaborator` RPC,
 * which resolves the email to an auth user with elevated privileges. Returns the
 * parsed jsonb status object on success. Throws an Error carrying the specific
 * cause (see {@link describeAddCollaboratorError}) if the RPC rejects, so the
 * caller can surface it in a toast.
 */
export async function addCollaborator(
  pageId: string,
  email: string,
  role: string,
): Promise<AddCollaboratorResult> {
  const supabase = getSupabaseClient();
  const response = await supabase.rpc("add_collaborator", {
    p_page_id: pageId,
    p_email: email,
    p_role: role,
  });

  if (response.error) {
    logger.error("Failed to add collaborator", {
      pageId,
      code: response.error.code,
      error: response.error.message,
    });
    throw new Error(describeAddCollaboratorError(response.error));
  }

  return response.data as AddCollaboratorResult;
}

/**
 * Remove a collaborator row by id. Owners can DELETE their own pages'
 * collaborator rows directly under RLS. Returns true on success.
 */
export async function removeCollaborator(collaboratorId: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("page_collaborators")
    .delete()
    .eq("id", collaboratorId);

  if (error) {
    logger.error("Failed to remove collaborator", { collaboratorId, error: error.message });
  }
  return !error;
}

/**
 * Change a collaborator's role. There is no dedicated RPC — page owners can
 * UPDATE their own pages' collaborator rows directly under RLS, so this is a
 * direct-table update mirroring {@link removeCollaborator}. `role` should be
 * `"editor"` or `"viewer"`. Returns true on success.
 */
export async function updateCollaboratorRole(
  collaboratorId: string,
  role: string,
): Promise<boolean> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("page_collaborators")
    .update({ role })
    .eq("id", collaboratorId);

  if (error) {
    logger.error("Failed to update collaborator role", { collaboratorId, error: error.message });
  }
  return !error;
}

// ---------------------------------------------------------------------------
// Page ownership (admin-only transfer)
// ---------------------------------------------------------------------------

/** Result of the `transfer_page_ownership` RPC (jsonb). */
export interface TransferOwnershipResult {
  status: string;
  user_id?: string;
  email?: string;
}

/**
 * Resolve a page's owner to an email via the admin-only `get_page_owner_email`
 * RPC (SECURITY DEFINER reads auth.users, which the browser cannot). Returns the
 * owner email, or null if missing / on error.
 */
export async function getPageOwnerEmail(pageId: string): Promise<string | null> {
  const supabase = getSupabaseClient();
  const response = await supabase.rpc("get_page_owner_email", {
    p_page_id: pageId,
  });

  if (response.error) {
    logger.error("Failed to get page owner email", { pageId, error: response.error.message });
    return null;
  }

  return (response.data as string | null) ?? null;
}

/**
 * Transfer a page to a new owner by email via the admin-only
 * `transfer_page_ownership` RPC, which resolves the email to an auth user and
 * reassigns owner_id with elevated privileges. Returns the parsed jsonb status
 * object on success. Throws a friendly Error if the RPC rejects (e.g. caller is
 * not an admin) so the caller can surface a toast.
 */
export async function transferPageOwnership(
  pageId: string,
  email: string,
): Promise<TransferOwnershipResult> {
  const supabase = getSupabaseClient();
  const response = await supabase.rpc("transfer_page_ownership", {
    p_page_id: pageId,
    p_email: email,
  });

  if (response.error) {
    logger.error("Failed to transfer page ownership", { pageId, error: response.error.message });
    throw new Error("Couldn't transfer ownership. Please try again.");
  }

  return response.data as TransferOwnershipResult;
}
