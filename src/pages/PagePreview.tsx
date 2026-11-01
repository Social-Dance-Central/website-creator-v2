import { useParams } from "react-router";
import { useState, useEffect } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { fetchPage as fetchFullPage } from "@/lib/supabase/queries";
import { LoadingScreen } from "@/components/shared/LoadingScreen";
import NotFound from "./NotFound";
import { PublicLanding } from "@/components/public/PublicLanding";
import { normalizePageSlug } from "@/lib/slug";
import type { Page } from "@/types";

const PagePreview = () => {
  const { slug } = useParams<{ slug: string }>();
  const [page, setPage] = useState<Page | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseClient();
    const fetchPage = async () => {
      if (!slug) {
        setNotFound(true);
        setIsLoading(false);
        return;
      }

      try {
        const { data, error } = await supabase
          .from("pages_v2")
          .select("id, title");

        if (error) {
          setNotFound(true);
          setIsLoading(false);
          return;
        }

        const matched = (data as { id: string; title: string | null }[]).find(
          (p) => normalizePageSlug(p.title ?? "") === slug,
        );

        if (!matched) {
          setNotFound(true);
          setIsLoading(false);
          return;
        }

        // Hydrate via the get_full_page RPC + adapter so sections and their nav
        // fields are unpacked (a raw select returns no joined sections).
        const hydrated = await fetchFullPage(matched.id);
        if (hydrated) {
          setPage(hydrated);
        } else {
          setNotFound(true);
        }
      } catch {
        setNotFound(true);
      } finally {
        setIsLoading(false);
      }
    };

    void fetchPage();
  }, [slug]);

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (notFound || !page) {
    return <NotFound />;
  }

  return <PublicLanding page={page} />;
};

export default PagePreview;
