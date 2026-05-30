import { describe, it, expect } from "vitest";
import { mapRowToPageSummary } from "../queries";

describe("mapRowToPageSummary", () => {
  const base = {
    id: "page-1",
    slug: "my-event",
    status: "published",
    updated_at: "2024-01-01T00:00:00Z",
    hero_content: { title: "My Event" },
  };

  it("uses hero_content.title as the title", () => {
    const summary = mapRowToPageSummary(base);
    expect(summary).toEqual({
      id: "page-1",
      title: "My Event",
      slug: "my-event",
      status: "published",
      updated_at: "2024-01-01T00:00:00Z",
    });
  });

  it("falls back to slug when hero_content has no title", () => {
    const summary = mapRowToPageSummary({ ...base, hero_content: {} });
    expect(summary.title).toBe("my-event");
  });

  it("falls back to slug when hero_content is null", () => {
    const summary = mapRowToPageSummary({ ...base, hero_content: null });
    expect(summary.title).toBe("my-event");
  });

  it("falls back to slug when title is not a string", () => {
    const summary = mapRowToPageSummary({ ...base, hero_content: { title: 123 } });
    expect(summary.title).toBe("my-event");
  });

  it("falls back to 'Untitled' when both title and slug are missing", () => {
    const summary = mapRowToPageSummary({ ...base, slug: null, hero_content: {} });
    expect(summary.title).toBe("Untitled");
  });

  it("defaults status to 'draft' when null", () => {
    const summary = mapRowToPageSummary({ ...base, status: null });
    expect(summary.status).toBe("draft");
  });
});
