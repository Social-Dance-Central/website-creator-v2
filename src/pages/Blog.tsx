import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { LoadingScreen } from "@/components/shared/LoadingScreen";
import type { BlogPost, Page } from "@/types";
import { useDocumentHead } from "@/hooks/public/use-document-head";
import { SDC_DEFAULTS, hslToCSS } from "@/lib/public/branding-defaults";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { toCSS } from "@/lib/colors";
import { NavigationHeader } from "@/components/public/navigation/NavigationHeader";
import { BlogIndexContent } from "@/components/public/blog/BlogIndexContent";
import { CookieConsent } from "@/components/public/CookieConsent";
import { CookieBanner } from "@/components/public/CookieBanner";

const Blog = () => {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [page, setPage] = useState<Page | null>(null);
  const [loading, setLoading] = useState(true);

  useDocumentHead({
    title: page ? `Blog - ${page.title ?? ""}` : "Blog",
    description: page?.seo_description || "Read our latest blog posts",
    favicon: page?.favicon,
    themeColor: page?.color_background || hslToCSS(SDC_DEFAULTS.colors.background),
  });

  useEffect(() => {
    const supabase = getSupabaseClient();
    const fetchPageForStyling = async () => {
      const result = await supabase
        .from("pages_v2")
        .select("*")
        .limit(1)
        .maybeSingle();
      const pageData: Record<string,unknown> | null = result.data as Record<string,unknown> | null;

      if (pageData) {
        setPage(pageData as unknown as Page);
      }
    };
    void fetchPageForStyling();
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();
    const fetchPosts = async () => {
      if (!page) return;

      const { data: postsData } = await supabase
        .from("blog_posts")
        .select("*")
        .eq("page_id", page.id)
        .eq("published", true)
        .order("published_at", { ascending: false }) as { data: Record<string,unknown>[] | null };

      setPosts((postsData ?? []) as unknown as BlogPost[]);
      setLoading(false);
    };

    if (page) {
      void fetchPosts();
    } else {
      const timer = setTimeout(() => { setLoading(false); }, 1000);
      return () => { clearTimeout(timer); };
    }
  }, [page]);

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  };

  const bgColor = page?.color_background || hslToCSS(SDC_DEFAULTS.colors.background);
  const textColor = page?.color_text || hslToCSS(SDC_DEFAULTS.colors.text);
  const primaryColor = page?.color_primary || hslToCSS(SDC_DEFAULTS.colors.primary);
  const cardBg = page?.color_card || hslToCSS(SDC_DEFAULTS.colors.cardBackground);
  const secondaryTextColor = page?.color_text_secondary || hslToCSS(SDC_DEFAULTS.colors.secondaryText);
  const buttonTextColor = page?.color_primary || hslToCSS(SDC_DEFAULTS.colors.buttonText);
  const borderColor = page?.color_border || hslToCSS(SDC_DEFAULTS.colors.border);

  const effectiveColors = {
    background: bgColor,
    text: textColor,
    primary: primaryColor,
    cardBackground: cardBg,
    secondaryText: secondaryTextColor,
    buttonText: buttonTextColor,
    border: borderColor,
  };

  const colors = useEffectiveColors(page ?? {});

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ backgroundColor: bgColor }}
      >
        <LoadingScreen />
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ overflowX: 'clip', backgroundColor: bgColor, color: textColor } as React.CSSProperties}>
      <NavigationHeader
        logo={page?.logo || SDC_DEFAULTS.logo}
        logoAlt={page?.logo_alt}
        sections={page?.sections ?? []}
        backgroundColor={bgColor}
        textColor={textColor}
        primaryColor={primaryColor}
      />

      <BlogIndexContent
        posts={posts}
        effectiveColors={effectiveColors}
        formatDate={formatDate}
      />

      {page?.cookie_consent_enabled !== false && (
        <>
          <CookieConsent
            effectiveColorPrimary={toCSS(colors.primary)}
            effectiveColorFooterBg={toCSS(colors.footerBg)}
            effectiveColorBorder={toCSS(colors.border)}
            effectiveColorText={toCSS(colors.text)}
            effectiveColorSecondaryText={toCSS(colors.secondaryText)}
            effectiveColorButtonText={toCSS(colors.buttonText)}
            footerTextOverride={page?.color_footer_text}
          />
          <CookieBanner
            effectiveColorPrimary={toCSS(colors.primary)}
            effectiveColorFooterBg={toCSS(colors.footerBg)}
            effectiveColorBorder={toCSS(colors.border)}
            effectiveColorText={toCSS(colors.text)}
            effectiveColorSecondaryText={toCSS(colors.secondaryText)}
            effectiveColorButtonText={toCSS(colors.buttonText)}
            footerTextOverride={page?.color_footer_text}
            bannerText={page?.cookie_banner_text}
          />
        </>
      )}
    </div>
  );
};

export default Blog;
