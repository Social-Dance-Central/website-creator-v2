import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface BlogSectionEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function BlogSectionEditor({ content, onContentChange }: BlogSectionEditorProps) {
  const blogLayout = typeof content.blogLayout === "string" ? content.blogLayout : "grid";

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-muted/50 border border-border p-4 text-sm text-muted-foreground">
        Blog posts are managed in the <strong className="text-foreground">Blog tab</strong>. Use this section to configure how posts are displayed on the page.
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
    </div>
  );
}
