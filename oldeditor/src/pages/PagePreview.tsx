/**
 * @file PagePreview.tsx
 * @description Public page preview accessed via dynamic slug URL (/p/:slug)
 */

import { useParams } from "react-router-dom";
import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase/externalClient";
import { SDCLoader } from "@/components/ui/sdc-loader";
import NotFound from "./NotFound";
import { PublicLanding } from "@/components/public/landing";
import { generateSlug } from "@/lib/slugUtils";
import type { Page } from "@/types/page";

const PagePreview = () => {
  const { slug } = useParams<{ slug: string }>();
  const [page, setPage] = useState<Page | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    const fetchPage = async () => {
      if (!slug) {
        setNotFound(true);
        setIsLoading(false);
        return;
      }

      try {
        // Fetch all pages and match by generated slug from title
        const { data, error } = await supabase
          .from("pages")
          .select("*");

        if (error) {
          console.error("Error fetching pages:", error);
          setNotFound(true);
          setIsLoading(false);
          return;
        }

        // Find the page where the title generates a matching slug
        const matchedPage = data?.find((p) => generateSlug(p.title) === slug);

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
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <SDCLoader size="lg" showText />
      </div>
    );
  }

  if (notFound || !page) {
    return <NotFound />;
  }

  return <PublicLanding page={page} />;
};

export default PagePreview;
