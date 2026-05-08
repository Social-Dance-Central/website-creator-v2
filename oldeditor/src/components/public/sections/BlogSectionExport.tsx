/**
 * @file BlogSectionExport.tsx
 * @description Static version of BlogSection for export - uses blogData instead of Supabase
 * NOTE: This file is only used in exports. In the live editor, BlogSection.tsx is used.
 */

import { Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import type { Section } from "@/types/page";
import type { BlogPost } from "@/types/blog";

// Note: In export, the collector will inject the actual blogPosts import
// This declare statement allows TypeScript to compile in the editor
declare const blogPosts: BlogPost[];

interface EffectiveColors {
  text?: string;
  primary?: string;
  cardBackground?: string;
  secondaryText?: string;
  buttonText?: string;
  border?: string;
}

interface BlogSectionProps {
  section: Section;
  pageId: string;
  effectiveColors?: EffectiveColors;
  isPreview?: boolean;
  onBlogNavigate?: (slug: string) => void;
}

// Simple card component for blog posts in export
const BlogPostCard = ({
  post,
  effectiveColors,
  featured,
  isPreview,
  formatDate,
  onBlogNavigate,
}: {
  post: BlogPost;
  effectiveColors?: EffectiveColors;
  featured?: boolean;
  isPreview?: boolean;
  formatDate: (date: string | null) => string;
  onBlogNavigate?: (slug: string) => void;
}) => {
  const handleClick = () => {
    if (isPreview && onBlogNavigate) {
      onBlogNavigate(post.slug);
    }
  };

  const content = (
    <Card
      className={`overflow-hidden hover:shadow-lg transition-shadow ${featured ? "h-full" : ""}`}
      style={{
        backgroundColor: effectiveColors?.cardBackground,
        borderColor: effectiveColors?.border,
      }}
    >
      {post.featured_image && (
        <div className={`${featured ? "aspect-video" : "aspect-video"}`}>
          <img
            src={post.featured_image}
            alt={post.featured_image_alt || post.title}
            className="w-full h-full object-cover"
          />
        </div>
      )}
      <div className="p-4">
        <h3
          className={`font-bold mb-2 ${featured ? "text-xl" : "text-lg"}`}
          style={{ color: effectiveColors?.text }}
        >
          {post.title}
        </h3>
        {post.excerpt && (
          <p
            className="text-sm mb-3 line-clamp-2"
            style={{ color: effectiveColors?.secondaryText }}
          >
            {post.excerpt}
          </p>
        )}
        <div className="flex items-center justify-between text-xs" style={{ color: effectiveColors?.secondaryText }}>
          <span>{formatDate(post.published_at)}</span>
          {post.author && <span>{post.author}</span>}
        </div>
      </div>
    </Card>
  );

  if (isPreview) {
    return (
      <button onClick={handleClick} className="text-left w-full">
        {content}
      </button>
    );
  }

  return <Link to={`/blog/${post.slug}`}>{content}</Link>;
};

const BlogPostListCard = ({
  post,
  effectiveColors,
  isPreview,
  formatDate,
  onBlogNavigate,
}: {
  post: BlogPost;
  effectiveColors?: EffectiveColors;
  isPreview?: boolean;
  formatDate: (date: string | null) => string;
  onBlogNavigate?: (slug: string) => void;
}) => {
  const handleClick = () => {
    if (isPreview && onBlogNavigate) {
      onBlogNavigate(post.slug);
    }
  };

  const content = (
    <Card
      className="flex overflow-hidden hover:shadow-lg transition-shadow"
      style={{
        backgroundColor: effectiveColors?.cardBackground,
        borderColor: effectiveColors?.border,
      }}
    >
      {post.featured_image && (
        <div className="w-32 h-24 flex-shrink-0">
          <img
            src={post.featured_image}
            alt={post.featured_image_alt || post.title}
            className="w-full h-full object-cover"
          />
        </div>
      )}
      <div className="p-3 flex-1">
        <h3 className="font-bold text-sm mb-1" style={{ color: effectiveColors?.text }}>
          {post.title}
        </h3>
        <div className="text-xs" style={{ color: effectiveColors?.secondaryText }}>
          {formatDate(post.published_at)}
        </div>
      </div>
    </Card>
  );

  if (isPreview) {
    return (
      <button onClick={handleClick} className="text-left w-full">
        {content}
      </button>
    );
  }

  return <Link to={`/blog/${post.slug}`}>{content}</Link>;
};

export const BlogSection = ({ section, pageId, effectiveColors, isPreview = false, onBlogNavigate }: BlogSectionProps) => {
  const title = section.content?.title || "Latest Posts";
  const layout = section.content?.blogLayout || "grid";
  const postCount = section.content?.postCount || 6;
  const showViewAll = section.content?.showViewAll !== false;

  // Use static blogPosts data filtered by pageId
  const posts = blogPosts
    .filter(p => p.published && p.page_id === pageId)
    .sort((a, b) => {
      const dateA = a.published_at ? new Date(a.published_at).getTime() : 0;
      const dateB = b.published_at ? new Date(b.published_at).getTime() : 0;
      return dateB - dateA;
    })
    .slice(0, postCount);

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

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
