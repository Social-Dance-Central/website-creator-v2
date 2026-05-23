import { useParams } from "react-router";
import { useState, useEffect } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { LoadingScreen } from "@/components/shared/LoadingScreen";
import NotFound from "./NotFound";
import { PublicLanding } from "@/components/public/PublicLanding";
import { generateSlug } from "@/lib/slug";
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
          .select("*");

        if (error) {
          console.error("Error fetching pages:", error);
          setNotFound(true);
          setIsLoading(false);
          return;
        }

        const matchedPage = data?.find((p: Record<string, unknown>) => generateSlug(p.title as string) === slug);

        if (matchedPage) {
          setPage(matchedPage as unknown as Page);
        } else {
          setNotFound(true);
        }
      } catch (error) {
        console.error("Error:", error);
        setNotFound(true);
      } finally {
        setIsLoading(false);
      }
    };

    fetchPage();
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
