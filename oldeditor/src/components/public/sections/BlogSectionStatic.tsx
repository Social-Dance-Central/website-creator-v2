/**
 * @file BlogSectionStatic.tsx
 * @description Static version of BlogSection for export - no Supabase, uses imported data
 */

import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import type { Section } from "@/types/page";
import type { BlogPost } from "@/types/blog";
import { BlogPostCard, BlogPostListCard, type EffectiveColors } from "@/components/public/blog/BlogPostCard";

interface BlogSectionStaticProps {
  section: Section;
  posts: BlogPost[];
  effectiveColors?: EffectiveColors;
  isPreview?: boolean;
  onBlogNavigate?: (slug: string) => void;
}

/**
 * Static BlogSection component for export.
 * Uses pre-fetched blog posts instead of Supabase queries.
 */
export const BlogSectionStatic = ({ 
  section, 
  posts, 
  effectiveColors, 
  isPreview = false, 
  onBlogNavigate 
}: BlogSectionStaticProps) => {
  const title = section.content?.title || "Latest Posts";
  const layout = section.content?.blogLayout || "grid";
  const postCount = section.content?.postCount || 6;
  const showViewAll = section.content?.showViewAll !== false;

  // Filter published posts and limit to postCount
  const displayPosts = posts
    .filter(p => p.published)
    .slice(0, postCount);

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  if (displayPosts.length === 0) {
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

      {layout === "featured" && displayPosts.length >= 3 ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <BlogPostCard
              post={displayPosts[0]}
              effectiveColors={effectiveColors}
              featured
              isPreview={isPreview}
              formatDate={formatDate}
              onBlogNavigate={onBlogNavigate}
            />
          </div>
          <div className="space-y-6">
            {displayPosts.slice(1, 3).map((post) => (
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
          {displayPosts.map((post) => (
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
          {displayPosts.map((post) => (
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
