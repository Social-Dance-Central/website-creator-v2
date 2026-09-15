/**
 * @file BlogPostCard.tsx
 * @description Blog post preview card with featured image, title, excerpt, date, and tags.
 */

import { Link } from "react-router";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar, User } from "lucide-react";
import { withAlpha } from "@/lib/colors";
import type { BlogPost, EffectiveColors } from "@/types";

export interface BlogPostCardColors {
  text?: string;
  cardBackground?: string;
  primary?: string;
  secondaryText?: string;
  border?: string;
}

interface BlogPostCardProps {
  post: BlogPost;
  effectiveColors?: BlogPostCardColors;
  featured?: boolean;
  variant?: "grid" | "list";
  isPreview?: boolean;
  formatDate: (dateString: string | null) => string;
  onBlogNavigate?: (slug: string) => void;
  onClick?: () => void;
}

function hasValidSlug(slug: string | undefined): slug is string {
  return typeof slug === "string" && slug.trim() !== "";
}

/**
 * Grid-style blog post card.
 */
export function BlogPostCard({
  post,
  effectiveColors,
  featured = false,
  isPreview = false,
  formatDate,
  onBlogNavigate,
  onClick,
}: BlogPostCardProps) {
  const cardContent = (
    <Card
      className="overflow-hidden transition-all duration-300 hover:shadow-lg hover:-translate-y-1 h-full"
      style={{ backgroundColor: effectiveColors?.cardBackground }}
    >
      {post.featured_image && (
        <div className={`relative overflow-hidden ${featured ? "aspect-[16/9]" : "aspect-video"}`}>
          <img
            src={post.featured_image}
            alt={post.featured_image_alt ?? post.title}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        </div>
      )}
      <div className="p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs" style={{ color: effectiveColors?.secondaryText }}>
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
          <p className="text-sm line-clamp-2" style={{ color: effectiveColors?.secondaryText }}>
            {post.excerpt}
          </p>
        )}
        {(post.tags ?? []).length > 0 && (
          <div className="flex flex-wrap gap-1 pt-2">
            {(post.tags ?? []).slice(0, 3).map((tag) => (
              <Badge
                key={tag}
                variant="secondary"
                className="text-xs"
                style={{
                  backgroundColor: effectiveColors?.primary
                    ? withAlpha(effectiveColors.primary, 13)
                    : undefined,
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
  );

  if (!hasValidSlug(post.slug)) {
    return <div className="group block" style={{ cursor: "default" }}>{cardContent}</div>;
  }

  const slug = post.slug;

  if (onClick) {
    return (
      <div className="group block cursor-pointer" onClick={onClick}>
        {cardContent}
      </div>
    );
  }

  if (isPreview) {
    if (onBlogNavigate) {
      return (
        <div
          className="group block cursor-pointer"
          onClick={() => { onBlogNavigate(slug); }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onBlogNavigate(slug);
            }
          }}
        >
          {cardContent}
        </div>
      );
    }
    return (
      <a
        className="group block"
        href={`/blog/${slug}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        {cardContent}
      </a>
    );
  }

  return (
    <Link className="group block" to={`/blog/${slug}`}>
      {cardContent}
    </Link>
  );
}

/**
 * List-style blog post card for compact layouts.
 */
export function BlogPostListCard({
  post,
  effectiveColors,
  isPreview = false,
  formatDate,
  onBlogNavigate,
  onClick,
}: Omit<BlogPostCardProps, "featured" | "variant">) {
  const cardContent = (
    <Card
      className="p-4 flex gap-4 transition-all duration-300 hover:shadow-lg"
      style={{ backgroundColor: effectiveColors?.cardBackground }}
    >
      {post.featured_image && (
        <div className="w-32 h-24 flex-shrink-0 overflow-hidden rounded-md">
          <img
            src={post.featured_image}
            alt={post.featured_image_alt ?? post.title}
            className="w-full h-full object-cover"
          />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 text-xs mb-1" style={{ color: effectiveColors?.secondaryText }}>
          {post.published_at && formatDate(post.published_at)}
          {post.author && <span>• {post.author}</span>}
        </div>
        <h3 className="font-semibold truncate" style={{ color: effectiveColors?.text }}>
          {post.title}
        </h3>
        {post.excerpt && (
          <p className="text-sm line-clamp-1 mt-1" style={{ color: effectiveColors?.secondaryText }}>
            {post.excerpt}
          </p>
        )}
      </div>
    </Card>
  );

  if (!hasValidSlug(post.slug)) {
    return <div className="group block" style={{ cursor: "default" }}>{cardContent}</div>;
  }

  const slug = post.slug;

  if (onClick) {
    return <div className="group block cursor-pointer" onClick={onClick}>{cardContent}</div>;
  }

  if (isPreview) {
    if (onBlogNavigate) {
      return (
        <div
          className="group block cursor-pointer"
          onClick={() => { onBlogNavigate(slug); }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onBlogNavigate(slug);
            }
          }}
        >
          {cardContent}
        </div>
      );
    }
    return (
      <a className="group block" href={`/blog/${slug}`} target="_blank" rel="noopener noreferrer">
        {cardContent}
      </a>
    );
  }

  return (
    <Link className="group block" to={`/blog/${slug}`}>
      {cardContent}
    </Link>
  );
}

// Re-export EffectiveColors type alias used by consumers
export type { EffectiveColors };
