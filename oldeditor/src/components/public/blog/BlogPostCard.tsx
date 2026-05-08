import { Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar, User } from "lucide-react";
import type { BlogPost } from "@/types/blog";

export interface EffectiveColors {
  text?: string;
  cardBackground?: string;
  primary?: string;
  secondaryText?: string;
  border?: string;
}

export interface BlogPostCardProps {
  post: BlogPost;
  effectiveColors?: EffectiveColors;
  featured?: boolean;
  /** When true, uses onBlogNavigate callback (or new tab if not provided) */
  isPreview?: boolean;
  formatDate: (dateString: string | null) => string;
  /** Callback for inline preview navigation (used in editor Live Preview) */
  onBlogNavigate?: (slug: string) => void;
}

/**
 * Determines the wrapper element and props for blog post cards.
 * Guardrail: Only renders clickable if slug is a non-empty string.
 */
const getCardWrapper = (
  slug: string | undefined, 
  isPreview: boolean,
  onBlogNavigate?: (slug: string) => void
) => {
  const hasValidSlug = typeof slug === "string" && slug.trim() !== "";

  if (!hasValidSlug) {
    // No valid slug - render non-clickable
    return {
      Component: "div" as const,
      props: { style: { cursor: "default" } },
    };
  }

  if (isPreview) {
    // Preview mode - use callback if provided, otherwise open in new tab
    if (onBlogNavigate) {
      return {
        Component: "div" as const,
        props: {
          style: { cursor: "pointer" },
          onClick: () => onBlogNavigate(slug),
          role: "button",
          tabIndex: 0,
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onBlogNavigate(slug);
            }
          },
        },
      };
    }
    // Fallback: open in new tab
    return {
      Component: "a" as const,
      props: {
        href: `/blog/${slug}`,
        target: "_blank",
        rel: "noopener noreferrer",
      },
    };
  }

  // Public with valid slug - SPA navigation
  return {
    Component: Link,
    props: { to: `/blog/${slug}` },
  };
};

/**
 * Shared blog post card component used by both live preview and static export.
 * Contains all rendering markup - no data fetching logic.
 */
export const BlogPostCard = ({
  post,
  effectiveColors,
  featured = false,
  isPreview = false,
  formatDate,
  onBlogNavigate,
}: BlogPostCardProps) => {
  const { Component, props: wrapperProps } = getCardWrapper(
    post.slug,
    isPreview,
    onBlogNavigate
  );
  const CardWrapper = Component as unknown as React.ComponentType<Record<string, unknown>>;

  return (
    <CardWrapper
      {...(wrapperProps as Record<string, unknown>)}
      key={post.id}
      className="group block"
    >
      <Card
        className="overflow-hidden transition-all duration-300 hover:shadow-lg hover:-translate-y-1"
        style={{ backgroundColor: effectiveColors?.cardBackground }}
      >
        {post.featured_image && (
          <div
            className={`relative overflow-hidden ${featured ? "aspect-[16/9]" : "aspect-video"}`}
          >
            <img
              src={post.featured_image}
              alt={post.featured_image_alt || post.title}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          </div>
        )}
        <div className="p-4 space-y-2">
          <div
            className="flex items-center gap-2 text-xs"
            style={{ color: effectiveColors?.secondaryText }}
          >
            {post.published_at && (
              <span className="flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {formatDate(post.published_at)}
              </span>
            )}
            {post.author && (
              <span className="flex items-center gap-1">
                <User className="w-3 h-3" />
                {post.author}
              </span>
            )}
          </div>
          <h3
            className={`font-semibold line-clamp-2 ${featured ? "text-xl" : "text-lg"}`}
            style={{ color: effectiveColors?.text }}
          >
            {post.title}
          </h3>
          {post.excerpt && (
            <p
              className="text-sm line-clamp-2"
              style={{ color: effectiveColors?.secondaryText }}
            >
              {post.excerpt}
            </p>
          )}
          {post.tags && post.tags.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-2">
              {post.tags.slice(0, 3).map((tag) => (
                <Badge
                  key={tag}
                  variant="secondary"
                  className="text-xs"
                  style={{
                    backgroundColor: `${effectiveColors?.primary}20`,
                    color: effectiveColors?.primary,
                  }}
                >
                  {tag}
                </Badge>
              ))}
            </div>
          )}
        </div>
      </Card>
    </CardWrapper>
  );
};

/**
 * List-style blog post card for compact layouts.
 */
export const BlogPostListCard = ({
  post,
  effectiveColors,
  isPreview = false,
  formatDate,
  onBlogNavigate,
}: Omit<BlogPostCardProps, "featured">) => {
  const { Component, props: wrapperProps } = getCardWrapper(
    post.slug,
    isPreview,
    onBlogNavigate
  );
  const ListWrapper = Component as unknown as React.ComponentType<Record<string, unknown>>;

  return (
    <ListWrapper
      {...(wrapperProps as Record<string, unknown>)}
      key={post.id}
      className="group block"
    >
      <Card
        className="p-4 flex gap-4 transition-all duration-300 hover:shadow-lg"
        style={{ backgroundColor: effectiveColors?.cardBackground }}
      >
        {post.featured_image && (
          <div className="w-32 h-24 flex-shrink-0 overflow-hidden rounded-md">
            <img
              src={post.featured_image}
              alt={post.featured_image_alt || post.title}
              className="w-full h-full object-cover"
            />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div
            className="flex items-center gap-2 text-xs mb-1"
            style={{ color: effectiveColors?.secondaryText }}
          >
            {post.published_at && formatDate(post.published_at)}
            {post.author && <span>• {post.author}</span>}
          </div>
          <h3
            className="font-semibold truncate"
            style={{ color: effectiveColors?.text }}
          >
            {post.title}
          </h3>
          {post.excerpt && (
            <p
              className="text-sm line-clamp-1 mt-1"
              style={{ color: effectiveColors?.secondaryText }}
            >
              {post.excerpt}
            </p>
          )}
        </div>
      </Card>
    </ListWrapper>
  );
};
