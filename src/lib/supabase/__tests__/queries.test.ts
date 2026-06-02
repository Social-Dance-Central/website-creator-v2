import { describe, it, expect } from "vitest";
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
