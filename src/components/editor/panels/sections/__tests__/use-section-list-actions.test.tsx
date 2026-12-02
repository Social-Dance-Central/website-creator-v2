/**
 * useSectionListActions: Add (honouring the previewed sub-page), Export (JSON download) and Import
 * (parse, de-dupe, cap, append) behind the Sections panel header. Runs against a real editor
 * store; only the toast sink, the download plumbing and the section cap are substituted.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ChangeEvent } from "react";
import { createEditorStore } from "@/store/editor-store";
import { useUIStore } from "@/store";
import { exportSectionsToJson, parseSectionsFromJson } from "@/lib/section-transfer";
import type { Page, Section } from "@/types";

const { toast } = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("sonner", () => ({ toast }));
// A tiny cap so the over-limit branch is reachable without building thousands of sections.
vi.mock("@/constants/limits", async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, MAX_SECTIONS: 3 };
});

import { useSectionListActions } from "../use-section-list-actions";

function newStore(sections: Section[] = []) {
  const store = createEditorStore();
  store.getState().setPage({ id: "page-1", owner_id: "o", title: "T", sections } as Page);
  return store;
}
const sectionsOf = (store: ReturnType<typeof createEditorStore>) => store.getState().page?.sections ?? [];

/** A change event whose single file yields `text` (jsdom's File.text is not guaranteed). */
function fileEvent(text: string | null): ChangeEvent<HTMLInputElement> {
  const files = text === null ? [] : [{ text: () => Promise.resolve(text) }];
  return { target: { files } } as unknown as ChangeEvent<HTMLInputElement>;
}

/** Schema-valid sections (a freshly added empty section would not survive the importer). */
function valid(...labels: string[]): Section[] {
  const raw = labels.map((label) => ({ id: label, show: true, type: "about", label, layout: "card", content: { text: `<p>${label}</p>` } }));
  return parseSectionsFromJson(JSON.stringify({ version: 1, sections: raw }));
}

