import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Section } from "@/types/page";

interface BlogSectionEditorProps {
  section: Section;
  onChange: (section: Section) => void;
}

export const BlogSectionEditor = ({ section, onChange }: BlogSectionEditorProps) => {
  const updateContent = (field: string, value: unknown) => {
    onChange({
      ...section,
      content: {
        ...section.content,
        [field]: value,
      },
    });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Section Title</Label>
        <Input
          value={section.content?.title || ""}
          onChange={(e) => updateContent("title", e.target.value)}
          placeholder="Latest Posts"
          className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300"
        />
      </div>

      <div className="space-y-2">
        <Label>Layout</Label>
        <Select
          value={section.content?.blogLayout || "grid"}
          onValueChange={(value) => updateContent("blogLayout", value)}
        >
          <SelectTrigger className="bg-white text-gray-900 border-gray-300">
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
        <Label>Number of Posts to Show</Label>
        <Input
          type="number"
          min={1}
          max={12}
          value={section.content?.postCount || 6}
          onChange={(e) => updateContent("postCount", parseInt(e.target.value) || 6)}
          className="bg-white text-gray-900 border-gray-300"
        />
      </div>

      <div className="space-y-2">
        <Label>Show "View All" Button</Label>
        <Select
          value={section.content?.showViewAll ? "yes" : "no"}
          onValueChange={(value) => updateContent("showViewAll", value === "yes")}
        >
          <SelectTrigger className="bg-white text-gray-900 border-gray-300">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="yes">Yes</SelectItem>
            <SelectItem value="no">No</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
};
