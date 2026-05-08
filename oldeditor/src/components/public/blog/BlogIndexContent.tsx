import { Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar, User } from "lucide-react";
import type { BlogPost } from "@/types/blog";

export interface BlogIndexContentColors {
  background?: string;
  text?: string;
  primary?: string;
  cardBackground?: string;
  secondaryText?: string;
  buttonText?: string;
  border?: string;
}

export interface BlogIndexContentProps {
  posts: BlogPost[];
  effectiveColors: BlogIndexContentColors;
  formatDate: (dateString: string | null) => string;
  /** If true, links are disabled (for preview mode) */
  isPreview?: boolean;
}

/**
 * Shared blog index content component used by both live preview and static export.
 * Contains all blog listing markup - no data fetching logic.
 */
export const BlogIndexContent = ({
  posts,
  effectiveColors,
  formatDate,
  isPreview = false,
}: BlogIndexContentProps) => {

  return (
    <main className="container mx-auto px-4 py-12">
      <h1
        className="text-4xl md:text-5xl font-bold mb-8"
        style={{ color: effectiveColors.text }}
      >
        Blog
      </h1>

      {posts.length === 0 ? (
        <div className="text-center py-12">
          <p style={{ color: effectiveColors.secondaryText }}>
            No blog posts published yet.
          </p>
        </div>
      ) : (
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => {
            const cardContent = (
              <Card
                className="overflow-hidden h-full transition-all duration-300 hover:shadow-xl hover:-translate-y-1"
                style={{ backgroundColor: effectiveColors.cardBackground }}
              >
                {post.featured_image && (
                  <div className="aspect-video overflow-hidden">
                    <img
                      src={post.featured_image}
                      alt={post.featured_image_alt || post.title}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>
                )}
                <div className="p-6 space-y-3">
                  <div
                    className="flex items-center gap-3 text-sm"
                    style={{ color: effectiveColors.secondaryText }}
                  >
                    {post.published_at && (
                      <span className="flex items-center gap-1">
                        <Calendar className="w-4 h-4" />
                        {formatDate(post.published_at)}
                      </span>
                    )}
                    {post.author && (
                      <span className="flex items-center gap-1">
                        <User className="w-4 h-4" />
                        {post.author}
                      </span>
                    )}
                  </div>
                  <h2
                    className="text-xl font-semibold line-clamp-2"
                    style={{ color: effectiveColors.text }}
                  >
                    {post.title}
                  </h2>
                  {post.excerpt && (
                    <p
                      className="line-clamp-3"
                      style={{ color: effectiveColors.secondaryText }}
                    >
                      {post.excerpt}
                    </p>
                  )}
                  {post.tags && post.tags.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2">
                      {post.tags.map((tag) => (
                        <Badge
                          key={tag}
                          variant="secondary"
                          style={{
                            backgroundColor: `${effectiveColors.primary}20`,
                            color: effectiveColors.primary,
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

            const hasValidSlug = typeof post.slug === "string" && post.slug.trim() !== "";

            if (!hasValidSlug) {
              // No valid slug - render non-clickable
              return (
                <div key={post.id} className="group" style={{ cursor: "default" }}>
                  {cardContent}
                </div>
              );
            }

            if (isPreview) {
              // Preview with valid slug - open in new tab
              return (
                <a 
                  key={post.id} 
                  href={`/blog/${post.slug}`} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  className="group"
                >
                  {cardContent}
                </a>
              );
            }

            // Public with valid slug - SPA navigation
            return (
              <Link key={post.id} to={`/blog/${post.slug}`} className="group">
                {cardContent}
              </Link>
            );
          })}
        </div>
      )}
    </main>
  );
};
