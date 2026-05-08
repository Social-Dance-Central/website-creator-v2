/**
 * @file BlogPostPreviewStatic.tsx
 * @description Static version of BlogPostPreview for export - uses blogData instead of Supabase
 * NOTE: This file is only used in exports. In the live editor, BlogPostPreview.tsx is used.
 */

import { BlogPostContent } from "./BlogPostContent";
import type { BlogPost } from "@/types/blog";

// Note: In export, the collector will inject the actual blogPosts import
// This declare statement allows TypeScript to compile in the editor
declare const blogPosts: BlogPost[];

export interface BlogPostPreviewColors {
  background?: string;
  text?: string;
  primary?: string;
  secondaryText?: string;
}

interface BlogPostPreviewProps {
  slug: string;
  effectiveColors: BlogPostPreviewColors;
}

/**
 * Static blog post preview for the exported site.
 * Finds and renders a blog post by slug using embedded data.
 */
export const BlogPostPreview = ({ slug, effectiveColors }: BlogPostPreviewProps) => {
  // Safe background with fallback - handles undefined effectiveColors or background
  const safeBackground = effectiveColors?.background || '#FFFFFF';

  // Find post from static data
  const post = blogPosts.find(p => p.slug === slug);

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  };

  if (!post) {
    return (
      <div 
        className="min-h-screen"
        style={{ backgroundColor: safeBackground }}
      >
        <div className="container mx-auto px-4 py-12 max-w-3xl text-center">
          <h1 
            className="text-2xl font-bold mb-4"
            style={{ color: effectiveColors?.text }}
          >
            Blog post not found
          </h1>
          <p style={{ color: effectiveColors?.secondaryText }}>
            The blog post you're looking for doesn't exist or couldn't be loaded.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div 
      className="min-h-screen"
      style={{ backgroundColor: safeBackground }}
    >
      <BlogPostContent
        post={post}
        effectiveColors={effectiveColors}
        formatDate={formatDate}
      />
    </div>
  );
};
