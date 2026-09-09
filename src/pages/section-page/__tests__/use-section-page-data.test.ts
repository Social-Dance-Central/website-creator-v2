import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Page } from "@/types";
import { useSectionPageData } from "../use-section-page-data";

const { from, fetchPage } = vi.hoisted(() => ({ from: vi.fn(), fetchPage: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ getSupabaseClient: () => ({ from }) }));
vi.mock("@/lib/supabase/queries", () => ({ fetchPage }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
function query(result: Promise<unknown>) {
  return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(), single: vi.fn(() => result) };
}
const page: Page = { id: "page-a", owner_id: "owner", title: "Supplied page", sections: [] };

beforeEach(() => vi.resetAllMocks());
describe("hosted section page acquisition", () => {
  it("uses supplied preview data without database access", () => {
    const { result } = renderHook(() => useSectionPageData(page, "preview"));
    expect(result.current).toEqual({ page, loading: false, notFound: false });
    expect(from).not.toHaveBeenCalled();
  });

  it("ignores a stale slug result and keeps loading until the newest page arrives", async () => {
    const oldLookup = deferred<unknown>();
    const newPage = deferred<Page>();
    from.mockReturnValueOnce(query(oldLookup.promise))
      .mockReturnValueOnce(query(Promise.resolve({ data: { page_id: "new" }, error: null })));
    fetchPage.mockReturnValue(newPage.promise);
    const { result, rerender } = renderHook(({ slug }) => useSectionPageData(undefined, slug), {
      initialProps: { slug: "old" },
    });
    rerender({ slug: "new" });
    await waitFor(() => { expect(fetchPage).toHaveBeenCalledWith("new"); });
    await act(async () => { oldLookup.resolve({ data: { page_id: "old" }, error: null }); });
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(result.current.loading).toBe(true);
    await act(async () => { newPage.resolve(page); });
    expect(result.current).toEqual({ page, loading: false, notFound: false });
  });

  it("ignores an old page failure after a newer page succeeds", async () => {
    const oldPage = deferred<Page>();
    from.mockImplementation(() => query(Promise.resolve({ data: { page_id: "id" }, error: null })));
    fetchPage.mockReturnValueOnce(oldPage.promise).mockResolvedValueOnce(page);
    const { result, rerender } = renderHook(({ slug }) => useSectionPageData(undefined, slug), {
      initialProps: { slug: "old" },
    });
    await waitFor(() => { expect(fetchPage).toHaveBeenCalledTimes(1); });
    rerender({ slug: "new" });
    await waitFor(() => { expect(result.current.page).toBe(page); });
    await act(async () => { oldPage.reject(new Error("stale failure")); });
    expect(result.current).toEqual({ page, loading: false, notFound: false });
  });

  it("settles rejected lookups as unavailable and never follows an unmounted lookup", async () => {
    from.mockReturnValueOnce(query(Promise.reject(new Error("offline"))));
    const first = renderHook(() => useSectionPageData(undefined, "slug"));
    await waitFor(() => { expect(first.result.current.notFound).toBe(true); });
    expect(first.result.current.loading).toBe(false);
    first.unmount();

    const pending = deferred<unknown>();
    from.mockReturnValueOnce(query(pending.promise));
    const next = renderHook(() => useSectionPageData(undefined, "other"));
    next.unmount();
    await act(async () => { pending.resolve({ data: { page_id: "late" }, error: null }); });
    expect(fetchPage).not.toHaveBeenCalled();
  });
});
