import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

interface BlogSectionEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function BlogSectionEditor({ content, onContentChange }: BlogSectionEditorProps) {
  const blogLayout = typeof content.blogLayout === "string" ? content.blogLayout : "grid";
  const title = typeof content.title === "string" ? content.title : "";
  const postCount = typeof content.postCount === "number" ? content.postCount : 6;
  const showViewAll = typeof content.showViewAll === "boolean" ? content.showViewAll : true;

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-muted/50 border border-border p-4 text-sm text-muted-foreground">
        Blog posts are managed in the <strong className="text-foreground">Blog tab</strong>. Use this section to configure how posts are displayed on the page.
      </div>

      <div className="space-y-2">
        <Label htmlFor="blog-title">Section Title</Label>
        <Input
          id="blog-title"
          value={title}
          onChange={(e) => { onContentChange({ title: e.target.value }); }}
          placeholder="e.g. Latest News"
        />
      </div>

      <div className="space-y-2">
        <Label>Display Mode</Label>
        <Select
          value={blogLayout}
          onValueChange={(v) => {
            onContentChange({ blogLayout: v });
          }}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="grid">Grid (3 columns)</SelectItem>
            <SelectItem value="list">List (full width)</SelectItem>
            <SelectItem value="featured">Featured (1 large + 2 small)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="blog-post-count">Number of Posts to Show</Label>
        <Input
          id="blog-post-count"
          type="number"
          min={1}
          max={50}
          value={String(postCount)}
          onChange={(e) => {
            const n = parseInt(e.target.value, 10);
            if (!isNaN(n) && n >= 1) {
              onContentChange({ postCount: n });
            }
          }}
        />
      </div>

      <div className="flex items-center justify-between">
        <Label htmlFor="blog-show-view-all">Show "View All" Link</Label>
        <Switch
          id="blog-show-view-all"
          checked={showViewAll}
          onCheckedChange={(checked) => { onContentChange({ showViewAll: checked }); }}
        />
      </div>
    </div>
  );
}
