import { describe, it, expect, vi, beforeEach } from "vitest";
import { mapRowToPageSummary } from "../queries";

describe("mapRowToPageSummary", () => {
  const base = {
    id: "page-1",
    owner_id: "user-1",
    slug: "my-event",
    status: "published",
    updated_at: "2024-01-01T00:00:00Z",
    hero_content: { title: "My Event" },
  };

  const opts = { userId: "user-1", roleByPage: new Map<string, string>(), isAdmin: false };

  it("uses hero_content.title as the title", () => {
    const summary = mapRowToPageSummary(base, opts);
    expect(summary).toEqual({
      id: "page-1",
      title: "My Event",
      slug: "my-event",
      status: "published",
      updated_at: "2024-01-01T00:00:00Z",
      userRole: "owner",
    });
  });

  it("falls back to slug when hero_content has no title", () => {
    const summary = mapRowToPageSummary({ ...base, hero_content: {} }, opts);
    expect(summary.title).toBe("my-event");
  });

  it("falls back to slug when hero_content is null", () => {
    const summary = mapRowToPageSummary({ ...base, hero_content: null }, opts);
    expect(summary.title).toBe("my-event");
  });

  it("falls back to slug when title is not a string", () => {
    const summary = mapRowToPageSummary({ ...base, hero_content: { title: 123 } }, opts);
    expect(summary.title).toBe("my-event");
  });

  it("falls back to 'Untitled' when both title and slug are missing", () => {
    const summary = mapRowToPageSummary({ ...base, slug: null, hero_content: {} }, opts);
    expect(summary.title).toBe("Untitled");
  });

  it("defaults status to 'draft' when null", () => {
    const summary = mapRowToPageSummary({ ...base, status: null }, opts);
    expect(summary.status).toBe("draft");
  });

  describe("userRole", () => {
    it("is 'owner' when the row is owned by the user", () => {
      const summary = mapRowToPageSummary(base, opts);
      expect(summary.userRole).toBe("owner");
    });

    it("uses the collaborator role for non-owned pages", () => {
      const summary = mapRowToPageSummary(
        { ...base, owner_id: "someone-else" },
        { ...opts, roleByPage: new Map([["page-1", "editor"]]) },
      );
      expect(summary.userRole).toBe("editor");
    });

    it("falls back to 'admin' for non-owned pages when the user is a global admin", () => {
      const summary = mapRowToPageSummary(
        { ...base, owner_id: "someone-else" },
        { ...opts, isAdmin: true },
      );
      expect(summary.userRole).toBe("admin");
    });

    it("falls back to 'viewer' otherwise", () => {
      const summary = mapRowToPageSummary({ ...base, owner_id: "someone-else" }, opts);
      expect(summary.userRole).toBe("viewer");
    });
  });
});

// ---------------------------------------------------------------------------
// Async query functions — mock the supabase client exactly like collaborators.test.ts
// ---------------------------------------------------------------------------

// Chainable stubs — built bottom-up so each method returns the next in the chain.
const maybeSingle = vi.fn();
const eqRole = vi.fn(() => ({ maybeSingle }));
const eqUserId = vi.fn(() => ({ eq: eqRole }));
const notAccepted = vi.fn();
const eqCollabUserId = vi.fn(() => ({ not: notAccepted }));
const selectCollab = vi.fn(() => ({ eq: eqCollabUserId }));
const orderPages = vi.fn();
const selectPages = vi.fn(() => ({ order: orderPages }));
const upsert = vi.fn();
const eqBlogDelete = vi.fn();
const deleteBlog = vi.fn(() => ({ eq: eqBlogDelete }));
const orderBlog = vi.fn();
const eqBlogPageId = vi.fn(() => ({ order: orderBlog }));
const selectBlog = vi.fn(() => ({ eq: eqBlogPageId }));
const single = vi.fn();
const selectInserted = vi.fn(() => ({ single }));
const insert = vi.fn(() => ({ select: selectInserted }));
const insertSettings = vi.fn();

const from = vi.fn((table: string) => {
  if (table === "pages_v2") return { select: selectPages, insert };
  if (table === "page_collaborators") return { select: selectCollab };
  if (table === "blog_posts") return { select: selectBlog, upsert, delete: deleteBlog };
  if (table === "page_settings") return { insert: insertSettings };
  if (table === "user_roles") return { select: vi.fn(() => ({ eq: eqUserId })) };
  return {};
});

