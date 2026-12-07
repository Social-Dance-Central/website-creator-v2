import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router";
import { getSupabaseClient } from "@/lib/supabase/client";
import { LoadingScreen } from "@/components/shared/LoadingScreen";
import { Button } from "@/components/ui/button";
import type { BlogPost as BlogPostType, Page } from "@/types";
import { useDocumentHead } from "@/hooks/public/use-document-head";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { useStyleSettings } from "@/hooks/public/use-style-settings";
import { toCSS } from "@/lib/colors";
import { SDC_DEFAULTS, hslToCSS } from "@/lib/public/branding-defaults";
import { NavigationHeader } from "@/components/public/navigation/NavigationHeader";
import { buildNavbarProps } from "@/lib/public/navbar-config";
import { BottomCTA } from "@/components/public/BottomCTA";
import { FloatingCTA } from "@/components/public/FloatingCTA";
import { useCTAHandlers } from "@/hooks/public/use-cta-handlers";
import { resolveInheritedCta } from "@/lib/public/cta-link";
import { floatingCtaIcon } from "@/lib/public/cta-props";
import { BlogPostContent } from "@/components/public/blog/BlogPostContent";
import { CookieConsent } from "@/components/public/CookieConsent";
import { CookieBanner } from "@/components/public/CookieBanner";
import { normalizeButtonStyle } from "@/schemas/button";
import { formatBlogDate } from "@/lib/public/blog-posts";

interface BlogPostProps {
  page?: Page;
  blogSlug?: string;
  isPreview?: boolean;
  onPreviewNavigate?: (slug: string | null) => void;
}

