/**
 * @file BlogPanel.tsx
 * @description Blog tab panel — lists posts and handles create/delete.
 * Editing a post navigates to BlogPostEditor (inline state swap).
 */

import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Plus, Pencil, Trash2, Eye, EyeOff, Loader2 } from "lucide-react";
import { fetchBlogPosts, deleteBlogPost, saveBlogPost } from "@/lib/supabase/queries";
import { logger } from "@/lib/logger";
import { toast } from "sonner";
import { BlogPostEditor } from "./BlogPostEditor";
import type { BlogPost } from "@/types";

interface BlogPanelProps {
  pageId: string;
}

export function BlogPanel({ pageId }: BlogPanelProps) {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingPost, setEditingPost] = useState<BlogPost | null | "new">(null);

  const loadPosts = useCallback(async () => {
    setLoading(true);
    const data = await fetchBlogPosts(pageId);
    setPosts(data);
    setLoading(false);
  }, [pageId]);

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
      setPosts((prev) => prev.map((p) => (p.id === post.id ? updated : p)));
      toast.success(updated.published ? "Post published" : "Post unpublished");
    } else {
      logger.error("Failed to toggle publish", { postId: post.id });
      toast.error("Failed to update post. Please try again.");
    }
  }, []);

  const handleDelete = useCallback(async (postId: string) => {
    const ok = await deleteBlogPost(postId);
    if (ok) {
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      toast.success("Post deleted");
    } else {
      logger.error("Failed to delete blog post", { postId });
      toast.error("Failed to delete post. Please try again.");
    }
  }, []);

  const handleSaved = useCallback((saved: BlogPost) => {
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
  }, []);

  const openNew = useCallback(() => {
    setEditingPost("new");
  }, []);

  if (editingPost !== null) {
    const initial = editingPost === "new" ? undefined : editingPost;
    return (
      <BlogPostEditor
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
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-base">Blog Posts</h3>
        <Button size="sm" onClick={openNew}>
          <Plus className="h-4 w-4 mr-1" />
          New Post
        </Button>
      </div>

      {posts.length === 0 ? (
        <Card className="p-6 text-center">
          <p className="text-muted-foreground text-sm">No posts yet. Create your first post!</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {posts.map((post) => (
            <Card key={post.id} className="p-3">
              <div className="flex flex-col gap-2">
                <div className="flex items-start gap-2 flex-wrap">
                  <span className="font-medium text-sm flex-1 min-w-0 truncate">{post.title}</span>
                  <Badge variant={post.published ? "default" : "secondary"} className="text-xs shrink-0">
                    {post.published ? "Published" : "Draft"}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground truncate">/blog/{post.slug}</p>
                {post.excerpt && (
                  <p className="text-xs text-muted-foreground/80 line-clamp-1">{post.excerpt}</p>
                )}
                <div className="flex items-center gap-1 pt-1 border-t border-border/50">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => { void handleTogglePublish(post); }}
                  >
                    {post.published ? (
                      <><EyeOff className="h-3 w-3 mr-1" />Unpublish</>
                    ) : (
                      <><Eye className="h-3 w-3 mr-1" />Publish</>
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => { setEditingPost(post); }}
                  >
                    <Pencil className="h-3 w-3 mr-1" />
                    Edit
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-destructive hover:text-destructive">
                        <Trash2 className="h-3 w-3 mr-1" />
                        Delete
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete Post?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This will permanently delete &ldquo;{post.title}&rdquo;. This action cannot be undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={() => { void handleDelete(post.id); }}>
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
