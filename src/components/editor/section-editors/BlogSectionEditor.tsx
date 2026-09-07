import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { FieldRow } from "@/components/editor/shared/FieldRow";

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
      <div className="rounded-lg bg-chrome-surface-2 border border-chrome-line p-4 text-sm text-chrome-ink-3">
        Blog posts are managed in the <strong className="text-chrome-ink">Blog tab</strong>. Use this section to configure how posts are displayed on the page.
      </div>

      <FieldRow label="Section Title">
        <Input
          value={title}
          onChange={(e) => { onContentChange({ title: e.target.value }); }}
          placeholder="e.g. Latest News"
        />
      </FieldRow>

      <FieldRow label="Display Mode">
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
      </FieldRow>

      <FieldRow label="Number of Posts to Show">
        <Input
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
      </FieldRow>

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
