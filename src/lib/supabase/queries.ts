import { getSupabaseClient } from "./client";
import { pluralize } from "@/lib/editor/format";
import { validatePageRoutes } from "@/lib/page-nodes";
import { pageSchema, lenientPageSchema } from "@/schemas/page";
import { blogPostSchema } from "@/schemas/blog";
import { logger } from "@/lib/logger";
import { parseSection, quarantineSection } from "@/schemas/section";
import { rpcResponseToAppPage, appPageToDbWrites } from "./adapters";
import type { RpcFullPage } from "./adapters";
import { buildSaveFullPagePayload } from "@shared/save-full-page-payload";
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
  const parsedSections: Array<
    ReturnType<typeof parseSection> | ReturnType<typeof quarantineSection>
  > = [];
  const quarantinedSectionIds: string[] = [];

  rawSections.forEach((raw, index) => {
    try {
      parsedSections.push(parseSection(raw));
    } catch (err) {
      // Loss-free load (D2): a section that fails even the lenient unknown-section
      // parse is NEVER dropped. It is preserved verbatim as a quarantined opaque
      // blob, which renders read-only and is held out of the save payload (see
      // `savePage`) so the untouched server row survives rather than being deleted.
      const quarantined = quarantineSection(raw, index);
      parsedSections.push(quarantined);
      quarantinedSectionIds.push(quarantined.id);
      logger.warn("Quarantined a section that failed lenient parse", {
        pageId,
        sectionId: quarantined.id,
        err,
      });
    }
  });

  // Validate against the lenient page schema, whose `sections` accept the
  // strict-or-unknown-or-quarantined union (and whose `translations` are a
  // passthrough record) — otherwise a section salvaged only as an unknown/
  // quarantined shape, or a malformed translation override, would fail the strict
  // `pageSchema` here and re-null the whole page, defeating the recovery.
  const lenientResult = lenientPageSchema.safeParse({ ...appPage, sections: parsedSections });
  if (lenientResult.success) {
    logger.warn("Page loaded via lenient recovery — some sections/translations may be degraded", {
      pageId,
      quarantinedSectionIds,
    });
    // Cast: the lenient schema's `sections` union includes the unknown/quarantined
    // shapes, which the app `Section` type doesn't enumerate. Section content is
    // read defensively downstream, so a degraded section is safe to surface. The
    // load is non-blocking (D4): no warning is stamped on the Page — the editor
    // store derives its transient `loadDiagnostics` from the quarantine markers.
    return { ...lenientResult.data } as unknown as Page;
  }

  logger.error("Page data failed validation even after lenient section parse", {
    pageId,
    errors: lenientResult.error.flatten().fieldErrors,
  });
  throw new IncompletePageError(rpcData);
}

export class SaveConflictError extends Error { override name = "SaveConflictError"; }
export class GithubRepositoryConflictError extends Error {
  override name = "GithubRepositoryConflictError";
}

interface GithubRepositoryDraft {
  version: 1;
  desired: string;
  expectedPersisted: string | null;
}

interface GithubRepositoryWriteState {
  desired: string;
  persisted: string;
  expectedPersisted: string | null;
  initialized: boolean;
  dirty: boolean;
  recovered: boolean;
  conflict: boolean;
  inFlight: Promise<void> | null;
}

const githubRepositoryWrites = new Map<string, GithubRepositoryWriteState>();
const GITHUB_REPOSITORY_DRAFT_PREFIX = "sdc:github-repository-draft:";

function githubRepositoryKey(userId: string, pageId: string): string {
  if (!userId) throw new Error("Not authenticated");
  return `${userId}:${pageId}`;
}

/** Build the browser-storage key for one account-and-page protected draft. */
function githubRepositoryDraftKey(key: string): string {
  return `${GITHUB_REPOSITORY_DRAFT_PREFIX}${key}`;
}

/** Read a crash-safe protected-setting draft. Storage failures degrade to the
 * existing in-memory queue; blur/Publish can still persist it in this session. */