const rpc = vi.fn();
const getUser = vi.fn();
const getSession = vi.fn();

vi.mock("../client", () => ({
  getSupabaseClient: () => ({
    from,
    rpc,
    auth: { getUser, getSession },
  }),
}));

// `import type` is erased, so the hoisted vi.mock factory below can reference it.
import type * as AdaptersModule from "../adapters";

// Real adapters, but spy-able: the A-21 save floor guards against a serializer
// that loses sections, which can only be provoked by controlling its output.
vi.mock("../adapters", async (importOriginal) => {
  const actual = await importOriginal<typeof AdaptersModule>();
  return { ...actual, appPageToDbWrites: vi.fn(actual.appPageToDbWrites) };
});

import { appPageToDbWrites } from "../adapters";
import {
  listMyPages,
  createPage,
  fetchPage,
  savePage,
  fetchBlogPosts,
  saveBlogPost,
  deleteBlogPost,
  checkIsAdmin,
  getPageOwnerEmail,
  transferPageOwnership,
} from "../queries";

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// listMyPages
// ---------------------------------------------------------------------------

describe("listMyPages", () => {
  it("returns mapped page summaries with owner role when user owns the page", async () => {
    orderPages.mockResolvedValueOnce({
      data: [
        {
          id: "p1",
          owner_id: "u1",
          slug: "my-slug",
          status: "published",
          updated_at: "2024-01-01T00:00:00Z",
          hero_content: { title: "My Page" },
        },
      ],
      error: null,
    });
    getUser.mockResolvedValueOnce({ data: { user: { id: "u1" } } });
    notAccepted.mockResolvedValueOnce({ data: [], error: null });

    const pages = await listMyPages(false);

    expect(from).toHaveBeenCalledWith("pages_v2");
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({ id: "p1", title: "My Page", slug: "my-slug", userRole: "owner" });
  });

  it("rejects when the pages query errors", async () => {
    orderPages.mockResolvedValueOnce({ data: null, error: { message: "access denied" } });

    await expect(listMyPages()).rejects.toThrow("Could not load pages");
  });

  it("assigns collaborator role from page_collaborators when user is not the owner", async () => {
    orderPages.mockResolvedValueOnce({
      data: [
        {
          id: "p2",
          owner_id: "other-user",
          slug: "their-page",
          status: "draft",
          updated_at: "2024-01-02T00:00:00Z",
          hero_content: { title: "Their Page" },
        },
      ],
      error: null,
    });
    getUser.mockResolvedValueOnce({ data: { user: { id: "u1" } } });
    notAccepted.mockResolvedValueOnce({
      data: [{ page_id: "p2", role: "editor" }],
      error: null,
    });

    const pages = await listMyPages(false);

    expect(pages[0]?.userRole).toBe("editor");
  });

  it("assigns admin role when isAdmin=true and user does not own the page", async () => {
    orderPages.mockResolvedValueOnce({
      data: [
        {
          id: "p3",
          owner_id: "other",
          slug: "admin-page",
          status: "published",
          updated_at: "2024-01-03T00:00:00Z",
          hero_content: null,
        },
      ],
      error: null,
    });
    getUser.mockResolvedValueOnce({ data: { user: { id: "u1" } } });
    notAccepted.mockResolvedValueOnce({ data: [], error: null });

    const pages = await listMyPages(true);

    expect(pages[0]?.userRole).toBe("admin");
  });

  it("silently ignores collaborator role fetch errors and falls back to viewer", async () => {
    orderPages.mockResolvedValueOnce({
      data: [
        {
          id: "p4",
          owner_id: "other",
          slug: "some-page",
          status: "published",
          updated_at: "2024-01-04T00:00:00Z",
          hero_content: { title: "Some Page" },
        },
      ],
      error: null,
    });
    getUser.mockResolvedValueOnce({ data: { user: { id: "u1" } } });
    notAccepted.mockResolvedValueOnce({ data: null, error: { message: "rls blocked" } });

    const pages = await listMyPages(false);

    expect(pages[0]?.userRole).toBe("viewer");
  });

  it("skips collaborator lookup when getUser returns no user", async () => {
    orderPages.mockResolvedValueOnce({
      data: [
        {
          id: "p5",
          owner_id: "other",
          slug: "anon-page",
          status: "published",
          updated_at: "2024-01-05T00:00:00Z",
          hero_content: null,
        },
      ],
      error: null,
    });
    getUser.mockResolvedValueOnce({ data: { user: null } });

    const pages = await listMyPages(false);

    // No collaborator fetch should happen (notAccepted never called)
    expect(notAccepted).not.toHaveBeenCalled();
    expect(pages[0]?.userRole).toBe("viewer");
  });
});

