import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/lib/supabase/externalClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import type { Section } from "@/types/page";
import type { BlogPost } from "@/types/blog";
import { BlogPostCard, BlogPostListCard, type EffectiveColors } from "@/components/public/blog/BlogPostCard";

interface BlogSectionProps {
  section: Section;
  pageId: string;
  effectiveColors?: EffectiveColors;
  isPreview?: boolean;
  onBlogNavigate?: (slug: string) => void;
}

export const BlogSection = ({ section, pageId, effectiveColors, isPreview = false, onBlogNavigate }: BlogSectionProps) => {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);

  const title = section.content?.title || "Latest Posts";
  const layout = section.content?.blogLayout || "grid";
  const postCount = section.content?.postCount || 6;
  const showViewAll = section.content?.showViewAll !== false;

  useEffect(() => {
    const fetchPosts = async () => {
      const { data } = await supabase
        .from("blog_posts")
        .select("*")
        .eq("page_id", pageId)
        .eq("published", true)
        .order("published_at", { ascending: false })
        .limit(postCount);

      setPosts(data || []);
      setLoading(false);
    };

    fetchPosts();
  }, [pageId, postCount, section]);

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <h2 className="text-2xl md:text-3xl font-bold" style={{ color: effectiveColors?.text }}>{title}</h2>
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="animate-pulse">
              <div className="aspect-video bg-muted" />
              <div className="p-4 space-y-2">
                <div className="h-4 bg-muted rounded w-3/4" />
                <div className="h-3 bg-muted rounded w-1/2" />
              </div>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (posts.length === 0) {
    return (
      <div className="text-center py-8">
        <h2 className="text-2xl md:text-3xl font-bold mb-4" style={{ color: effectiveColors?.text }}>{title}</h2>
        <p style={{ color: effectiveColors?.secondaryText }}>No posts published yet.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl md:text-3xl font-bold" style={{ color: effectiveColors?.text }}>{title}</h2>
        {showViewAll && !isPreview && (
          <Link to="/blog">
            <Button 
              variant="ghost" 
              className="group"
              style={{ color: effectiveColors?.primary }}
            >
              View All
              <ArrowRight className="ml-2 w-4 h-4 transition-transform group-hover:translate-x-1" />
            </Button>
          </Link>
        )}
      </div>

      {layout === "featured" && posts.length >= 3 ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <BlogPostCard
              post={posts[0]}
              effectiveColors={effectiveColors}
              featured
              isPreview={isPreview}
              formatDate={formatDate}
              onBlogNavigate={onBlogNavigate}
            />
          </div>
          <div className="space-y-6">
            {posts.slice(1, 3).map((post) => (
              <BlogPostCard
                key={post.id}
                post={post}
                effectiveColors={effectiveColors}
                isPreview={isPreview}
                formatDate={formatDate}
                onBlogNavigate={onBlogNavigate}
              />
            ))}
          </div>
        </div>
      ) : layout === "list" ? (
        <div className="space-y-4">
          {posts.map((post) => (
            <BlogPostListCard
              key={post.id}
              post={post}
              effectiveColors={effectiveColors}
              isPreview={isPreview}
              formatDate={formatDate}
              onBlogNavigate={onBlogNavigate}
            />
          ))}
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => (
            <BlogPostCard
              key={post.id}
              post={post}
              effectiveColors={effectiveColors}
              isPreview={isPreview}
              formatDate={formatDate}
              onBlogNavigate={onBlogNavigate}
            />
          ))}
        </div>
      )}
    </div>
  );
};