function loadGithubRepositoryDraft(key: string): GithubRepositoryDraft | null {
  try {
    const raw = globalThis.localStorage.getItem(githubRepositoryDraftKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GithubRepositoryDraft>;
    return parsed.version === 1
      && typeof parsed.desired === "string"
      && (typeof parsed.expectedPersisted === "string" || parsed.expectedPersisted === null)
      ? parsed as GithubRepositoryDraft
      : null;
  } catch {
    return null;
  }
}

/** Persist one crash-safe protected-setting draft when browser storage allows it. */
function saveGithubRepositoryDraft(key: string, draft: GithubRepositoryDraft): boolean {
  try {
    globalThis.localStorage.setItem(githubRepositoryDraftKey(key), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

/** Remove a protected-setting draft only after persistence or explicit revert. */
function clearGithubRepositoryDraft(key: string): void {
  try {
    globalThis.localStorage.removeItem(githubRepositoryDraftKey(key));
  } catch {
    // A stale equal-value draft is safe: a later flush will remove/rewrite it.
  }
}

/** Resolve the protected-setting queue for one authenticated user and page. */
function githubRepositoryState(userId: string, pageId: string): GithubRepositoryWriteState {
  const key = githubRepositoryKey(userId, pageId);
  let state = githubRepositoryWrites.get(key);
  if (!state) {
    const durableDraft = loadGithubRepositoryDraft(key);
    state = {
      desired: durableDraft?.desired ?? "",
      persisted: "",
      expectedPersisted: durableDraft?.expectedPersisted ?? null,
      initialized: false,
      dirty: durableDraft !== null,
      recovered: durableDraft !== null,
      conflict: false,
      inFlight: null,
    };
    githubRepositoryWrites.set(key, state);
  }
  return state;
}

/** Execute one authenticated admin-only protected-setting write. */
async function writePageGithubRepository(
  pageId: string,
  repoName: string,
  expectedRepoName: string,
  signal?: AbortSignal,
): Promise<void> {
  const query = getSupabaseClient().rpc("set_page_github_repo_name", {
    p_page_id: pageId,
    p_repo_name: repoName,
    p_expected_repo_name: expectedRepoName,
  });
  const { error } = await query.abortSignal(signal ?? AbortSignal.timeout(15_000));
  if (error) {
    if (error.code === "40001" || error.message.includes("changed by another administrator")) {
      throw new GithubRepositoryConflictError(
        "The repository changed in another session. Review this draft, then edit it again to overwrite or revert it.",
      );
    }
    throw new Error(error.message || "Couldn't save the repository setting.");
  }
}

/** Stage the protected setting synchronously and in browser storage so Publish
 * or a later page load can recover keystrokes captured before blur. */
export function stagePageGithubRepository(userId: string, pageId: string, repoName: string): boolean {
  const key = githubRepositoryKey(userId, pageId);
  const state = githubRepositoryState(userId, pageId);
  if (state.initialized && (state.recovered || state.conflict)) {
    // A deliberate edit after seeing a recovered/conflicting value is the
    // administrator's explicit choice to overwrite the currently loaded base.
    state.expectedPersisted = state.persisted;
    state.recovered = false;
    state.conflict = false;
  } else if (state.initialized && state.expectedPersisted === null) {
    state.expectedPersisted = state.persisted;
  }
  state.desired = repoName;
  state.dirty = !state.initialized || repoName !== state.persisted;
  if (state.dirty) {
    return saveGithubRepositoryDraft(key, {
      version: 1,
      desired: repoName,
      expectedPersisted: state.expectedPersisted,
    });
  }
  clearGithubRepositoryDraft(key);
  return true;
}

/** Drain every staged repository change through the authenticated admin RPC. */
export function flushPageGithubRepository(
  userId: string,
  pageId: string,
  signal?: AbortSignal,
): Promise<void> {
  const key = githubRepositoryKey(userId, pageId);
  const state = githubRepositoryState(userId, pageId);
  if (state.inFlight) return state.inFlight;
  if (state.initialized && !state.dirty) {
    clearGithubRepositoryDraft(key);
    return Promise.resolve();
  }

  const write = (async () => {
    if (!state.initialized) await readPageGithubRepository(pageId, state, key, signal);
    if (state.conflict || state.expectedPersisted === null) {
      throw new GithubRepositoryConflictError(
        "The repository changed in another session. Review this draft, then edit it again to overwrite or revert it.",
      );
    }
    while (state.dirty) {
      const next = state.desired;
      if (next !== state.persisted) {
        try {
          await writePageGithubRepository(pageId, next, state.expectedPersisted, signal);
        } catch (error) {
          if (error instanceof GithubRepositoryConflictError) state.conflict = true;
          throw error;
        }
        state.persisted = next;
        state.expectedPersisted = next;
      }
      if (state.desired === next) state.dirty = false;
      else {
        saveGithubRepositoryDraft(key, {
          version: 1,
          desired: state.desired,
          expectedPersisted: state.expectedPersisted,
        });
      }
    }
    clearGithubRepositoryDraft(key);
  })();
  state.inFlight = write.finally(() => {
    state.inFlight = null;
  });
  return state.inFlight;
}

/** Refresh the persisted protected value while preserving a newer dirty draft. */
async function readPageGithubRepository(
  pageId: string,
  state: GithubRepositoryWriteState,
  draftKey?: string,
  signal?: AbortSignal,
): Promise<string> {
  let query = getSupabaseClient()
    .from("pages_v2")
    .select("github_repo_name")
    .eq("id", pageId);
  query = query.abortSignal(signal ?? AbortSignal.timeout(15_000));
  const { data, error } = await query.single();
  if (error) throw new Error(error.message || "Couldn't load the repository setting.");
  const persisted = typeof data.github_repo_name === "string" ? data.github_repo_name : "";
  state.persisted = persisted;
  state.initialized = true;
  if (state.dirty && state.desired === persisted) {
    // The write may have committed before its response failed, or another
    // administrator may have independently selected the same value. Either way
    // there is no conflict and the recovered durable draft is now redundant.
    state.dirty = false;
    state.expectedPersisted = persisted;
    state.recovered = false;
    state.conflict = false;
    if (draftKey) clearGithubRepositoryDraft(draftKey);
  } else if (!state.dirty) {
    state.desired = persisted;
    state.expectedPersisted = persisted;
    state.recovered = false;
    state.conflict = false;
  } else if (state.expectedPersisted === null) {
    // A draft created before its first read in this module can safely adopt the
    // freshly loaded baseline. A draft recovered from a prior module lifetime
    // has no trustworthy baseline and must be explicitly reviewed instead.
    if (state.recovered) state.conflict = true;
    else state.expectedPersisted = persisted;
  } else {
    state.conflict = state.expectedPersisted !== persisted;
  }
  return persisted;
}

/** Persist the admin-only GitHub target with the caller's authenticated identity. */
export async function setPageGithubRepository(pageId: string, repoName: string): Promise<void> {
  const state: GithubRepositoryWriteState = {
    desired: repoName,
    persisted: "",
    expectedPersisted: null,
    initialized: false,
    dirty: true,
    recovered: false,
    conflict: false,
    inFlight: null,
  };
  await readPageGithubRepository(pageId, state);
  await writePageGithubRepository(pageId, repoName, state.persisted);
}

/** Load the protected GitHub target outside the collaboration Y.Doc. */
export async function getPageGithubRepository(
  userId: string,
  pageId: string,
  signal?: AbortSignal,
): Promise<string> {
  const key = githubRepositoryKey(userId, pageId);
  const state = githubRepositoryState(userId, pageId);
  await readPageGithubRepository(pageId, state, key, signal);
  return state.desired;
}

/** Re-read the server value after a failed blur, without erasing newer typing. */
export async function reloadPageGithubRepository(
  userId: string,
  pageId: string,
  _failedValue: string,
  signal?: AbortSignal,
): Promise<string> {
  const key = githubRepositoryKey(userId, pageId);
  const state = githubRepositoryState(userId, pageId);
  await readPageGithubRepository(pageId, state, key, signal);
  state.dirty = state.desired !== state.persisted;
  return state.desired;
}

/** Explicitly discard a protected-setting draft and return the current server value. */
export async function revertPageGithubRepository(
  userId: string,
  pageId: string,
  signal?: AbortSignal,
): Promise<string> {
  const key = githubRepositoryKey(userId, pageId);
  const state = githubRepositoryState(userId, pageId);
  state.dirty = false;
  state.recovered = false;
  state.conflict = false;
  clearGithubRepositoryDraft(key);
  const persisted = await readPageGithubRepository(pageId, state, key, signal);
  state.desired = persisted;
  state.expectedPersisted = persisted;
  return persisted;
}

/**
 * Persist the whole page through the versioned `save_full_page_v2` RPC and
 * return the new revision.
 *
 * Throws (never resolves a boolean) so the reason survives to the caller, which
 * surfaces `error.message` to the user — a swallowed failure left the editor
 * showing an "error" dot with no explanation (A-27). A degraded/quarantined load
 * is NON-blocking (D4): saving and publishing are allowed. Still refuses when
 * there is no baseline revision, or when the serializer lost every section (A-21).
 *
 * The serialization + guards (enum-safety hold-out, quarantine hold-out, deletion
 * diff) are single-sourced in `@shared/save-full-page-payload` so the server collab
 * projection (C4) produces the byte-identical payload — they can never fork. The
 * client's own (mockable) `appPageToDbWrites` is injected as the serializer so this
 * stays byte-identical and its tests keep exercising the same code.
 */
export async function savePage(page: Page, baseline: Page = page): Promise<number> {
  if (baseline.version === undefined) throw new Error("Reload required: download your draft and reload before saving.");
  // The DB trigger `validate_page_navigation` rejects the whole save for one bad
  // page URL with no indication which; fail first with a message naming the page.
  const routeProblems = validatePageRoutes(page.sections ?? []);
  if (routeProblems[0]) throw new Error(`Can't save: ${routeProblems[0].message}. Fix it in the Pages tab.`);
  const supabase = getSupabaseClient();

  const payload = buildSaveFullPagePayload(
    page as unknown as Record<string, unknown>,
    baseline as unknown as Record<string, unknown>,
    (p) => appPageToDbWrites(p as unknown as Page),
  );

  // Enum-safety hold-out is logged here (the shared builder is pure): each held-out
  // section keeps its untouched server row (tombstone-only RPC) rather than 22P02-ing
  // the whole save.
  for (const s of payload.enumHeldOutSections) {
    logger.warn("Holding a non-enum section out of the save payload", {
      pageId: page.id, sectionId: s.id, type: s.type, layout: s.layout, bg_type: s.bg_type,
    });
  }

  // The save deletes every baseline section that is absent from `sections`. If the
  // in-memory page still has real (non-quarantined) sections but serialization
  // produced none, something upstream lost them — refuse rather than persist the
  // deletion (A-21). Quarantined blobs are intentionally excluded from serialization,
  // so they don't count toward the live total here.
  if (payload.liveSectionCount > 0 && payload.serializedSectionCount === 0) {
    logger.error("Refusing to save an empty sections payload", { pageId: page.id, liveSectionCount: payload.liveSectionCount });
    throw new Error(
      `Refusing to save: ${pluralize(payload.liveSectionCount, "section")} in the editor serialized to none, which would delete them.`,
    );
  }

  const { data, error } = await supabase.rpc("save_full_page_v2", {
    p_page_id: page.id, p_page: payload.pagePayload, p_settings: payload.settings,
    p_sections: payload.sections, p_translations: payload.translations, p_expected_version: baseline.version,
    p_deletions: payload.deletions,
  }) as { data: unknown; error: { code?: string; message: string } | null };
  if (error) {
    if (error.code === "40001") throw new SaveConflictError("This page changed in another session. Download your draft and reload to continue.");
    if (error.code === "55000") {
      throw new Error("This page moved to the collaborative editor. Reload before making more changes.");
    }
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

/**
 * Clone a page into a new page owned by the calling admin via the admin-only
 * `clone_page` RPC (SECURITY DEFINER re-keys the whole document with elevated
 * privileges). Returns the new page's id. Throws a friendly Error if the RPC
 * rejects (e.g. caller is not an admin) so the caller can surface a toast.
 */
export async function clonePage(sourcePageId: string): Promise<string> {
  const supabase = getSupabaseClient();
  const response = await supabase.rpc("clone_page", {
    p_source_page_id: sourcePageId,
  });

  if (response.error) {
    logger.error("Failed to clone page", { sourcePageId, error: response.error.message });
    throw new Error("Couldn't clone the page. Please try again.");
  }

  return String(response.data);
}