// ---------------------------------------------------------------------------
// createPage
// ---------------------------------------------------------------------------

describe("createPage", () => {
  it("inserts a pages_v2 row and a page_settings row and returns the new page id", async () => {
    getUser.mockResolvedValueOnce({ data: { user: { id: "u1" } } });
    single.mockResolvedValueOnce({ data: { id: "new-page-id" }, error: null });
    insertSettings.mockResolvedValueOnce({ error: null });

    const id = await createPage({ title: "My Event", slug: "my-event" });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        owner_id: "u1",
        slug: "my-event",
        status: "draft",
      }),
    );
    expect(id).toBe("new-page-id");
  });

  it("throws when the user is not authenticated", async () => {
    getUser.mockResolvedValueOnce({ data: { user: null } });

    await expect(createPage()).rejects.toThrow("Not authenticated");
  });

  it("throws with the database error message when insert fails", async () => {
    getUser.mockResolvedValueOnce({ data: { user: { id: "u1" } } });
    single.mockResolvedValueOnce({ data: null, error: { message: "unique violation", code: "23505", details: null, hint: null } });

    await expect(createPage({ slug: "dup-slug" })).rejects.toThrow("unique violation");
  });

  it("still returns the id when page_settings insert fails", async () => {
    getUser.mockResolvedValueOnce({ data: { user: { id: "u1" } } });
    single.mockResolvedValueOnce({ data: { id: "new-page-2" }, error: null });
    insertSettings.mockResolvedValueOnce({ error: { message: "settings error" } });

    const id = await createPage({ title: "Page 2" });

    // Settings error is logged but not thrown — id still returned
    expect(id).toBe("new-page-2");
  });

  it("generates a random slug when none is provided", async () => {
    getUser.mockResolvedValueOnce({ data: { user: { id: "u1" } } });
    single.mockResolvedValueOnce({ data: { id: "rand-id" }, error: null });
    insertSettings.mockResolvedValueOnce({ error: null });

    await createPage();

    const callArg = ((insert as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as { slug: string };
    expect(callArg.slug).toMatch(/^page-[0-9a-f]{8}$/);
  });
});

// ---------------------------------------------------------------------------
// fetchPage
// ---------------------------------------------------------------------------

