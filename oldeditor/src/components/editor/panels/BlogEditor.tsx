import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Plus, Pencil, Trash2, Eye, EyeOff, Search } from "lucide-react";
import { supabase } from "@/lib/supabase/externalClient";
import { ImageUpload } from "../ImageUpload";
import { RichTextEditor } from "../RichTextEditor";
import { useToast } from "@/hooks/public/use-toast";
import type { BlogPost } from "@/types/blog";

interface BlogEditorProps {
  pageId: string;
  themeTextColor?: string;
  themeBackground?: string;
  themeCardBackground?: string;
}

export const BlogEditor = ({ pageId, themeTextColor, themeBackground, themeCardBackground }: BlogEditorProps) => {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const { toast } = useToast();

  const [formData, setFormData] = useState({
    title: "",
    slug: "",
    content: "",
    excerpt: "",
    author: "",
    featured_image: "",
    featured_image_alt: "",
    tags: "",
    published: false,
    // SEO fields
    seo_title: "",
    seo_description: "",
    focus_keyword: "",
  });

  const fetchPosts = useCallback(async () => {
    const { data, error } = await supabase
      .from("blog_posts")
      .select("*")
      .eq("page_id", pageId)
      .order("created_at", { ascending: false });

    if (error) {
      toast({ title: "Error loading posts", variant: "destructive" });
    } else {
      setPosts(data || []);
    }
    setLoading(false);
  }, [pageId, toast]);

  useEffect(() => {
    fetchPosts();
  }, [fetchPosts]);

  const generateSlug = (title: string) => {
    return title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
  };

  const openNewPost = () => {
    setEditingPost(null);
    setFormData({
      title: "",
      slug: "",
      content: "",
      excerpt: "",
      author: "",
      featured_image: "",
      featured_image_alt: "",
      tags: "",
      published: false,
      seo_title: "",
      seo_description: "",
      focus_keyword: "",
    });
    setIsDialogOpen(true);
  };

  const openEditPost = (post: BlogPost) => {
    setEditingPost(post);
    setFormData({
      title: post.title,
      slug: post.slug,
      content: post.content || "",
      excerpt: post.excerpt || "",
      author: post.author || "",
      featured_image: post.featured_image || "",
      featured_image_alt: post.featured_image_alt || "",
      tags: post.tags?.join(", ") || "",
      published: post.published,
      seo_title: post.seo_title || "",
      seo_description: post.seo_description || "",
      focus_keyword: post.focus_keyword || "",
    });
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    const slug = formData.slug || generateSlug(formData.title);
    const tagsArray = formData.tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const postData = {
      page_id: pageId,
      title: formData.title,
      slug,
      content: formData.content,
      excerpt: formData.excerpt,
      author: formData.author,
      featured_image: formData.featured_image || null,
      featured_image_alt: formData.featured_image_alt || null,
      tags: tagsArray,
      published: formData.published,
      published_at: formData.published ? new Date().toISOString() : null,
      // SEO fields
      seo_title: formData.seo_title || null,
      seo_description: formData.seo_description || null,
      focus_keyword: formData.focus_keyword || null,
    };

    if (editingPost) {
      const { error } = await supabase
        .from("blog_posts")
        .update(postData)
        .eq("id", editingPost.id);

      if (error) {
        toast({ title: "Error updating post", description: error.message, variant: "destructive" });
        return;
      }
      toast({ title: "Post updated" });
    } else {
      const { error } = await supabase.from("blog_posts").insert(postData);

      if (error) {
        toast({ title: "Error creating post", description: error.message, variant: "destructive" });
        return;
      }
      toast({ title: "Post created" });
    }

    setIsDialogOpen(false);
    fetchPosts();
  };

  const handleDelete = async (postId: string) => {
    const { error } = await supabase.from("blog_posts").delete().eq("id", postId);

    if (error) {
      toast({ title: "Error deleting post", variant: "destructive" });
    } else {
      toast({ title: "Post deleted" });
      fetchPosts();
    }
  };

  const togglePublish = async (post: BlogPost) => {
    const { error } = await supabase
      .from("blog_posts")
      .update({
        published: !post.published,
        published_at: !post.published ? new Date().toISOString() : null,
      })
      .eq("id", post.id);

    if (error) {
      toast({ title: "Error updating post", variant: "destructive" });
    } else {
      fetchPosts();
    }
  };

  if (loading) {
    return <div className="text-gray-500">Loading posts...</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">Blog Posts</h3>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={openNewPost} size="sm">
              <Plus className="w-4 h-4 mr-1" /> New Post
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <DialogHeader className="flex-shrink-0">
              <DialogTitle>{editingPost ? "Edit Post" : "New Post"}</DialogTitle>
            </DialogHeader>
            <div className="flex-1 min-h-0 overflow-y-auto pr-4">
              <div className="space-y-4 py-4">
                {/* Basic Info */}
                <div className="space-y-2">
                  <Label>Title</Label>
                  <Input
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    placeholder="Post title"
                    className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Slug</Label>
                  <Input
                    value={formData.slug}
                    onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
                    placeholder={generateSlug(formData.title) || "auto-generated-from-title"}
                    className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300"
                  />
                </div>

                <div className="space-y-2">
                  <ImageUpload
                    label="Featured Image"
                    value={formData.featured_image}
                    onChange={(url) => setFormData({ ...formData, featured_image: url })}
                    pageId={pageId}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Featured Image Alt Text</Label>
                  <Input
                    value={formData.featured_image_alt}
                    onChange={(e) => setFormData({ ...formData, featured_image_alt: e.target.value })}
                    placeholder="Describe the featured image for accessibility"
                    className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300"
                  />
                  <p className="text-xs text-gray-500">
                    Helps search engines and screen readers understand your image
                  </p>
                </div>

                {/* Main Content Section */}
                <div className="border-t pt-4 mt-4">
                  <h4 className="font-medium text-gray-900 mb-3">Content</h4>
                  
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label>Excerpt</Label>
                      <Textarea
                        value={formData.excerpt}
                        onChange={(e) => setFormData({ ...formData, excerpt: e.target.value })}
                        placeholder="Brief description for previews..."
                        rows={2}
                        className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Post Content</Label>
                      <RichTextEditor
                        content={formData.content}
                        onChange={(content) => setFormData({ ...formData, content })}
                        placeholder="Write your post content..."
                        minHeight="300px"
                        pageId={pageId}
                        themeTextColor={themeTextColor}
                        themeBackground={themeBackground}
                        themeCardBackground={themeCardBackground}
                      />
                    </div>
                  </div>
                </div>

                {/* Author & Meta */}
                <div className="border-t pt-4 mt-4">
                  <h4 className="font-medium text-gray-900 mb-3">Author & Tags</h4>
                  
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label>Author</Label>
                      <Input
                        value={formData.author}
                        onChange={(e) => setFormData({ ...formData, author: e.target.value })}
                        placeholder="Author name"
                        className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Tags (comma-separated)</Label>
                      <Input
                        value={formData.tags}
                        onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
                        placeholder="news, updates, events"
                        className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <Switch
                        checked={formData.published}
                        onCheckedChange={(checked) => setFormData({ ...formData, published: checked })}
                      />
                      <Label>Published</Label>
                    </div>
                  </div>
                </div>

                {/* SEO Fields */}
                <div className="border-t pt-4 mt-4">
                  <h4 className="font-medium text-gray-900 mb-3 flex items-center gap-2">
                    <Search className="w-4 h-4" />
                    SEO Settings
                  </h4>
                  
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label>SEO Title</Label>
                      <Input
                        value={formData.seo_title}
                        onChange={(e) => setFormData({ ...formData, seo_title: e.target.value })}
                        placeholder={formData.title || "Custom title for search results"}
                        maxLength={60}
                        className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300"
                      />
                      <p className="text-xs text-gray-500">
                        {formData.seo_title.length}/60 • Leave blank to use post title
                      </p>
                    </div>

                    <div className="space-y-2">
                      <Label>Meta Description</Label>
                      <Textarea
                        value={formData.seo_description}
                        onChange={(e) => setFormData({ ...formData, seo_description: e.target.value })}
                        placeholder="A compelling description for search results"
                        maxLength={160}
                        rows={2}
                        className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300"
                      />
                      <p className="text-xs text-gray-500">
                        {formData.seo_description.length}/160 • Leave blank to use excerpt
                      </p>
                    </div>

                    <div className="space-y-2">
                      <Label>Focus Keyword</Label>
                      <Input
                        value={formData.focus_keyword}
                        onChange={(e) => setFormData({ ...formData, focus_keyword: e.target.value })}
                        placeholder="e.g., salsa dancing tips"
                        className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300"
                      />
                      <p className="text-xs text-gray-500">
                        The main keyword you want this post to rank for
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-4 border-t flex-shrink-0">
              <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleSave}>Save Post</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {posts.length === 0 ? (
        <Card className="p-6 text-center text-gray-500 bg-white border-gray-200">
          <p>No blog posts yet. Create your first post!</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {posts.map((post) => (
            <Card key={post.id} className="p-3 bg-white border-gray-200">
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="font-medium text-gray-900 text-sm">{post.title}</h4>
                  <Badge variant={post.published ? "default" : "secondary"} className="text-xs">
                    {post.published ? "Published" : "Draft"}
                  </Badge>
                </div>
                <p className="text-xs text-gray-600 truncate">
                  /blog/{post.slug}
                </p>
                {post.excerpt && (
                  <p className="text-xs text-gray-500 line-clamp-1">
                    {post.excerpt}
                  </p>
                )}
                <div className="flex items-center gap-1 pt-1 border-t border-gray-100">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => togglePublish(post)}
                    className="h-7 px-2 text-xs"
                  >
                    {post.published ? <EyeOff className="w-3 h-3 mr-1" /> : <Eye className="w-3 h-3 mr-1" />}
                    {post.published ? "Unpublish" : "Publish"}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => openEditPost(post)} className="h-7 px-2 text-xs">
                    <Pencil className="w-3 h-3 mr-1" />
                    Edit
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-destructive">
                        <Trash2 className="w-3 h-3 mr-1" />
                        Delete
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete Post?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This will permanently delete "{post.title}". This action cannot be undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={() => handleDelete(post.id)}>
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
};
