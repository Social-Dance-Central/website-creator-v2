import type { MouseEvent } from "react";
import { useBlogPosts } from "../blog/BlogPostsContext";
import { ArrowRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { usePublicLanguageCode } from "../PublicLanguageContext";
import { compareBlogPostsNewestFirst, formatBlogDate } from "@/lib/public/blog-posts";
import { hasPlainText } from "@/lib/public/rich-text";
import { t } from "@/lib/public/ui-strings";
import type { Section, BlogPost } from "@/types";

interface EffectiveColors {
  text?: string;
  heading?: string;
  cardText?: string;
  cardBackground?: string;
  primary?: string;
  secondaryText?: string;
}

interface BlogSectionProps {
  section: Section | Record<string, unknown>;
  pageId: string;
  effectiveColors?: EffectiveColors;
  isPreview?: boolean;
  onBlogNavigate?: (slug: string) => void;
}

function formatDate(dateString: string | null | undefined, language: string): string {
  // Site language, UTC-pinned (prerender/hydration parity) — see blog-posts.ts.
  return formatBlogDate(dateString, language, "short");
}

interface BlogCardProps {
  post: BlogPost;
  effectiveColors?: EffectiveColors;
  isPreview?: boolean;
  featured?: boolean;
  onBlogNavigate?: (slug: string) => void;
}

function BlogCard({ post, effectiveColors, isPreview, featured, onBlogNavigate }: BlogCardProps) {
  const language = usePublicLanguageCode();
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (isPreview) { event.preventDefault(); return; }
    if (onBlogNavigate && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      onBlogNavigate(post.slug);
    }
  };

  return (
    <a href={`/blog/${post.slug}`} className="block h-full" onClick={handleClick}>
      <Card
        className={`overflow-hidden cursor-pointer hover:shadow-md transition-shadow ${featured ? "h-full" : ""}`}
        style={{ backgroundColor: effectiveColors?.cardBackground }}
      >
        {post.featured_image && (
          <div className={`overflow-hidden ${featured ? "aspect-video" : "aspect-video"}`}>
            <img
              src={post.featured_image}
              alt={post.featured_image_alt ?? post.title}
              className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
              loading="lazy"
            />
          </div>
        )}
        <div className="p-4 space-y-2">
          <p className="text-xs text-muted-foreground" style={{ color: effectiveColors?.secondaryText }}>
            {formatDate(post.published_at, language)} · {post.author}
          </p>
          <h3
            className={`font-semibold leading-tight ${featured ? "text-xl" : "text-base"}`}
            style={{ color: effectiveColors?.cardText }}
          >
            {post.title}
          </h3>
          {post.excerpt && (
            <p
              className="text-sm text-muted-foreground line-clamp-2"
              style={{ color: effectiveColors?.secondaryText }}
            >
              {post.excerpt}
            </p>
          )}
        </div>
      </Card>
    </a>
  );
}

function BlogListCard({ post, effectiveColors, isPreview, onBlogNavigate }: BlogCardProps) {
  const language = usePublicLanguageCode();
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (isPreview) { event.preventDefault(); return; }
    if (onBlogNavigate && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      onBlogNavigate(post.slug);
    }
  };

  return (
    <a
      href={`/blog/${post.slug}`}
      className="flex gap-4 p-4 rounded-lg border border-border/50 cursor-pointer hover:shadow-sm transition-shadow"
      onClick={handleClick}
      style={{ backgroundColor: effectiveColors?.cardBackground }}
    >
      {post.featured_image && (
        <div className="w-24 h-24 shrink-0 rounded-md overflow-hidden">
          <img
            src={post.featured_image}
            alt={post.featured_image_alt ?? post.title}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        </div>
      )}
      <div className="flex-1 min-w-0 space-y-1">
        <p className="text-xs text-muted-foreground" style={{ color: effectiveColors?.secondaryText }}>
          {formatDate(post.published_at, language)} · {post.author}
        </p>
        <h3 className="font-semibold text-base leading-tight" style={{ color: effectiveColors?.cardText }}>
          {post.title}
        </h3>
        {post.excerpt && (
          <p className="text-sm text-muted-foreground line-clamp-2" style={{ color: effectiveColors?.secondaryText }}>
            {post.excerpt}
          </p>
        )}
      </div>
    </a>
  );
}

