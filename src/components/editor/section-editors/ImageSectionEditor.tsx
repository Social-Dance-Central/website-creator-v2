import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { normalizeActionType } from "@/schemas/button";

interface ImageSectionEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  sections?: { id: string; label: string }[];
}

// Sentinel for the "no link" option (an empty Select value isn't allowed).
const NO_LINK = "none";

export default function ImageSectionEditor({ sectionId, content, onContentChange, sections }: ImageSectionEditorProps) {
  const str = (key: string): string => {
    const val = content[key];
    return typeof val === "string" ? val : "";
  };

  // Normalize on read so a legacy stored "scroll" resolves to the canonical
  // "scroll-to-section" and stays selected. The editor writes the canonical token.
  const linkType = normalizeActionType(str("linkType")) ?? NO_LINK;

  const handleLinkTypeChange = (value: string | null) => {
    if (value === NO_LINK || value === null) {
      onContentChange({ linkType: undefined, linkTarget: undefined });
      return;
    }
    onContentChange({ linkType: value });
  };

  return (
    <div className="space-y-4">
      <ImageUpload
        label="Image"
        value={str("image")}
        onChange={(url) => { onContentChange({ image: url }); }}
        pageId={sectionId}
      />

      <div className="space-y-2">
        <Label>Caption (optional)</Label>
        <Input
          value={str("caption")}
          onChange={(e) => { onContentChange({ caption: e.target.value }); }}
          placeholder="Add a caption..."
        />
      </div>

      <div className="space-y-2">
        <Label>Alt Text</Label>
        <Input
          value={str("altText")}
          onChange={(e) => { onContentChange({ altText: e.target.value }); }}
          placeholder="Describe the image for accessibility..."
        />
      </div>

      <div className="space-y-2">
        <Label>Link on Click (optional)</Label>
        <Select value={linkType} onValueChange={handleLinkTypeChange}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_LINK}>No link</SelectItem>
            <SelectItem value="url">Open URL</SelectItem>
            <SelectItem value="whatsapp">WhatsApp</SelectItem>
            <SelectItem value="scroll-to-section">Scroll to Section</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {linkType !== NO_LINK && (
        <div className="space-y-2">
          <Label htmlFor="imageLinkTarget">
            {linkType === "url" ? "Target URL" : linkType === "whatsapp" ? "WhatsApp Number" : "Section"}
          </Label>
          {linkType === "scroll-to-section" && sections && sections.length > 0 ? (
            <Select
              value={str("linkTarget")}
              onValueChange={(v) => { onContentChange({ linkTarget: v }); }}
            >
              <SelectTrigger id="imageLinkTarget">
                <SelectValue placeholder="Select a section">
                  {(v) => {
                    // base-ui renders the raw value (the section UUID) by default;
                    // resolve it to the section's label instead.
                    const target = sections.find((s) => s.id === v);
                    return target ? target.label : "Select a section";
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {sections.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <>
              <Input
                id="imageLinkTarget"
                value={str("linkTarget")}
                onChange={(e) => { onContentChange({ linkTarget: e.target.value }); }}
                placeholder={linkType === "url" ? "https://example.com or /page-slug" : linkType === "whatsapp" ? "+1234567890" : "section-id"}
              />
              {linkType === "whatsapp" && (
                <p className="text-xs text-muted-foreground">Include country code</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
