/**
 * @file BlogIndexContent.tsx
 * @description Blog index page — renders a list/grid of BlogPostCard components.
 */

import { BlogPostCard } from "./BlogPostCard";
import type { BlogPost } from "@/types";

export interface BlogIndexContentColors {
  background?: string;
  text?: string;
  primary?: string;
  cardBackground?: string;
  secondaryText?: string;
  buttonText?: string;
  border?: string;
}

interface BlogIndexContentProps {
  posts: BlogPost[];
  effectiveColors: BlogIndexContentColors;
  formatDate: (dateString: string | null) => string;
  isPreview?: boolean;
  onPostClick?: (slug: string) => void;
  /** The editable landing supplies its own page heading. */
  showHeading?: boolean;
}

export function BlogIndexContent({
  posts,
  effectiveColors,
  formatDate,
  isPreview = false,
  onPostClick,
  showHeading = true,
}: BlogIndexContentProps) {
  return (
    <section className="container mx-auto px-4 py-12">
      {showHeading && <h1
        className="text-4xl md:text-5xl font-bold mb-8"
        style={{ color: effectiveColors.text }}
      >
        Blog
      </h1>}

      {posts.length === 0 ? (
        <div className="text-center py-12">
          <p style={{ color: effectiveColors.secondaryText }}>No blog posts published yet.</p>
        </div>
      ) : (
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => (
            <BlogPostCard
              key={post.id}
              post={post}
              effectiveColors={{
                text: effectiveColors.text,
                cardBackground: effectiveColors.cardBackground,
                primary: effectiveColors.primary,
                secondaryText: effectiveColors.secondaryText,
                border: effectiveColors.border,
              }}
              formatDate={formatDate}
              isPreview={isPreview}
              onBlogNavigate={onPostClick}
            />
          ))}
        </div>
      )}
    </section>
  );
}
