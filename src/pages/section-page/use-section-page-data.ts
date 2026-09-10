import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { fetchPage } from "@/lib/supabase/queries";
import type { Page } from "@/types";

/** Resolve a hosted sub-page through its section slug; supplied preview data skips IO. */
export function useSectionPageData(pageProp: Page | undefined, slug: string | undefined) {
  const [fetchedPage, setFetchedPage] = useState<Page | null>(null);
  const [loading, setLoading] = useState(!pageProp);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (pageProp) return;
    let cancelled = false;
    const isCancelled = () => cancelled;
    setLoading(true);
    setNotFound(false);
    setFetchedPage(null);

    const load = async () => {
      try {
        const result = await getSupabaseClient()
          .from("sections")
          .select("page_id")
          .eq("design->>page_slug", slug)
          .limit(1)
          .single();
        if (isCancelled()) return;
        const pageId = (result.data as { page_id?: string } | null)?.page_id;
        if (result.error || !pageId) {
          setNotFound(true);
          return;
        }
        const page = await fetchPage(pageId);
        if (isCancelled()) return;
        setFetchedPage(page);
        setNotFound(!page);
      } catch {
        if (!isCancelled()) setNotFound(true);
      } finally {
        if (!isCancelled()) setLoading(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [pageProp, slug]);

  return {
    page: pageProp ?? fetchedPage,
    loading: pageProp ? false : loading,
    notFound: pageProp ? false : notFound,
  };
}
