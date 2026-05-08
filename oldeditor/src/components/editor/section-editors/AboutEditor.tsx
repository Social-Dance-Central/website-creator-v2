import { Label } from "@/components/ui/label";
import { RichTextEditor } from "@/components/editor/RichTextEditor";

interface AboutEditorProps {
  content?: string;
  onChange: (content: string) => void;
  /** Page ID for storage path organization */
  pageId?: string;
  themeTextColor?: string;
  themeBackground?: string;
  themeCardBackground?: string;
}

export const AboutEditor = ({ content = "", onChange, pageId, themeTextColor, themeBackground, themeCardBackground }: AboutEditorProps) => {
  return (
    <div className="space-y-2">
      <Label>About Content</Label>
      <RichTextEditor
        content={content}
        onChange={onChange}
        placeholder="Tell your story..."
        pageId={pageId}
        themeTextColor={themeTextColor}
        themeBackground={themeBackground}
        themeCardBackground={themeCardBackground}
      />
    </div>
  );
};
