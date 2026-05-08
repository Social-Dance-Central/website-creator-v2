import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { SDCLoader } from "@/components/ui/sdc-loader";
import { supabase } from "@/lib/supabase/externalClient";
import { Button } from "@/components/ui/button";
import type { BlogPost as BlogPostType } from "@/types/blog";
import type { Page, Section } from "@/types/page";
import { useDocumentHead } from "@/hooks/public/useDocumentHead";
import { useEffectiveColors } from "@/hooks/public/useEffectiveColors";
import { useStyleSettings } from "@/hooks/public/useStyleSettings";
import { toCSS } from "@/lib/public/colorUtils";
import { SDC_DEFAULTS, hslToCSS } from "@/lib/public/brandingDefaults";
import { NavigationHeader } from "@/components/public/NavigationHeader";
import { BottomCTA } from "@/components/public/BottomCTA";
import { FloatingCTA } from "@/components/public/FloatingCTA";
import { useCTAHandlers } from "@/components/public/landing/useCTAHandlers";
import { BlogPostContent } from "@/components/public/blog/BlogPostContent";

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
    ogImageAlt: post?.featured_image_alt,
    twitterCardType: page?.twitter_card_type,
    themeColor: page?.color_background || hslToCSS(SDC_DEFAULTS.colors.background),
  });

  // Fetch page data for styling (skip if provided as prop)
  useEffect(() => {
    if (pageProp) return;

    const fetchPageForStyling = async () => {
      const { data: pageData } = await supabase
        .from("pages")
        .select("*")
        .limit(1)
        .maybeSingle();

      if (pageData) {
        setFetchedPage(pageData as unknown as Page);
      }
    };
    fetchPageForStyling();
  }, [pageProp]);

  // Fetch the post separately (skip published filter in preview mode)
  useEffect(() => {
    const fetchPost = async () => {
      let query = supabase
        .from("blog_posts")
        .select("*")
        .eq("slug", slug);

      if (!isPreview) {
        query = query.eq("published", true);
      }

      const { data: postData } = await query.maybeSingle();

      if (postData) {
        setPost(postData);
      }
      setLoading(false);
    };

    if (slug) {
      fetchPost();
    }
  }, [slug, isPreview]);

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  };

  // Use page colors or SDC_DEFAULTS
  const bgColor = page?.color_background || hslToCSS(SDC_DEFAULTS.colors.background);
  const textColor = page?.color_text || hslToCSS(SDC_DEFAULTS.colors.text);
  const primaryColor = page?.color_primary || hslToCSS(SDC_DEFAULTS.colors.primary);
  const secondaryTextColor = page?.color_secondary_text || hslToCSS(SDC_DEFAULTS.colors.secondaryText);
  const buttonTextColor = page?.color_button_text || hslToCSS(SDC_DEFAULTS.colors.buttonText);

  const effectiveColors = {
    background: bgColor,
    text: textColor,
    primary: primaryColor,
    secondaryText: secondaryTextColor,
  };

  // Hooks for CTA rendering - must be called unconditionally before any returns
  const ctaColors = useEffectiveColors(page || {});
  const styleSettings = useStyleSettings(page || {});
  const { handleBottomCTA, handleFloatingCTA } = useCTAHandlers({
    page: page || ({} as Page),
    isPreview,
  });

  if (loading) {
    return (
      <div 
        className="min-h-screen flex items-center justify-center"
        style={{ backgroundColor: bgColor }}
      >
        <SDCLoader size="lg" showText />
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
        <Link to="/blog">
          <Button style={{ backgroundColor: primaryColor, color: buttonTextColor }}>
            Back to Blog
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ overflowX: 'clip', backgroundColor: bgColor, color: textColor } as React.CSSProperties}>
      <NavigationHeader
        logo={page?.logo || SDC_DEFAULTS.logo}
        logoAlt={page?.logo_alt}
        sections={(page?.sections || []) as Section[]}
        backgroundColor={bgColor}
        textColor={textColor}
        primaryColor={primaryColor}
        isPreview={isPreview}
        onPreviewNavigate={onPreviewNavigate}
      />

      <BlogPostContent
        post={post}
        effectiveColors={effectiveColors}
        formatDate={formatDate}
      />

      {page?.show_bottom_cta !== false && page?.bottom_cta_all_pages && (page?.bottom_cta_label || page?.main_cta_label) && (
        <BottomCTA
          ctaLabel={page.bottom_cta_label || page.main_cta_label || ""}
          onCTAClick={handleBottomCTA}
          primaryColor={toCSS(ctaColors.accent)}
          buttonTextColor={ctaColors.buttonText}
          animationType={styleSettings.ctaAnimationType}
          buttonStyle={styleSettings.buttonStyle}
          gradientEnd={toCSS(ctaColors.gradientEnd)}
          heading={page.bottom_cta_heading || "Ready to Join?"}
          description={page.bottom_cta_description || "Don't miss out on this amazing experience. Secure your spot now!"}
          bgType={page.bottom_cta_bg_type || "default"}
          bgColor={page.bottom_cta_bg_color || "#1F2937"}
          bgGradientStart={page.bottom_cta_bg_gradient_start || "#3B82F6"}
          bgGradientEnd={page.bottom_cta_bg_gradient_end || "#8B5CF6"}
          bgImage={page.bottom_cta_bg_image}
        />
      )}

      {page?.show_floating_cta && page?.floating_cta_all_pages && (page?.floating_cta_label || page?.main_cta_label) && (
        <FloatingCTA
          ctaLabel={page.floating_cta_label || page.main_cta_label || ""}
          onCTAClick={handleFloatingCTA}
          primaryColor={toCSS(ctaColors.accent)}
          buttonTextColor={ctaColors.buttonText}
          animationType={styleSettings.ctaAnimationType}
          buttonStyle={styleSettings.buttonStyle}
          gradientEnd={toCSS(ctaColors.gradientEnd)}
        />
      )}
    </div>
  );
};

export default BlogPost;
