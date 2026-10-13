import { useEffect, useState } from "react";
import { fetchPage, fetchBlogPosts } from "@/lib/supabase/queries";
import { SectionPagePreview } from "@/components/public/SectionPagePreview";
import { BlogPostsProvider } from "@/components/public/blog/BlogPostsContext";
import { getSupabaseClient } from "@/lib/supabase/client";
import { LoadingScreen } from "@/components/shared/LoadingScreen";
import type { BlogPost, Page } from "@/types";
import { useDocumentHead } from "@/hooks/public/use-document-head";
import { SDC_DEFAULTS, hslToCSS } from "@/lib/public/branding-defaults";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { toCSS } from "@/lib/colors";
import { NavigationHeader } from "@/components/public/navigation/NavigationHeader";
import { buildNavbarProps } from "@/lib/public/navbar-config";
import { BlogIndexContent } from "@/components/public/blog/BlogIndexContent";
import { formatBlogDate, publishedBlogPostsNewestFirst } from "@/lib/public/blog-posts";
import { CookieConsent } from "@/components/public/CookieConsent";
import { CookieBanner } from "@/components/public/CookieBanner";

const Blog = () => {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [page, setPage] = useState<Page | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const landing = page?.sections?.find((section) => section.show && section.page_slug === "blog" &&
    (section.navigation_mode === "page" || (section.navigation_mode === "hidden" && section.hidden_location === "page")));

  useDocumentHead({
    enabled: !landing,
    title: page ? `Blog - ${page.title ?? ""}` : "Blog",
    description: page?.seo_description || "Read our latest blog posts",
    favicon: page?.favicon,
    themeColor: page?.color_background || hslToCSS(SDC_DEFAULTS.colors.background),
  });

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const result = await getSupabaseClient().from("pages_v2").select("id").limit(1).maybeSingle();
        if (result.error) throw result.error;
        const row = result.data as { id?: string } | null;
        if (!row?.id) return;
        const [loadedPage, loadedPosts] = await Promise.all([fetchPage(row.id), fetchBlogPosts(row.id)]);
        if (!cancelled) {
          setPage(loadedPage);
          setPosts(publishedBlogPostsNewestFirst(loadedPosts));
        }
      } catch {
        if (!cancelled) setError("Could not load the blog. Please refresh to try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, []);

  // Site language, UTC-pinned (prerender/hydration parity) — see blog-posts.ts.
  const formatDate = (dateString: string | null) => formatBlogDate(dateString, page?.default_language);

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

  if (error) return <p role="alert">{error}</p>;

  if (landing) {
    return <BlogPostsProvider value={posts}>
      <SectionPagePreview page={page} slug="blog" />
    </BlogPostsProvider>;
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
        {...buildNavbarProps(page)}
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