const BlogPost = ({
  page: pageProp,
  blogSlug,
  isPreview = false,
  onPreviewNavigate,
}: BlogPostProps) => {
  const params = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const slug = blogSlug || params.slug;
  const [post, setPost] = useState<BlogPostType | null>(null);
  const [fetchedPage, setFetchedPage] = useState<Page | null>(null);
  const [loading, setLoading] = useState(true);

  const page = pageProp || fetchedPage;

  useDocumentHead({
    title: post?.seo_title || post?.title || "Blog Post",
    description: post?.seo_description || post?.excerpt || "",
    favicon: page?.favicon,
    ogImage: post?.featured_image || undefined,
    ogImageAlt: post?.featured_image_alt ?? undefined,
    twitterCardType: page?.twitter_card_type,
    themeColor: page?.color_background || hslToCSS(SDC_DEFAULTS.colors.background),
  });

  useEffect(() => {
    if (pageProp) return;
    const supabase = getSupabaseClient();

    const fetchPageForStyling = async () => {
      const { data: pageData } = await supabase
        .from("pages_v2")
        .select("*")
        .limit(1)
        .maybeSingle() as { data: Record<string,unknown> | null };

      if (pageData) {
        setFetchedPage(pageData as unknown as Page);
      }
    };
    void fetchPageForStyling();
  }, [pageProp]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    const fetchPost = async () => {
      let query = supabase
        .from("blog_posts")
        .select("*")
        .eq("slug", slug);

      if (!isPreview) {
        query = query.eq("published", true);
      }

      const { data: postData } = await query.maybeSingle() as { data: Record<string,unknown> | null };

      if (postData) {
        setPost(postData as unknown as BlogPostType);
      }
      setLoading(false);
    };

    if (slug) {
      void fetchPost();
    }
  }, [slug, isPreview]);

  // Site language, UTC-pinned (prerender/hydration parity) — see blog-posts.ts.
  // `page` is either the adapted Page (preview prop: default_language) or the raw
  // pages_v2 row fetched above (default_locale) — accept both.
  const siteLanguage = page?.default_language ?? (page as { default_locale?: string } | null)?.default_locale;
  const formatDate = (dateString: string | null) => formatBlogDate(dateString, siteLanguage);

  const bgColor = page?.color_background || hslToCSS(SDC_DEFAULTS.colors.background);
  const textColor = page?.color_text || hslToCSS(SDC_DEFAULTS.colors.text);
  const primaryColor = page?.color_primary || hslToCSS(SDC_DEFAULTS.colors.primary);
  const secondaryTextColor = page?.color_text_secondary || hslToCSS(SDC_DEFAULTS.colors.secondaryText);
  const buttonTextColor = page?.color_primary || hslToCSS(SDC_DEFAULTS.colors.buttonText);

  const effectiveColors = {
    background: bgColor,
    text: textColor,
    primary: primaryColor,
    secondaryText: secondaryTextColor,
  };

  const ctaColors = useEffectiveColors(page || {});
  const styleSettings = useStyleSettings(page || {});
  const { handleBottomCTA, handleFloatingCTA } = useCTAHandlers({
    page: page || ({} as Page),
    isPreview,
  });

  // Bottom / floating CTAs inherit the main CTA when their own target is blank.
  const bottomCta = resolveInheritedCta(
    page?.bottom_cta_type, page?.bottom_cta_target, page?.main_cta_type, page?.main_cta_target,
  );
  const floatingCta = resolveInheritedCta(
    page?.floating_cta_type, page?.floating_cta_target, page?.main_cta_type, page?.main_cta_target,
  );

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

  if (!post) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center gap-4"
        style={{ backgroundColor: bgColor, color: textColor }}
      >
        <h1 className="text-2xl font-bold">Post Not Found</h1>
        <p style={{ color: secondaryTextColor }}>
          This blog post doesn't exist or isn't published.
        </p>
        <Button
          style={{ backgroundColor: primaryColor, color: buttonTextColor }}
          onClick={() => { void navigate("/blog"); }}
        >
          Back to Blog
        </Button>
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
        {...buildNavbarProps(page)}
        isPreview={isPreview}
        onPreviewNavigate={onPreviewNavigate}
      />

      <BlogPostContent
        post={post}
        effectiveColors={effectiveColors}
        formatDate={formatDate}
        page={page ?? undefined}
      />

      {page != null && page.show_bottom_cta !== false && page.bottom_cta_all_pages && (page.bottom_cta_label ?? page.main_cta_label) && (
        <BottomCTA
          label={page.bottom_cta_label || page.main_cta_label || ""}
          ctaType={bottomCta.type}
          ctaTarget={bottomCta.target}
          sections={page.sections ?? []}
          onCTAClick={handleBottomCTA}
          primaryColor={toCSS(ctaColors.accent)}
          buttonTextColor={ctaColors.buttonText}
          animationType={styleSettings.ctaAnimationType}
          buttonStyle={normalizeButtonStyle(page.bottom_cta_style) ?? styleSettings.buttonStyle}
          gradientStart={toCSS(page.button_gradient_start ?? ctaColors.gradientStart)}
          gradientEnd={toCSS(page.button_gradient_end ?? ctaColors.gradientEnd)}
          gradientDirection={styleSettings.gradientDirection}
          heading={page.bottom_cta_heading || "Ready to Join?"}
          description={page.bottom_cta_description || "Don't miss out on this amazing experience. Secure your spot now!"}
          bgType={page.bottom_cta_bg_type || "default"}
          bgColor={page.bottom_cta_bg_color || "#1F2937"}
          bgGradientStart={page.bottom_cta_bg_gradient_start || "#3B82F6"}
          bgGradientEnd={page.bottom_cta_bg_gradient_end || "#8B5CF6"}
          bgImage={page.bottom_cta_bg_image}
          bgFocal={page.bottom_cta_bg_focal}
        />
      )}

      {page != null && page.show_floating_cta && page.floating_cta_all_pages && (page.floating_cta_label ?? page.main_cta_label) && (
        <FloatingCTA
          label={page.floating_cta_label || page.main_cta_label || ""}
          ctaType={floatingCta.type}
          ctaTarget={floatingCta.target}
          sections={page.sections ?? []}
          onCTAClick={handleFloatingCTA}
          primaryColor={toCSS(ctaColors.accent)}
          buttonTextColor={ctaColors.buttonText}
          animationType={styleSettings.ctaAnimationType}
          buttonStyle={normalizeButtonStyle(page.floating_cta_style) ?? styleSettings.buttonStyle}
          icon={floatingCtaIcon(page)}
          gradientStart={toCSS(page.button_gradient_start ?? ctaColors.gradientStart)}
          gradientEnd={toCSS(page.button_gradient_end ?? ctaColors.gradientEnd)}
          gradientDirection={styleSettings.gradientDirection}
        />
      )}

      {page?.cookie_consent_enabled !== false && (
        <>
          <CookieConsent
            effectiveColorPrimary={toCSS(ctaColors.primary)}
            effectiveColorFooterBg={toCSS(ctaColors.footerBg)}
            effectiveColorBorder={toCSS(ctaColors.border)}
            effectiveColorText={toCSS(ctaColors.text)}
            effectiveColorSecondaryText={toCSS(ctaColors.secondaryText)}
            effectiveColorButtonText={toCSS(ctaColors.buttonText)}
            footerTextOverride={page?.color_footer_text}
          />
          <CookieBanner
            effectiveColorPrimary={toCSS(ctaColors.primary)}
            effectiveColorFooterBg={toCSS(ctaColors.footerBg)}
            effectiveColorBorder={toCSS(ctaColors.border)}
            effectiveColorText={toCSS(ctaColors.text)}
            effectiveColorSecondaryText={toCSS(ctaColors.secondaryText)}
            effectiveColorButtonText={toCSS(ctaColors.buttonText)}
            footerTextOverride={page?.color_footer_text}
            bannerText={page?.cookie_banner_text}
          />
        </>
      )}
    </div>
  );
};

export default BlogPost;
