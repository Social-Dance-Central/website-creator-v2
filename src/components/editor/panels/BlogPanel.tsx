/**
 * @file BlogPanel.tsx
 * @description Blog tab — a master → detail editor mirroring the Pages/Sections tabs.
 * The LIST view shows each post as a compact <ObjectRow> (type tile · title · "tags ·
 * date" meta · LIVE/DRAFT badge · kebab). Selecting a row opens the DETAIL view: a
 * back link + a <PanelList> of flat groups (Post · Featured image · Meta · SEO).
 * No data-shape change — posts still round-trip through fetch/save/deleteBlogPost and the BlogPost model.
 *
 * Scheduling: a published post's "Publish date" (`published_at`) may be in the future. The
 * site's next publish then bakes it in as SCHEDULED and the site's own server puts it live at
 * that time, with no further publish (src/lib/public/released-blog-posts.ts). Blog changes reach
 * the site only on a publish, so after any change the list shows a "publish to update" callout
 * until the next successful publish (ui-store `blogChangedSincePublish`).
 */

import { useState, useEffect, useCallback } from "react";
import { pluralize, toLocalInput } from "@/lib/editor/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Loader2,
  Newspaper,
  ArrowLeft,
  Save,
  FileText,
  Image as ImageIcon,
  Tags,
  Search,
  MousePointerClick,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  PanelGroup,
  PanelFieldLabel,
} from "@/components/editor/shared/PanelGroup";
import { PanelList } from "@/components/editor/shared/PanelList";
import { ObjectRow, ObjectRowMenuItem } from "@/components/editor/shared/ObjectRow";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { ChromeSearchField } from "@/components/editor/shared/ChromeSearchField";
import { fetchEditorPosts, invalidateEditorData } from "@/lib/editor/server-state";
import { deleteBlogPost, saveBlogPost } from "@/lib/supabase/queries";
import { logger } from "@/lib/logger";
import { toast } from "sonner";
import { useUIStore } from "@/store/ui-store";
import { useTranslation } from "react-i18next";
import type { BlogPost } from "@/types";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { PanelCallout } from "@/components/editor/shared/PanelCallout";
import { isScheduledBlogPost } from "@/lib/public/blog-posts";
import { normalizePageSlug } from "@/lib/slug";

interface BlogPanelProps {
  pageId: string;
}

// ── Form helpers ─────────────────────────────────────────────────────────────

function emptyForm() {
  return {
    title: "",
    slug: "",
    content: "",
    excerpt: "",
    author: "",
    featured_image: "" as string | null,
    featured_image_alt: "" as string | null,
    tags: "",
    published: false,
    /** `datetime-local` value (editor's local time); "" = publish now. */
    published_at: "",
    seo_title: "" as string | null,
    seo_description: "" as string | null,
    focus_keyword: "" as string | null,
    cta_enabled: false,
    cta_text: "",
    cta_url: "",
  };
}

type FormData = ReturnType<typeof emptyForm>;

function postToForm(post: BlogPost): FormData {
  return {
    title: post.title,
    slug: post.slug,
    content: post.content,
    excerpt: post.excerpt,
    author: post.author,
    featured_image: post.featured_image ?? "",
    featured_image_alt: post.featured_image_alt ?? "",
    tags: (post.tags ?? []).join(", "),
    published: post.published,
    published_at: localInputFor(post.published_at),
    seo_title: post.seo_title ?? "",
    seo_description: post.seo_description ?? "",
    focus_keyword: post.focus_keyword ?? "",
    cta_enabled: post.cta_enabled === true,
    cta_text: post.cta_text ?? "",
    cta_url: post.cta_url ?? "",
  };
}

function localInputFor(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : toLocalInput(d);
}

/**
 * The `published_at` to save: null for a draft; the post's own timestamp while the field still
 * shows it (the input drops seconds); the picked time; else now (empty or invalid field).
 */
function publishedAtToSave(form: FormData, initialPost: BlogPost | undefined, now: string): string | null {
  if (!form.published) return null;
  if (initialPost?.published_at && form.published_at === localInputFor(initialPost.published_at)) {
    return initialPost.published_at;
  }
  const picked = form.published_at ? new Date(form.published_at) : null;
  return picked && !Number.isNaN(picked.getTime()) ? picked.toISOString() : now;
}

// ── List row ──────────────────────────────────────────────────────────────────