describe("fetchPage", () => {
  it("returns null when the RPC errors", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "not found" } });

    const page = await fetchPage("p1");

    expect(rpc).toHaveBeenCalledWith("get_full_page", { p_page_id: "p1" });
    expect(page).toBeNull();
  });

  it("returns null when the RPC returns null data", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });

    const page = await fetchPage("p1");

    expect(page).toBeNull();
  });

  it("returns a validated Page when the RPC returns well-formed data", async () => {
    const rpcData = {
      page: {
        id: "p1",
        owner_id: "u1",
        slug: "my-event",
        status: "published",
        hero_layout: "centered",
        hero_content: { title: "My Event", tagline: "" },
        social_links: [],
        nav_mode: null,
        nav_links: [],
        default_locale: "en",
        github_repo_name: null,
        custom_css: null,
        custom_head_html: null,
      },
      settings: {
        meta_title: null,
        meta_description: null,
        og_image_url: null,
        favicon_url: null,
        settings: {},
      },
      sections: [],
      translations: [],
      blog_posts: [],
    };
    rpc.mockResolvedValueOnce({ data: rpcData, error: null });

    const page = await fetchPage("p1");

    expect(page).not.toBeNull();
    expect(page?.id).toBe("p1");
    expect(page?.slug).toBe("my-event");
  });

  // Build a well-formed RPC page carrying the given section rows, so the tests
  // below can exercise validation recovery for a single bad section.
  function rpcPageWithSections(sections: Array<Record<string, unknown>>) {
    return {
      page: {
        id: "p1",
        owner_id: "u1",
        slug: "my-event",
        status: "published",
        hero_layout: "centered",
        hero_content: { title: "My Event" },
        social_links: [],
        nav_mode: null,
        nav_links: [],
        default_locale: "en",
        github_repo_name: null,
        custom_css: null,
        custom_head_html: null,
      },
      settings: { meta_title: null, meta_description: null, og_image_url: null, favicon_url: null, settings: {} },
      sections: sections.map((content, i) => ({
        section: {
          id: `sec-${String(i)}`,
          page_id: "p1",
          type: content.type,
          layout: "card",
          sort_order: i,
          visible: true,
          label: (content.label as string) ?? "Section",
          description: null,
          bg_type: "default",
          bg_value: null,
          content: content.content,
          design: {},
          created_at: "2024-01-01T00:00:00Z",
          updated_at: "2024-01-01T00:00:00Z",
        },
        translations: [],
      })),
      translations: [],
      blog_posts: [],
    };
  }

  it("normalizes an out-of-range pricingColumns instead of nulling the page", async () => {
    // Regression: a bulk-built page with pricingColumns=1 used to fail strict
    // validation and return null ("Failed to load page data").
    rpc.mockResolvedValueOnce({
      data: rpcPageWithSections([
        {
          type: "pricing",
          content: { tiers: [{ name: "Basic", price: 10, features: ["a"] }], pricingColumns: 1 },
        },
      ]),
      error: null,
    });

    const page = await fetchPage("p1");

    expect(page).not.toBeNull();
    expect(page?.sections).toHaveLength(1);
    // .catch(3) normalizes the runtime-harmless legacy value to the renderer default.
    const content = (page?.sections?.[0] as { content: { pricingColumns?: number } }).content;
    expect(content.pricingColumns).toBe(3);
  });

  it("loads the page with a degraded section when one section's content is invalid", async () => {
    // A highlights item with a non-string `text` fails the strict content schema
    // but survives as an unknown section — the lenient recovery must keep the
    // whole page loadable instead of re-nulling it.
    rpc.mockResolvedValueOnce({
      data: rpcPageWithSections([
        { type: "about", content: { text: "Fine section" } },
        {
          type: "highlights",
          content: { highlights: [{ text: 123 }], highlightsDisplayMode: "grid" },
        },
      ]),
      error: null,
    });

    const page = await fetchPage("p1");

    expect(page).not.toBeNull();
    expect(page?.sections).toHaveLength(2);
    // The degraded section is carried through (content preserved, not dropped).
    const degraded = page?.sections?.[1] as { type: string; content: { highlights: unknown[] } };
    expect(degraded.type).toBe("highlights");
    expect(degraded.content.highlights).toEqual([{ text: 123 }]);
  });

  it("flags a load whose sections were dropped, so a save cannot silently delete them", async () => {
    // A section whose `content` is not an object survives neither the strict nor
    // the lenient schema, so it is dropped from the loaded page — and a save
    // would then delete it server-side. The page must come back carrying the
    // loadWarning that raises the recovery banner and makes savePage refuse.
    rpc.mockResolvedValueOnce({
      data: rpcPageWithSections([
        { type: "about", content: { text: "Fine section" } },
        { type: "about", content: "not-an-object" },
      ]),
      error: null,
    });

    const page = await fetchPage("p1");

    expect(page?.sections).toHaveLength(1);
    expect(page?.loadWarning).toEqual(expect.any(String));
    await expect(savePage(page as NonNullable<typeof page>)).rejects.toThrow(
      page?.loadWarning,
    );
  });
});

// ---------------------------------------------------------------------------
// savePage
// ---------------------------------------------------------------------------

