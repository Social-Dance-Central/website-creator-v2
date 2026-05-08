import { useEffect, useState } from "react";
import { SDCLoader } from "@/components/ui/sdc-loader";
import { supabase } from "@/lib/supabase/externalClient";
import type { BlogPost } from "@/types/blog";
import type { Page, Section } from "@/types/page";
import { useDocumentHead } from "@/hooks/public/useDocumentHead";
import { SDC_DEFAULTS, hslToCSS } from "@/lib/public/brandingDefaults";
import { NavigationHeader } from "@/components/public/NavigationHeader";
import { BlogIndexContent } from "@/components/public/blog/BlogIndexContent";

const Blog = () => {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [page, setPage] = useState<Page | null>(null);
  const [loading, setLoading] = useState(true);

  useDocumentHead({
    title: page ? `Blog - ${page.title}` : "Blog",
    description: page?.seo_description || "Read our latest blog posts",
    favicon: page?.favicon,
    themeColor: page?.color_background || hslToCSS(SDC_DEFAULTS.colors.background),
  });

  // Fetch page data first for styling
  useEffect(() => {
    const fetchPageForStyling = async () => {
      const { data: pageData } = await supabase
        .from("pages")
        .select("*")
        .limit(1)
        .maybeSingle();

      if (pageData) {
        setPage(pageData as unknown as Page);
      }
    };
    fetchPageForStyling();
  }, []);

  // Fetch posts after page is available
  useEffect(() => {
    const fetchPosts = async () => {
      if (!page) return;

      const { data: postsData } = await supabase
        .from("blog_posts")
        .select("*")
        .eq("page_id", page.id)
        .eq("published", true)
        .order("published_at", { ascending: false });

      setPosts(postsData || []);
      setLoading(false);
    };

    if (page) {
      fetchPosts();
    } else {
      // If no page exists at all, stop loading
      const timer = setTimeout(() => setLoading(false), 1000);
      return () => clearTimeout(timer);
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

  // Use page colors or SDC_DEFAULTS
  const bgColor = page?.color_background || hslToCSS(SDC_DEFAULTS.colors.background);
  const textColor = page?.color_text || hslToCSS(SDC_DEFAULTS.colors.text);
  const primaryColor = page?.color_primary || hslToCSS(SDC_DEFAULTS.colors.primary);
  const cardBg = page?.color_card_background || hslToCSS(SDC_DEFAULTS.colors.cardBackground);
  const secondaryTextColor = page?.color_secondary_text || hslToCSS(SDC_DEFAULTS.colors.secondaryText);
  const buttonTextColor = page?.color_button_text || hslToCSS(SDC_DEFAULTS.colors.buttonText);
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

  return (
    <div className="min-h-screen" style={{ overflowX: 'clip', backgroundColor: bgColor, color: textColor } as React.CSSProperties}>
      <NavigationHeader
        logo={page?.logo || SDC_DEFAULTS.logo}
        logoAlt={page?.logo_alt}
        sections={(page?.sections || []) as Section[]}
        backgroundColor={bgColor}
        textColor={textColor}
        primaryColor={primaryColor}
      />

      <BlogIndexContent
        posts={posts}
        effectiveColors={effectiveColors}
        formatDate={formatDate}
      />
    </div>
  );
};

export default Blog;
