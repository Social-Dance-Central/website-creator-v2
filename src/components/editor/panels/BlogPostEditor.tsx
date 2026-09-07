/**
 * @file BlogPostEditor.tsx
 * @description Form for creating or editing a single blog post.
 */

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { ArrowLeft, Save, Search } from "lucide-react";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { saveBlogPost } from "@/lib/supabase/queries";
import { logger } from "@/lib/logger";
import { toast } from "sonner";
import type { BlogPost } from "@/types";

interface BlogPostEditorProps {
  pageId: string;
  initialPost?: BlogPost;
  onSaved: (post: BlogPost) => void;
  onBack: () => void;
}

function generateSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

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
    seo_title: "" as string | null,
    seo_description: "" as string | null,
    focus_keyword: "" as string | null,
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
    seo_title: post.seo_title ?? "",
    seo_description: post.seo_description ?? "",
    focus_keyword: post.focus_keyword ?? "",
  };
}

export function BlogPostEditor({ pageId, initialPost, onSaved, onBack }: BlogPostEditorProps) {
  const [form, setForm] = useState<FormData>(
    initialPost ? postToForm(initialPost) : emptyForm(),
  );
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof FormData>(key: K, value: FormData[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    const slug = form.slug.trim() || generateSlug(form.title);
    const tagsArray = form.tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const now = new Date().toISOString();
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
      published_at: form.published ? (initialPost?.published_at ?? now) : null,
      created_at: initialPost?.created_at ?? now,
      updated_at: now,
      seo_title: form.seo_title || null,
      seo_description: form.seo_description || null,
      focus_keyword: form.focus_keyword || null,
    };

    setSaving(true);
    const ok = await saveBlogPost(post);
    setSaving(false);

    if (ok) {
      toast.success(post.published ? "Post saved & published" : "Post saved");
      onSaved(post);
    } else {
      logger.error("BlogPostEditor: save failed", { postId: post.id });
      toast.error("Failed to save post. Please try again.");
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h3 className="font-semibold text-base flex-1 truncate">
          {initialPost ? "Edit Post" : "New Post"}
        </h3>
        <Button size="sm" disabled={saving || !form.title.trim()} onClick={() => { void handleSave(); }}>
          <Save className="h-4 w-4 mr-1" />
          {saving ? "Saving..." : "Save"}
        </Button>
      </div>

      {/* Title */}
      <div className="space-y-1.5">
        <Label htmlFor="bp-title">Title</Label>
        <Input
          id="bp-title"
          value={form.title}
          onChange={(e) => { set("title", e.target.value); }}
          placeholder="Post title"
        />
      </div>

      {/* Slug */}
      <div className="space-y-1.5">
        <Label htmlFor="bp-slug">Slug</Label>
        <Input
          id="bp-slug"
          value={form.slug}
          onChange={(e) => { set("slug", e.target.value); }}
          placeholder={generateSlug(form.title) || "auto-generated-from-title"}
        />
      </div>

      {/* Featured Image */}
      <ImageUpload
        label="Featured Image"
        value={form.featured_image ?? ""}
        onChange={(url) => { set("featured_image", url); }}
        pageId={pageId}
      />

      {/* Featured Image Alt */}
      <div className="space-y-1.5">
        <Label htmlFor="bp-img-alt">Featured Image Alt Text</Label>
        <Input
          id="bp-img-alt"
          value={form.featured_image_alt ?? ""}
          onChange={(e) => { set("featured_image_alt", e.target.value); }}
          placeholder="Describe the image for accessibility"
        />
      </div>

      {/* Excerpt */}
      <div className="space-y-1.5">
        <Label htmlFor="bp-excerpt">Excerpt</Label>
        <Textarea
          id="bp-excerpt"
          value={form.excerpt}
          onChange={(e) => { set("excerpt", e.target.value); }}
          placeholder="Brief description for previews..."
          rows={2}
        />
      </div>

      {/* Content */}
      <div className="space-y-1.5">
        <Label>Content</Label>
        <RichTextEditor
          content={form.content}
          onChange={(html) => { set("content", html); }}
          placeholder="Write your post content..."
          minHeight="220px"
          pageId={pageId}
        />
      </div>

      {/* Author */}
      <div className="space-y-1.5">
        <Label htmlFor="bp-author">Author</Label>
        <Input
          id="bp-author"
          value={form.author}
          onChange={(e) => { set("author", e.target.value); }}
          placeholder="Author name"
        />
      </div>

      {/* Tags */}
      <div className="space-y-1.5">
        <Label htmlFor="bp-tags">Tags (comma-separated)</Label>
        <Input
          id="bp-tags"
          value={form.tags}
          onChange={(e) => { set("tags", e.target.value); }}
          placeholder="news, updates, events"
        />
      </div>

      {/* Published toggle */}
      <div className="flex items-center gap-3">
        <Switch
          id="bp-published"
          checked={form.published}
          onCheckedChange={(checked) => { set("published", checked); }}
        />
        <Label htmlFor="bp-published">Published</Label>
      </div>

      {/* SEO */}
      <div className="border-t pt-4 space-y-3">
        <h4 className="font-medium text-sm flex items-center gap-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          SEO Settings
        </h4>

        <div className="space-y-1.5">
          <Label htmlFor="bp-seo-title">SEO Title</Label>
          <Input
            id="bp-seo-title"
            value={form.seo_title ?? ""}
            onChange={(e) => { set("seo_title", e.target.value); }}
            placeholder={form.title || "Custom title for search results"}
            maxLength={60}
          />
          <p className="text-xs text-muted-foreground">{(form.seo_title ?? "").length}/60 chars • Leave blank to use post title</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="bp-seo-desc">Meta Description</Label>
          <Textarea
            id="bp-seo-desc"
            value={form.seo_description ?? ""}
            onChange={(e) => { set("seo_description", e.target.value); }}
            placeholder="Compelling description for search results"
            maxLength={160}
            rows={2}
          />
          <p className="text-xs text-muted-foreground">{(form.seo_description ?? "").length}/160 chars • Leave blank to use excerpt</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="bp-focus-kw">Focus Keyword</Label>
          <Input
            id="bp-focus-kw"
            value={form.focus_keyword ?? ""}
            onChange={(e) => { set("focus_keyword", e.target.value); }}
            placeholder="e.g., salsa dancing tips"
          />
          <p className="text-xs text-muted-foreground">The main keyword you want this post to rank for</p>
        </div>
      </div>
    </div>
  );
}