export default function BlogSection({
  section,
  effectiveColors,
  isPreview = false,
  onBlogNavigate,
}: BlogSectionProps) {
  const content = (section as { content?: Record<string, unknown> }).content ?? {};
  const language = usePublicLanguageCode();
  // Unset title → translated default; a deliberately blank title → no heading at all
  // (never an empty <h2>, which SEO audits flag).
  const title = typeof content.title === "string" ? content.title : t("blogLatestPosts", language);
  const hasTitle = hasPlainText(title);
  const layout = typeof content.blogLayout === "string" ? content.blogLayout : "grid";
  const showViewAll = content.showViewAll !== false;

  const sitePosts = useBlogPosts();
  const inlinePosts = Array.isArray(content.posts) ? content.posts as BlogPost[] : [];
  const postCount = typeof content.postCount === "number" && Number.isFinite(content.postCount)
    ? Math.max(1, Math.min(50, Math.floor(content.postCount))) : 6;
  // Same order as the /blog index (blog-posts.ts): published_at DESC NULLS LAST.
  const posts = (sitePosts === null ? inlinePosts.filter((post) => (post as { published?: boolean }).published !== false)
    : sitePosts.filter((post) => post.published))
    .slice()
    .sort(compareBlogPostsNewestFirst)
    .slice(0, postCount);

  if (posts.length === 0) {
    return (
      <div className="text-center py-8">
        {hasTitle && (
          <h2 className="text-2xl md:text-3xl font-bold mb-4" style={{ color: effectiveColors?.heading }}>
            {title}
          </h2>
        )}
        <p style={{ color: effectiveColors?.secondaryText }}>{t("blogNoPosts", language)}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className={`flex items-center ${hasTitle ? "justify-between" : "justify-end"}`}>
        {hasTitle && (
          <h2 className="text-2xl md:text-3xl font-bold" style={{ color: effectiveColors?.heading }}>
            {title}
          </h2>
        )}
        {showViewAll && !isPreview && (
          <a
            href="/blog"
            className="group inline-flex items-center"
            style={{ color: effectiveColors?.primary }}
            onClick={(event) => {
              if (onBlogNavigate && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                event.preventDefault();
                onBlogNavigate("blog");
              }
            }}
          >
            {t("blogViewAll", language)}
            <ArrowRight className="ml-2 w-4 h-4 transition-transform group-hover:translate-x-1" />
          </a>
        )}
      </div>

      {layout === "featured" && posts.length >= 3 && posts[0] ? (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <BlogCard
              post={posts[0]}
              effectiveColors={effectiveColors}
              featured
              isPreview={isPreview}
              onBlogNavigate={onBlogNavigate}
            />
            <div className="space-y-6">
              {posts.slice(1, 3).map((post) => (
                <BlogCard
                  key={post.id}
                  post={post}
                  effectiveColors={effectiveColors}
                  isPreview={isPreview}
                  onBlogNavigate={onBlogNavigate}
                />
              ))}
            </div>
          </div>
          {posts.length > 3 && <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {posts.slice(3).map((post) => <BlogCard key={post.id} post={post}
              effectiveColors={effectiveColors} isPreview={isPreview} onBlogNavigate={onBlogNavigate} />)}
          </div>}
        </>
      ) : layout === "list" ? (
        <div className="space-y-4">
          {posts.map((post) => (
            <BlogListCard
              key={post.id}
              post={post}
              effectiveColors={effectiveColors}
              isPreview={isPreview}
              onBlogNavigate={onBlogNavigate}
            />
          ))}
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => (
            <BlogCard
              key={post.id}
              post={post}
              effectiveColors={effectiveColors}
              isPreview={isPreview}
              onBlogNavigate={onBlogNavigate}
            />
          ))}
        </div>
      )}
    </div>
  );
}
