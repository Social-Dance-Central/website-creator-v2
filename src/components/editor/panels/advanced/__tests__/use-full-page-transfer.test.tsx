/**
 * useFullPageTransfer: export of the LIVE store page, staged import (parse errors, file reset),
 * and the confirmed apply (page updates, warnings, blog-post persistence with partial failure).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ChangeEvent } from "react";
import { createEditorStore } from "@/store/editor-store";
import { exportFullPageToJson } from "@/lib/full-page-transfer";
import type { BlogPost, Page } from "@/types";

const { toast, saveBlogPost } = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
  saveBlogPost: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/supabase/queries", () => ({ saveBlogPost }));

import { useFullPageTransfer } from "../use-full-page-transfer";

const PAGE = {
  id: "page-1", owner_id: "o", slug: "fest", title: "Fest", tagline: "Dance",
  sections: [{ id: "a1", type: "about", label: "About", layout: "card", show: true, sort_order: 0, content: { text: "<p>hola</p>" } }],
} as unknown as Page;

const POST: BlogPost = {
  id: "old", page_id: "old-page", slug: "hello", title: "Hello", content: "<p>post</p>", featured_image: null,
  excerpt: "x", author: "me", tags: [], published: true, published_at: "2021-01-01T00:00:00Z",
  created_at: "2021-01-01T00:00:00Z", updated_at: "2021-01-01T00:00:00Z",
};

function setup(blogPosts: BlogPost[] = []) {
  const store = createEditorStore();
  store.getState().setPage(PAGE);
  store.getState().setBlogPosts(blogPosts);
  const updatePage = vi.fn();
  const hook = renderHook(() => useFullPageTransfer(PAGE, updatePage, store));
  return { store, updatePage, hook };
}

const fileEvent = (text: string | null, name = "page.json") =>
  ({ target: { files: text === null ? [] : [{ name, text: () => Promise.resolve(text) }] } }) as unknown as ChangeEvent<HTMLInputElement>;

beforeEach(() => {
  vi.clearAllMocks();
  saveBlogPost.mockResolvedValue(true);
});

describe("export", () => {
  it("downloads the live store page (newest edits included) under its slug", () => {
    const { store, hook } = setup([POST]);
    store.getState().updatePage({ title: "Edited title" });
    let blob: Blob | undefined;
    const revokeObjectURL = vi.fn();
    URL.createObjectURL = vi.fn((b: Blob) => { blob = b; return "blob:x"; });
    URL.revokeObjectURL = revokeObjectURL;
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    act(() => { hook.result.current.handleExportFullPage(); });
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:x");
    expect(blob?.type).toBe("application/json;charset=utf-8;");
    expect(blob?.size).toBeGreaterThan(50);
  });
});

describe("import staging", () => {
  it("stages a valid file without applying it", async () => {
    const { hook, updatePage } = setup();
    const json = exportFullPageToJson(PAGE, [POST]);
    act(() => { hook.result.current.handleImportFile(fileEvent(json, "backup.json")); });
    await waitFor(() => { expect(hook.result.current.pending).not.toBeNull(); });
    expect(hook.result.current.pending?.fileName).toBe("backup.json");
    expect(hook.result.current.pending?.result.sectionCount).toBe(1);
    expect(updatePage).not.toHaveBeenCalled();
  });

  it("ignores an empty selection", () => {
    const { hook } = setup();
    act(() => { hook.result.current.handleImportFile(fileEvent(null)); });
    expect(hook.result.current.pending).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("reports a file that cannot be parsed", async () => {
    const { hook } = setup();
    act(() => { hook.result.current.handleImportFile(fileEvent("{nope")); });
    await waitFor(() => { expect(toast.error).toHaveBeenCalled(); });
    expect(String(toast.error.mock.calls[0]?.[0])).toContain("Invalid JSON");
    expect(hook.result.current.pending).toBeNull();
  });

  it("reports a file whose text cannot be read, with a generic message for non-Errors", async () => {
    const { hook } = setup();
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- a non-Error rejection is the branch under test
    const text = () => Promise.reject("disk");
    const unreadable = { target: { files: [{ name: "x.json", text }] } } as unknown as ChangeEvent<HTMLInputElement>;
    act(() => { hook.result.current.handleImportFile(unreadable); });
    await waitFor(() => { expect(toast.error).toHaveBeenCalled(); });
    expect(String(toast.error.mock.calls[0]?.[0])).toContain("Unknown error");
  });

  it("lets the user discard a staged import", async () => {
    const { hook } = setup();
    act(() => { hook.result.current.handleImportFile(fileEvent(exportFullPageToJson(PAGE, []))); });
    await waitFor(() => { expect(hook.result.current.pending).not.toBeNull(); });
    act(() => { hook.result.current.setPending(null); });
    expect(hook.result.current.pending).toBeNull();
  });
});

describe("applyImport", () => {
  async function stage(json: string) {
    const ctx = setup();
    act(() => { ctx.hook.result.current.handleImportFile(fileEvent(json)); });
    await waitFor(() => { expect(ctx.hook.result.current.pending).not.toBeNull(); });
    return ctx;
  }

  it("does nothing when nothing is staged", () => {
    const { hook, updatePage } = setup();
    act(() => { hook.result.current.applyImport(); });
    expect(updatePage).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("applies the page updates and clears the staged import", async () => {
    const { hook, updatePage } = await stage(exportFullPageToJson(PAGE, []));
    act(() => { hook.result.current.applyImport(); });
    expect(updatePage).toHaveBeenCalledTimes(1);
    const updates = updatePage.mock.calls[0]?.[0] as Partial<Page>;
    expect(updates.title).toBe("Fest");
    expect(updates.sections).toHaveLength(1);
    expect(updates.sections?.[0]?.id).not.toBe("a1");
    expect(String(toast.success.mock.calls[0]?.[0])).toContain("1 section");
    expect(hook.result.current.pending).toBeNull();
    expect(saveBlogPost).not.toHaveBeenCalled();
  });

  it("warns about fields it had to skip", async () => {
    const wrapped = JSON.stringify({ page: { ...PAGE, tagline: 42 }, blogPosts: [] });
    const { hook } = await stage(wrapped);
    act(() => { hook.result.current.applyImport(); });
    expect(toast.warning).toHaveBeenCalledTimes(1);
    expect(String(toast.warning.mock.calls[0]?.[0])).toContain("tagline");
  });

  it("binds imported blog posts to this page, stores them and persists each", async () => {
    const { hook, store } = await stage(exportFullPageToJson(PAGE, [POST, { ...POST, slug: "second", id: "old2" }]));
    act(() => { hook.result.current.applyImport(); });
    await waitFor(() => { expect(toast.success).toHaveBeenCalledTimes(2); });
    expect(saveBlogPost).toHaveBeenCalledTimes(2);
    expect(store.getState().blogPosts.map((p) => p.page_id)).toEqual(["page-1", "page-1"]);
    expect(String(toast.success.mock.calls[1]?.[0])).toContain("2 blog posts");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("reports partial blog-post failure without claiming total success", async () => {
    saveBlogPost.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const { hook } = await stage(exportFullPageToJson(PAGE, [POST, { ...POST, slug: "second", id: "old2" }]));
    act(() => { hook.result.current.applyImport(); });
    await waitFor(() => { expect(toast.error).toHaveBeenCalled(); });
    expect(String(toast.success.mock.calls[1]?.[0])).toContain("1 blog post");
    expect(String(toast.error.mock.calls[0]?.[0])).toContain("1 blog post failed");
  });

  it("reports only a failure when every blog post fails, and a thrown save", async () => {
    saveBlogPost.mockResolvedValue(false);
    const first = await stage(exportFullPageToJson(PAGE, [POST]));
    act(() => { first.hook.result.current.applyImport(); });
    await waitFor(() => { expect(toast.error).toHaveBeenCalledTimes(1); });
    expect(toast.success).toHaveBeenCalledTimes(1); // only the page import itself

    toast.error.mockClear();
    saveBlogPost.mockRejectedValue(new Error("db down"));
    const second = await stage(exportFullPageToJson(PAGE, [POST]));
    act(() => { second.hook.result.current.applyImport(); });
    await waitFor(() => { expect(toast.error).toHaveBeenCalledWith("db down"); });
  });
});
