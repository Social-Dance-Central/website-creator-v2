/**
 * @file BlogPostContent.tsx
 * @description Full blog post article renderer.
 * Uses SafeHtml for markdown-rendered content.
 */

import { Badge } from "@/components/ui/badge";
import { Calendar, User } from "lucide-react";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import { withAlpha } from "@/lib/colors";
import type { BlogPost } from "@/types";

export interface BlogPostContentColors {
  background?: string;
  text?: string;
  primary?: string;
  secondaryText?: string;
}

interface BlogPostContentProps {
  post: BlogPost;
  effectiveColors: BlogPostContentColors;
  formatDate: (dateString: string | null) => string;
}

export function BlogPostContent({ post, effectiveColors, formatDate }: BlogPostContentProps) {
  return (
    <article className="container mx-auto px-4 py-12 max-w-3xl">
      {post.featured_image && (
        <div className="aspect-video rounded-xl overflow-hidden mb-8">
          <img
            src={post.featured_image}
            alt={post.featured_image_alt ?? post.title}
            className="w-full h-full object-cover"
          />
        </div>
      )}

      <div className="space-y-4 mb-8">
        <div
          className="flex items-center gap-4 text-sm"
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

        <h1
          className="text-4xl md:text-5xl font-bold leading-tight"
          style={{ color: effectiveColors.text }}
        >
          {post.title}
        </h1>

        {(post.tags ?? []).length > 0 && (
          <div className="flex flex-wrap gap-2">
            {(post.tags ?? []).map((tag) => (
              <Badge
                key={tag}
                variant="secondary"
                style={{
                  backgroundColor: effectiveColors.primary
                    ? withAlpha(effectiveColors.primary, 13)
                    : undefined,
                  color: effectiveColors.primary,
                }}
              >
                {tag}
              </Badge>
            ))}
          </div>
        )}
      </div>

      <SafeHtml
        html={parseSimpleMarkdown(post.content)}
        mode="permissive"
        className="rich-text prose prose-lg max-w-none prose-strong:text-inherit prose-em:text-inherit prose-hr:border-current"
      />
    </article>
  );
}