function postRowMeta(post: BlogPost): string {
  const tagStr = (post.tags ?? []).join(", ");
  const stamp = post.published_at ?? post.updated_at;
  let dateStr = "";
  if (stamp) {
    const d = new Date(stamp);
    if (!Number.isNaN(d.getTime())) {
      dateStr = d.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    }
  }
  return [tagStr, dateStr].filter(Boolean).join(" · ");
}

// ── Detail view ───────────────────────────────────────────────────────────────

function BlogPostDetail({
  pageId,
  initialPost,
  onSaved,
  onBack,
}: {
  pageId: string;
  initialPost?: BlogPost;
  onSaved: (post: BlogPost) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation("editor");
  const [form, setForm] = useState<FormData>(
    initialPost ? postToForm(initialPost) : emptyForm(),
  );
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof FormData>(key: K, value: FormData[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    const slug = form.slug.trim() || normalizePageSlug(form.title);
    const tagsArray = form.tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const now = new Date().toISOString();
    const ctaText = form.cta_text.trim();
    const ctaUrl = form.cta_url.trim();
    const post: BlogPost = {
      id: initialPost?.id ?? crypto.randomUUID(),
      page_id: pageId,
      slug,
      title: form.title,
      content: form.content,
      excerpt: form.excerpt,
      author: form.author,
      featured_image: form.featured_image || null,
      featured_image_alt: form.featured_image_alt || null,
      tags: tagsArray,
      published: form.published,
      published_at: publishedAtToSave(form, initialPost, now),
      created_at: initialPost?.created_at ?? now,
      updated_at: now,
      seo_title: form.seo_title || null,
      seo_description: form.seo_description || null,
      focus_keyword: form.focus_keyword || null,
      // Only sent once used, so saving a post never depends on the CTA columns existing.
      ...(form.cta_enabled || ctaText || ctaUrl || initialPost?.cta_enabled != null ||
        initialPost?.cta_text != null || initialPost?.cta_url != null
        ? { cta_enabled: form.cta_enabled, cta_text: ctaText || null, cta_url: ctaUrl || null }
        : {}),
    };

    setSaving(true);
    const ok = await saveBlogPost(post);
    setSaving(false);

    if (ok) {
      const scheduled = post.published && isScheduledBlogPost(post);
      toast.success(
        scheduled ? t("Post scheduled") : post.published ? t("Post saved & published") : t("Post saved"),
        { description: t("Publish your site to apply blog changes.") },
      );
      onSaved(post);
    } else {
      logger.error("BlogPanel: save failed", { postId: post.id });
      toast.error(t("Failed to save post. Please try again."));
    }
  };

  // Inline group summaries (never empty).
  const tagsList = form.tags
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
  const wordCount = form.content
    .replace(/<[^>]*>/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  // TODO(i18n): plural — "{{count}} words" has no singular form.
  const postSummary = form.title.trim() || (wordCount > 0 ? t("{{count}} words", { count: wordCount }) : t("Empty"));
  const imageSummary = form.featured_image ? t("Set") : t("None");
  const metaSummary =
    form.author.trim() ||
    // TODO(i18n): plural — pluralize() concatenates a raw English noun.
    pluralize(tagsList.length, "tag", { zero: t("None") });
  const seoSummary = form.seo_title || form.seo_description || form.focus_keyword ? t("Set") : t("Off");
  const ctaSummary = form.cta_enabled ? form.cta_text.trim() || t("On") : t("Off");
  const pickedDate = form.published_at ? new Date(form.published_at) : null;
  const isScheduled = form.published && pickedDate !== null && pickedDate.getTime() > Date.now();

  return (
    <div className="flex flex-col">
      <div className="px-1 pt-1">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-chrome-sm px-2 py-1 text-[11.5px] font-bold text-chrome-ink-2 hover:bg-chrome-surface-3 hover:text-chrome-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("All posts")}
        </button>
        {/* Icon + title header — matches the Pages/Sections detail views. */}
        <div className="mt-2 flex items-center gap-2.5">
          <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[7px] bg-chrome-accent-bg text-chrome-accent">
            <Newspaper className="size-[18px]" />
          </span>
          <div className="flex h-8 flex-1 items-center truncate text-[14px] font-bold text-chrome-ink">
            {form.title.trim() || (
              <span className="font-medium text-chrome-ink-3">{t("Untitled post")}</span>
            )}
          </div>
        </div>
        {/* Status / quick actions — same strip as the Sections detail view: the
            Live/Draft pill states it, the switch toggles it (no restated label). */}
        <div className="mt-2.5 flex items-center gap-2 rounded-chrome-lg border border-chrome-line bg-chrome-surface-2 px-2.5 py-2">
          <span
            className={cn(
              "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
              isScheduled
                ? "bg-chrome-accent-bg text-chrome-accent"
                : form.published
                  ? "bg-chrome-confirm-bg text-chrome-confirm"
                  : "bg-chrome-surface-3 text-chrome-ink-2",
            )}
          >
            {isScheduled ? t("Scheduled") : form.published ? t("Live") : t("Draft")}
          </span>
          <div className="flex-1" />
          <Switch
            checked={form.published}
            onCheckedChange={(v) => { set("published", v); }}
            aria-label={t("Published")}
            className="shrink-0"
          />
          <Button
            size="sm"
            disabled={saving || !form.title.trim()}
            onClick={() => { void handleSave(); }}
          >
            <Save className="mr-1 h-4 w-4" />
            {saving ? t("Saving...") : t("Save")}
          </Button>
        </div>
        {form.published && (
          <div className="mt-2.5">
            <PanelFieldLabel>{t("Publish date")}</PanelFieldLabel>
            <Input
              type="datetime-local"
              value={form.published_at}
              onChange={(e) => { set("published_at", e.target.value); }}
              aria-label={t("Publish date")}
              className="h-9"
            />
            <PanelNote className="mt-1">
              {isScheduled
                ? t("Scheduled: after you save and publish your site, the post appears on it by itself at this time. No need to publish again then.")
                : t("Pick a future date and time to schedule this post. Leave it empty to publish it now.")}
            </PanelNote>
          </div>
        )}
      </div>

      <div className="mt-3 px-1 pb-6">
        <PanelList scope="blog-detail">
          <PanelGroup id="post" title={t("Post")} summary={postSummary} icon={FileText}>
            <div>
              <PanelFieldLabel>{t("Title")}</PanelFieldLabel>
              <Input
                value={form.title}
                onChange={(e) => { set("title", e.target.value); }}
                placeholder={t("Post title")}
                className="h-9"
              />
            </div>
            <div>
              <PanelFieldLabel>{t("Slug")}</PanelFieldLabel>
              <Input
                value={form.slug}
                onChange={(e) => { set("slug", e.target.value); }}
                placeholder={normalizePageSlug(form.title) || t("auto-generated-from-title")}
                className="h-9"
              />
            </div>
            <div>
              <PanelFieldLabel>{t("Excerpt")}</PanelFieldLabel>
              <Textarea
                value={form.excerpt}
                onChange={(e) => { set("excerpt", e.target.value); }}
                placeholder={t("Brief description for previews...")}
                rows={2}
              />
            </div>
            <div>
              <PanelFieldLabel>{t("Content")}</PanelFieldLabel>
              <RichTextEditor
                content={form.content}
                onChange={(html) => { set("content", html); }}
                placeholder={t("Write your post content...")}
                minHeight="220px"
                pageId={pageId}
              />
            </div>
          </PanelGroup>

          <PanelGroup id="featured-image" title={t("Featured image")} summary={imageSummary} icon={ImageIcon}>
            <ImageUpload
              label={t("Featured image")}
              value={form.featured_image ?? ""}
              onChange={(url) => { set("featured_image", url); }}
              pageId={pageId}
            />
            <div>
              <PanelFieldLabel>{t("Featured image alt text")}</PanelFieldLabel>
              <Input
                value={form.featured_image_alt ?? ""}
                onChange={(e) => { set("featured_image_alt", e.target.value); }}
                placeholder={t("Describe the image for accessibility")}
                className="h-9"
              />
            </div>
          </PanelGroup>

          <PanelGroup id="meta" title={t("Meta")} summary={metaSummary} icon={Tags}>
            <div>
              <PanelFieldLabel>{t("Author")}</PanelFieldLabel>
              <Input
                value={form.author}
                onChange={(e) => { set("author", e.target.value); }}
                placeholder={t("Author name")}
                className="h-9"
              />
            </div>
            <div>
              <PanelFieldLabel>{t("Tags (comma-separated)")}</PanelFieldLabel>
              <Input
                value={form.tags}
                onChange={(e) => { set("tags", e.target.value); }}
                placeholder={t("news, updates, events")}
                className="h-9"
              />
            </div>
          </PanelGroup>

          <PanelGroup id="call-to-action"
            title={t("Call to action")}
            summary={ctaSummary}
            icon={MousePointerClick}
            toggle={{
              checked: form.cta_enabled,
              onChange: (v) => { set("cta_enabled", v); },
              label: t("Show call-to-action button"),
            }}
          >
            <div>
              <PanelFieldLabel>{t("Button text")}</PanelFieldLabel>
              <Input
                value={form.cta_text}
                onChange={(e) => { set("cta_text", e.target.value); }}
                placeholder={t("e.g., I want to know more")}
                aria-label={t("Button text")}
                className="h-9"
              />
            </div>
            <div>
              <PanelFieldLabel>{t("Button link")}</PanelFieldLabel>
              <Input
                value={form.cta_url}
                onChange={(e) => { set("cta_url", e.target.value); }}
                placeholder={t("/page-slug or https://…")}
                aria-label={t("Button link")}
                className="h-9"
              />
              <PanelNote className="mt-1">
                {t("Shown as a button at the end of the post, styled like the site's buttons.")}
              </PanelNote>
            </div>
          </PanelGroup>

          <PanelGroup id="seo" title={t("SEO")} summary={seoSummary} icon={Search}>
            <div>
              <PanelFieldLabel>{t("SEO title")}</PanelFieldLabel>
              <Input
                value={form.seo_title ?? ""}
                onChange={(e) => { set("seo_title", e.target.value); }}
                placeholder={form.title || t("Custom title for search results")}
                maxLength={60}
                className="h-9"
              />
              <PanelNote className="mt-1">
                {t("{{count}}/60 chars • Leave blank to use post title", { count: (form.seo_title ?? "").length })}
              </PanelNote>
            </div>
            <div>
              <PanelFieldLabel>{t("Meta description")}</PanelFieldLabel>
              <Textarea
                value={form.seo_description ?? ""}
                onChange={(e) => { set("seo_description", e.target.value); }}
                placeholder={t("Compelling description for search results")}
                maxLength={160}
                rows={2}
              />
              <PanelNote className="mt-1">
                {t("{{count}}/160 chars • Leave blank to use excerpt", { count: (form.seo_description ?? "").length })}
              </PanelNote>
            </div>
            <div>
              <PanelFieldLabel>{t("Focus keyword")}</PanelFieldLabel>
              <Input
                value={form.focus_keyword ?? ""}
                onChange={(e) => { set("focus_keyword", e.target.value); }}
                placeholder={t("e.g., salsa dancing tips")}
                className="h-9"
              />
              <PanelNote className="mt-1">
                {t("The main keyword you want this post to rank for")}
              </PanelNote>
            </div>
          </PanelGroup>
        </PanelList>
      </div>
    </div>
  );
}

// ── Main BlogPanel ────────────────────────────────────────────────────────────

export function BlogPanel({ pageId }: BlogPanelProps) {
  const { t } = useTranslation("editor");
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editingPost, setEditingPost] = useState<BlogPost | null | "new">(null);
  const [deleteTarget, setDeleteTarget] = useState<BlogPost | null>(null);
  const [query, setQuery] = useState("");
  const blogChanged = useUIStore((s) => s.blogChangedSincePublish);
  const markBlogChanged = useCallback(() => { useUIStore.getState().setBlogChangedSincePublish(true); }, []);

  const loadPosts = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try { setPosts(await fetchEditorPosts(pageId)); }
    catch { setLoadError(t("Could not load blog posts. Please try again.")); }
    finally { setLoading(false); }
  }, [pageId, t]);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  const handleTogglePublish = useCallback(async (post: BlogPost) => {
    const updated: BlogPost = {
      ...post,
      published: !post.published,
      published_at: !post.published ? new Date().toISOString() : null,
    };
    const ok = await saveBlogPost(updated);
    if (ok) {
      void invalidateEditorData();
      markBlogChanged();
      setPosts((prev) => prev.map((p) => (p.id === post.id ? updated : p)));
      toast.success(updated.published ? t("Post published") : t("Post unpublished"), {
        description: t("Publish your site to apply blog changes."),
      });
    } else {
      logger.error("Failed to toggle publish", { postId: post.id });
      toast.error(t("Failed to update post. Please try again."));
    }
  }, [t, markBlogChanged]);

  const handleDelete = useCallback(async (postId: string) => {
    const ok = await deleteBlogPost(postId);
    if (ok) {
      void invalidateEditorData();
      markBlogChanged();
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      toast.success(t("Post deleted"));
    } else {
      logger.error("Failed to delete blog post", { postId });
      toast.error(t("Failed to delete post. Please try again."));
    }
  }, [t, markBlogChanged]);

  const handleSaved = useCallback((saved: BlogPost) => {
    void invalidateEditorData();
    markBlogChanged();
    setPosts((prev) => {
      const idx = prev.findIndex((p) => p.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [saved, ...prev];
    });
    setEditingPost(null);
  }, [markBlogChanged]);

  const openNew = useCallback(() => {
    setEditingPost("new");
  }, []);

  // Filter the list by post title (the main key).
  const q = query.trim().toLowerCase();
  const filteredPosts = q
    ? posts.filter((p) => (p.title || "").toLowerCase().includes(q))
    : posts;

  if (loadError) return <div role="alert" className="p-4 text-sm">{loadError} <Button variant="outline" onClick={() => { void loadPosts(); }}>{t("Try again")}</Button></div>;

  if (editingPost !== null) {
    const initial = editingPost === "new" ? undefined : editingPost;
  return (
      <BlogPostDetail
        pageId={pageId}
        initialPost={initial}
        onSaved={handleSaved}
        onBack={() => { setEditingPost(null); }}
      />
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-5 w-5 animate-spin text-chrome-ink-3" />
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-2">
        <h3 className="text-[15px] font-bold text-chrome-ink">{t("Blog Posts")}</h3>
        <span className="rounded-full bg-chrome-surface-3 px-2 py-0.5 text-[11px] font-semibold text-chrome-ink-2">
          {posts.length}
        </span>
        <div className="flex-1" />
        <Button size="sm" onClick={openNew}>
          <Plus className="mr-1 h-4 w-4" />
          {t("New Post")}
        </Button>
      </div>

      {blogChanged && (
        <PanelCallout className="mt-3" data-testid="blog-publish-needed" lead={t("Publish your site to apply blog changes")}>
          {t("Your blog changes are saved, but your site shows them only after you publish it. Scheduled posts then go live by themselves at their date. Changing a scheduled post or its date needs another publish.")}
        </PanelCallout>
      )}

      <PanelNote className="mt-3">
        {t("To design your blog homepage, open or create a page in Pages with Page URL set to blog. Its Advanced SEO controls the homepage title and description. Click Preview on that page, then open Sections and add a Blog section to customize the article list.")}
      </PanelNote>
      <Button variant="secondary" size="sm" className="mt-2 self-start"
        onClick={() => { useUIStore.getState().setActiveTab("pages"); }}>
        {t("Go to Pages")}
      </Button>

      {posts.length > 0 && (
        <div className="mt-3 flex">
          <ChromeSearchField value={query} onChange={setQuery} placeholder={t("Search posts by title")} />
        </div>
      )}

      {posts.length === 0 ? (
        <div className="mt-3 rounded-chrome-lg border border-chrome-line bg-chrome-surface p-6 text-center">
          <p className="text-sm text-chrome-ink-3">{t("No posts yet. Create your first post!")}</p>
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="mt-3 rounded-chrome-lg border border-chrome-line bg-chrome-surface p-6 text-center">
          <p className="text-sm text-chrome-ink-3">{t("No posts match “{{query}}”.", { query })}</p>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-0.5">
          {filteredPosts.map((post) => (
            <ObjectRow
              key={post.id}
              icon={Newspaper}
              thumbnail={post.featured_image ?? undefined}
              title={post.title || t("Untitled post")}
              meta={postRowMeta(post)}
              hideGrip
              badge={
                post.published && isScheduledBlogPost(post)
                  ? { label: t("SCHEDULED"), tone: "accent" }
                  : post.published
                    ? { label: t("LIVE"), tone: "success" }
                    : { label: t("DRAFT"), tone: "neutral" }
              }
              onSelect={() => { setEditingPost(post); }}
              menu={
                <>
                  <ObjectRowMenuItem
                    icon={post.published ? EyeOff : Eye}
                    onClick={() => { void handleTogglePublish(post); }}
                  >
                    {post.published ? t("Unpublish") : t("Publish")}
                  </ObjectRowMenuItem>
                  <div className="my-1 h-px bg-chrome-line" />
                  <ObjectRowMenuItem
                    icon={Trash2}
                    destructive
                    onClick={() => { setDeleteTarget(post); }}
                  >
                    {t("Delete")}
                  </ObjectRowMenuItem>
                </>
              }
            />
          ))}
        </div>
      )}

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Delete Post?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("This will permanently delete “{{title}}”. This action cannot be undone.", { title: deleteTarget?.title ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const id = deleteTarget?.id;
                setDeleteTarget(null);
                if (id) void handleDelete(id);
              }}
            >
              {t("Delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