beforeEach(() => {
  vi.clearAllMocks();
  useUIStore.getState().setPreviewSlug(null);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("handleAdd", () => {
  it("appends to the main page when no sub-page is previewed", () => {
    const store = newStore();
    const { result } = renderHook(() => useSectionListActions(store, "page-1"));
    act(() => { result.current.handleAdd("about"); });
    expect(sectionsOf(store)).toHaveLength(1);
    expect(sectionsOf(store)[0]?.type).toBe("about");
  });

  it("attaches the new section to the previewed sub-page's node", () => {
    const store = newStore([
      { id: "node-1", type: "metadata", label: "Events", show: true, sort_order: 0, layout: "card", content: {}, navigation_mode: "page", page_slug: "events" } as Section,
    ]);
    useUIStore.getState().setPreviewSlug("events");
    const { result } = renderHook(() => useSectionListActions(store, "page-1"));
    act(() => { result.current.handleAdd("about"); });
    const added = sectionsOf(store).find((s) => s.type === "about");
    expect(added).toMatchObject({ navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "node-1" });
  });

  it("falls back to a plain add when the previewed slug has no page node", () => {
    const store = newStore();
    useUIStore.getState().setPreviewSlug("ghost");
    const { result } = renderHook(() => useSectionListActions(store, "page-1"));
    act(() => { result.current.handleAdd("about"); });
    expect(sectionsOf(store)).toHaveLength(1);
  });
});

describe("handleExport", () => {
  it("downloads the sections as a named JSON blob and releases the object URL", () => {
    const store = newStore(valid("one", "two"));
    const createObjectURL = vi.fn(() => "blob:mock");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const { result } = renderHook(() => useSectionListActions(store, "page-1"));
    act(() => { result.current.handleExport(); });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
    expect(blob.type).toBe("application/json;charset=utf-8;");
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock");
  });
});

describe("handleImportFile", () => {
  it("does nothing when no file is chosen", () => {
    const store = newStore();
    const { result } = renderHook(() => useSectionListActions(store, "page-1"));
    act(() => { result.current.handleImportFile(fileEvent(null)); });
    expect(sectionsOf(store)).toHaveLength(0);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("appends imported sections with fresh ids after the existing ones", async () => {
    const store = newStore();
    const json = exportSectionsToJson(valid("one", "two"));
    const { result } = renderHook(() => useSectionListActions(store, "page-1"));
    act(() => { result.current.handleImportFile(fileEvent(json)); });
    await waitFor(() => { expect(toast.success).toHaveBeenCalled(); });
    expect(sectionsOf(store)).toHaveLength(2);
    expect(sectionsOf(store).map((s) => s.sort_order)).toEqual([0, 1]);
  });

  it("gives an imported quiz question its own backend id when the page already uses it", async () => {
    const poll = (label: string, question: string) =>
      ({ id: label, show: true, type: "poll", label, layout: "card", content: { poll_id: "mascot", question, options: [] } });
    const [existing] = parseSectionsFromJson(JSON.stringify([poll("Question 1", "Mascot?")]));
    const store = newStore([existing!]);
    // Same backend id, different content: not skipped by the de-dup, so it must not share the id.
    const json = JSON.stringify([poll("Question 2", "Favourite house?")]);
    const { result } = renderHook(() => useSectionListActions(store, "page-1"));
    act(() => { result.current.handleImportFile(fileEvent(json)); });
    await waitFor(() => { expect(toast.success).toHaveBeenCalled(); });
    const pollIds = sectionsOf(store).map((s) => (s.content as Record<string, unknown>).poll_id);
    expect(pollIds[0]).toBe("mascot");
    expect(pollIds[1]).toMatch(/^mascot-[a-z0-9]{6}$/);
  });

  it("skips content that already exists and reports the duplicates", async () => {
    const existing = valid("same");
    const store = newStore(existing);
    // One duplicate of what is on the page plus one genuinely new section.
    const json = exportSectionsToJson([...valid("same"), ...valid("brand new")]);
    const { result } = renderHook(() => useSectionListActions(store, "page-1"));
    act(() => { result.current.handleImportFile(fileEvent(json)); });
    await waitFor(() => { expect(toast.success).toHaveBeenCalled(); });
    expect(sectionsOf(store)).toHaveLength(2);
    expect(String((toast.success.mock.calls[0] as unknown[])[0])).toContain("skipped");
  });

  it("tells the user when every section already exists and leaves the page untouched", async () => {
    const existing = valid("same");
    const store = newStore(existing);
    const { result } = renderHook(() => useSectionListActions(store, "page-1"));
    act(() => { result.current.handleImportFile(fileEvent(exportSectionsToJson(existing))); });
    await waitFor(() => { expect(toast.info).toHaveBeenCalled(); });
    expect(String((toast.info.mock.calls[0] as unknown[])[0])).toContain("Nothing imported");
    expect(sectionsOf(store)).toHaveLength(1);
  });

  it("refuses an import that would exceed the section cap", async () => {
    const store = newStore(valid("one", "two"));
    const { result } = renderHook(() => useSectionListActions(store, "page-1"));
    act(() => { result.current.handleImportFile(fileEvent(exportSectionsToJson(valid("A", "B")))); });
    await waitFor(() => { expect(toast.error).toHaveBeenCalled(); });
    expect(String((toast.error.mock.calls[0] as unknown[])[0])).toContain("3-section limit");
    expect(sectionsOf(store)).toHaveLength(2);
  });

  it("reports a parse failure instead of throwing", async () => {
    const store = newStore();
    const { result } = renderHook(() => useSectionListActions(store, "page-1"));
    act(() => { result.current.handleImportFile(fileEvent("{not json")); });
    await waitFor(() => { expect(toast.error).toHaveBeenCalled(); });
    expect(String((toast.error.mock.calls[0] as unknown[])[0])).toContain("Invalid JSON");
    expect(sectionsOf(store)).toHaveLength(0);
  });
});