describe("savePage", () => {
  const minimalPage = {
    version: 0,
    id: "p1",
    owner_id: "u1",
    slug: "my-slug",
    status: "published",
    hero_layout: "centered" as const,
    sections: [],
    social_links: [],
    default_language: "en",
  };

  it("calls versioned save RPC and returns the new revision", async () => {
    rpc.mockResolvedValueOnce({ data: 1, error: null });

    const ok = await savePage(minimalPage as Parameters<typeof savePage>[0]);

    expect(rpc).toHaveBeenCalledWith(
      "save_full_page_v2",
      expect.objectContaining({ p_page_id: "p1" }),
    );
    expect(ok).toBe(1);
  });

  it("throws when the RPC errors", async () => {
    rpc.mockResolvedValueOnce({ error: { message: "save failed" } });

    await expect(savePage(minimalPage as Parameters<typeof savePage>[0])).rejects.toThrow("save failed");
  });

  // A-21: the save deletes every baseline section absent from p_sections, so an
  // empty p_sections wipes the page. Never send one while the in-memory page
  // still has sections.
  it("refuses to save when the page has sections but they serialize to none", async () => {
    const page = {
      ...minimalPage,
      sections: [{ id: "s1", type: "text", label: "One", show: true, sort_order: 0, content: {} }],
    } as unknown as Parameters<typeof savePage>[0];
    const writes = appPageToDbWrites(page);
    vi.mocked(appPageToDbWrites).mockReturnValueOnce({ ...writes, sections: [] });

    await expect(savePage(page)).rejects.toThrow(/Refusing to save/);
    expect(rpc).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// fetchBlogPosts
// ---------------------------------------------------------------------------

const validPost = {
  id: "bp1",
  page_id: "p1",
  slug: "post-1",
  title: "Hello World",
  content: "<p>Hi</p>",
  featured_image: null,
  excerpt: "Hi",
  author: "Alice",
  tags: [],
  published: true,
  published_at: null,
  created_at: "2024-01-01T00:00:00Z",
  updated_at: "2024-01-01T00:00:00Z",
};

describe("fetchBlogPosts", () => {
  it("returns parsed BlogPost objects for valid rows", async () => {
    orderBlog.mockResolvedValueOnce({ data: [validPost], error: null });

    const posts = await fetchBlogPosts("p1");

    expect(from).toHaveBeenCalledWith("blog_posts");
    expect(eqBlogPageId).toHaveBeenCalledWith("page_id", "p1");
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ id: "bp1", title: "Hello World" });
  });

  it("rejects when the query errors", async () => {
    orderBlog.mockResolvedValueOnce({ data: null, error: { message: "rls denied" } });

    await expect(fetchBlogPosts("p1")).rejects.toThrow("Could not load blog posts");
  });

  it("rejects incomplete blog data instead of silently dropping posts", async () => {
    const badRow = { ...validPost, id: 999 }; // id must be string
    orderBlog.mockResolvedValueOnce({ data: [badRow, validPost], error: null });

    await expect(fetchBlogPosts("p1")).rejects.toThrow("Some blog posts could not be loaded safely");
  });
});

// ---------------------------------------------------------------------------
// saveBlogPost
// ---------------------------------------------------------------------------

describe("saveBlogPost", () => {
  it("calls upsert with onConflict id and returns true on success", async () => {
    upsert.mockResolvedValueOnce({ error: null });

    const ok = await saveBlogPost(validPost);

    // #356 hardened saveBlogPost to upsert on the primary key `id` (not the
    // natural key page_id,slug) so renaming a post's slug still updates in place.
    expect(upsert).toHaveBeenCalledWith(validPost, { onConflict: "id" });
    expect(ok).toBe(true);
  });

  it("returns false when upsert errors", async () => {
    upsert.mockResolvedValueOnce({ error: { message: "conflict" } });

    const ok = await saveBlogPost(validPost);

    expect(ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// deleteBlogPost
// ---------------------------------------------------------------------------

describe("deleteBlogPost", () => {
  it("calls delete with the post id and returns true on success", async () => {
    eqBlogDelete.mockResolvedValueOnce({ error: null });

    const ok = await deleteBlogPost("bp1");

    expect(deleteBlog).toHaveBeenCalled();
    expect(eqBlogDelete).toHaveBeenCalledWith("id", "bp1");
    expect(ok).toBe(true);
  });

  it("returns false when delete errors", async () => {
    eqBlogDelete.mockResolvedValueOnce({ error: { message: "denied" } });

    const ok = await deleteBlogPost("bp1");

    expect(ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// checkIsAdmin
// ---------------------------------------------------------------------------

describe("checkIsAdmin", () => {
  it("returns true when the user has an admin role row", async () => {
    // from("user_roles") -> select -> eq(user_id) -> eq(role) -> maybeSingle
    const localMaybeSingle = vi.fn().mockResolvedValueOnce({ data: { role: "admin" }, error: null });
    const localEqRole = vi.fn(() => ({ maybeSingle: localMaybeSingle }));
    const localEqUser = vi.fn(() => ({ eq: localEqRole }));
    const localSelect = vi.fn(() => ({ eq: localEqUser }));
    from.mockImplementationOnce(() => ({ select: localSelect }));

    const result = await checkIsAdmin("u1");

    expect(result).toBe(true);
  });

  it("returns false when no admin role row exists", async () => {
    const localMaybeSingle = vi.fn().mockResolvedValueOnce({ data: null, error: null });
    const localEqRole = vi.fn(() => ({ maybeSingle: localMaybeSingle }));
    const localEqUser = vi.fn(() => ({ eq: localEqRole }));
    const localSelect = vi.fn(() => ({ eq: localEqUser }));
    from.mockImplementationOnce(() => ({ select: localSelect }));

    const result = await checkIsAdmin("u1");

    expect(result).toBe(false);
  });

  it("returns false when the query errors", async () => {
    const localMaybeSingle = vi.fn().mockResolvedValueOnce({ data: null, error: { message: "denied" } });
    const localEqRole = vi.fn(() => ({ maybeSingle: localMaybeSingle }));
    const localEqUser = vi.fn(() => ({ eq: localEqRole }));
    const localSelect = vi.fn(() => ({ eq: localEqUser }));
    from.mockImplementationOnce(() => ({ select: localSelect }));

    const result = await checkIsAdmin("u1");

    expect(result).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// getPageOwnerEmail
// ---------------------------------------------------------------------------

describe("getPageOwnerEmail", () => {
  it("returns the owner email on success", async () => {
    rpc.mockResolvedValueOnce({ data: "owner@example.com", error: null });

    const email = await getPageOwnerEmail("p1");

    expect(rpc).toHaveBeenCalledWith("get_page_owner_email", { p_page_id: "p1" });
    expect(email).toBe("owner@example.com");
  });

  it("returns null when the RPC returns null data", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });

    const email = await getPageOwnerEmail("p1");

    expect(email).toBeNull();
  });

  it("returns null when the RPC errors", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "not admin" } });

    const email = await getPageOwnerEmail("p1");

    expect(email).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// transferPageOwnership
// ---------------------------------------------------------------------------

describe("transferPageOwnership", () => {
  it("calls the RPC with page id and email and returns the status object", async () => {
    rpc.mockResolvedValueOnce({
      data: { status: "ok", user_id: "u2", email: "new@example.com" },
      error: null,
    });

    const result = await transferPageOwnership("p1", "new@example.com");

    expect(rpc).toHaveBeenCalledWith("transfer_page_ownership", {
      p_page_id: "p1",
      p_email: "new@example.com",
    });
    expect(result).toEqual({ status: "ok", user_id: "u2", email: "new@example.com" });
  });

  it("throws a friendly Error when the RPC rejects", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "caller not admin" } });

    await expect(transferPageOwnership("p1", "x@y.com")).rejects.toThrow(
      /Couldn't transfer ownership/,
    );
  });
});

// ---------------------------------------------------------------------------
// savePage — page-route guard (same rules as the DB trigger, but names the page)
// ---------------------------------------------------------------------------

describe("savePage page-route guard", () => {
  const basePage = {
    version: 0,
    id: "p1",
    owner_id: "u1",
    slug: "my-slug",
    status: "published",
    hero_layout: "centered" as const,
    social_links: [],
    default_language: "en",
  };

  it("saves draft pages that have no URL yet (Bachata Sphere shape)", async () => {
    rpc.mockResolvedValueOnce({ data: 2, error: null });
    const page = {
      ...basePage,
      sections: [
        { id: "c", type: "countdown", label: "Countdown", show: true, sort_order: 0, content: {}, navigation_mode: "hidden", hidden_location: "page" },
        { id: "n", type: "metadata", label: "Contest", show: true, sort_order: 1, content: {}, navigation_mode: "hidden", hidden_location: "page", page_slug: "" },
      ],
    } as unknown as Parameters<typeof savePage>[0];

    await expect(savePage(page)).resolves.toBe(2);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("refuses an invalid URL before calling the RPC and names the page", async () => {
    const page = {
      ...basePage,
      sections: [
        { id: "n", type: "metadata", label: "Próximos eventos", show: true, sort_order: 0, content: {}, navigation_mode: "page", page_slug: "Próximos_Eventos" },
      ],
    } as unknown as Parameters<typeof savePage>[0];

    await expect(savePage(page)).rejects.toThrow(/Can't save: Page "Próximos eventos" has an invalid URL "\/Próximos_Eventos"/);
    expect(rpc).not.toHaveBeenCalled();
  });
});
