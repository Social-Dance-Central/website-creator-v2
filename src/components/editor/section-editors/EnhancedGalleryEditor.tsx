import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { GalleryImage } from "@/types";
import { GalleryUploadTile } from "./GalleryUploadTile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ColorField } from "@/components/editor/shared/ColorField";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { PanelDivision } from "@/components/editor/shared/PanelDivision";
import { VideoUpload } from "@/components/editor/shared/VideoUpload";
import { Plus, Trash2, ChevronUp, ChevronDown } from "lucide-react";

interface EnhancedGalleryEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  pageId?: string;
}

const normalizeImages = (raw: unknown): GalleryImage[] => {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) =>
    typeof item === "string" ? { url: item, altText: "", caption: "" } : (item as GalleryImage),
  );
};

export default function EnhancedGalleryEditor({ sectionId, content, onContentChange, pageId }: EnhancedGalleryEditorProps) {
  const { t } = useTranslation("editor");
  const [urlInput, setUrlInput] = useState("");

  const images = useMemo(() => normalizeImages(content.enhancedGalleryImages), [content.enhancedGalleryImages]);
  const [imagePage, setImagePage] = useState(0);
  const pageSize = 50;
  const currentImagePage = Math.min(imagePage, Math.max(0, Math.ceil(images.length / pageSize) - 1));
  const firstImage = currentImagePage * pageSize;
  const layout = typeof content.enhancedGalleryLayout === "string" ? content.enhancedGalleryLayout : "strip";
  const columns = typeof content.enhancedGalleryColumns === "number" ? content.enhancedGalleryColumns : 3;
  const gap = typeof content.enhancedGalleryGap === "string" ? content.enhancedGalleryGap : "normal";
  const hoverEffect = typeof content.enhancedGalleryHoverEffect === "string" ? content.enhancedGalleryHoverEffect : "zoom";
  const roundness = typeof content.enhancedGalleryRoundness === "string" ? content.enhancedGalleryRoundness : "md";
  const imageFit = typeof content.enhancedGalleryImageFit === "string" ? content.enhancedGalleryImageFit : "cover";
  const showCaptions = typeof content.enhancedGalleryShowCaptions === "boolean" ? content.enhancedGalleryShowCaptions : false;
  const borderEnabled = typeof content.enhancedGalleryBorderEnabled === "boolean" ? content.enhancedGalleryBorderEnabled : false;
  const borderColor = typeof content.enhancedGalleryBorderColor === "string" ? content.enhancedGalleryBorderColor : "#000000";
  const glowEnabled = typeof content.enhancedGalleryGlowEnabled === "boolean" ? content.enhancedGalleryGlowEnabled : false;
  const glowColor = typeof content.enhancedGalleryGlowColor === "string" ? content.enhancedGalleryGlowColor : "#6366f1";
  const overlayText = typeof content.enhancedGalleryOverlayText === "string" ? content.enhancedGalleryOverlayText : "";

  const showColumns = layout === "grid" || layout === "masonry";
  const isPortrait = imageFit === "portrait";

  const handleAddUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    onContentChange({ enhancedGalleryImages: [...images, { id: crypto.randomUUID(), url: trimmed, altText: "", caption: "" }] });
    setUrlInput("");
  };


  const handleRemove = (index: number) => {
    onContentChange({ enhancedGalleryImages: images.filter((_, i) => i !== index) });
  };

  const handleUpdateImage = (index: number, field: keyof GalleryImage, value: string) => {
    const updated = images.map((img, i) => (i === index ? { ...img, [field]: value } : img));
    onContentChange({ enhancedGalleryImages: updated });
  };

  const handleMove = (index: number, direction: "up" | "down") => {
    const newIndex = direction === "up" ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= images.length) return;
    const updated = [...images];
    const current = updated[index];
    const swap = updated[newIndex];
    if (!current || !swap) return;
    updated[index] = swap;
    updated[newIndex] = current;
    onContentChange({ enhancedGalleryImages: updated });
  };

  return (
    <div>
      <PanelDivision title={t("Gallery settings")} defaultOpen>
        <FieldRow label={t("Layout")}>
          <Select value={layout} onValueChange={(v) => { onContentChange({ enhancedGalleryLayout: v }); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="strip">{t("Strip")}</SelectItem>
              <SelectItem value="masonry">{t("Masonry")}</SelectItem>
              <SelectItem value="grid">{t("Grid")}</SelectItem>
              <SelectItem value="justified">{t("Justified")}</SelectItem>
            </SelectContent>
          </Select>
        </FieldRow>

        {showColumns && (
          <FieldRow label={t("Columns")}>
            <Select value={String(columns)} onValueChange={(v) => { onContentChange({ enhancedGalleryColumns: Number(v) }); }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="2">2</SelectItem>
                <SelectItem value="3">3</SelectItem>
                <SelectItem value="4">4</SelectItem>
                <SelectItem value="5">5</SelectItem>
              </SelectContent>
            </Select>
          </FieldRow>
        )}

        <FieldRow label={t("Gap")}>
          <Select value={gap} onValueChange={(v) => { onContentChange({ enhancedGalleryGap: v }); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="tight">{t("Tight")}</SelectItem>
              <SelectItem value="normal">{t("Normal")}</SelectItem>
              <SelectItem value="wide">{t("Wide")}</SelectItem>
            </SelectContent>
          </Select>
        </FieldRow>

        <FieldRow label={t("Image fit")}>
          <Select value={imageFit} onValueChange={(v) => { onContentChange({ enhancedGalleryImageFit: v }); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="cover">{t("Cover")}</SelectItem>
              <SelectItem value="contain">{t("Contain")}</SelectItem>
              <SelectItem value="portrait">{t("Portrait cards")}</SelectItem>
            </SelectContent>
          </Select>
        </FieldRow>

        <FieldRow label={t("Hover effect")}>
          <Select value={hoverEffect} onValueChange={(v) => { onContentChange({ enhancedGalleryHoverEffect: v }); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="zoom">{t("Zoom")}</SelectItem>
              <SelectItem value="lift">{t("Lift")}</SelectItem>
              <SelectItem value="glow">{t("Glow")}</SelectItem>
              <SelectItem value="overlay">{t("Overlay")}</SelectItem>
            </SelectContent>
          </Select>
        </FieldRow>

        {hoverEffect === "overlay" && (
          <FieldRow label={t("Overlay text")}>
            <Input
              value={overlayText}
              onChange={(e) => { onContentChange({ enhancedGalleryOverlayText: e.target.value }); }}
              placeholder={t("View Photo")}
            />
          </FieldRow>
        )}

        <FieldRow label={t("Roundness")}>
          <Select value={roundness} onValueChange={(v) => { onContentChange({ enhancedGalleryRoundness: v }); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t("None")}</SelectItem>
              <SelectItem value="sm">{t("Small")}</SelectItem>
              <SelectItem value="md">{t("Medium")}</SelectItem>
              <SelectItem value="lg">{t("Large")}</SelectItem>
              <SelectItem value="full">{t("Extra Large")}</SelectItem>
            </SelectContent>
          </Select>
        </FieldRow>

        <ChromeSwitchRow
          label={t("Show captions")}
          checked={showCaptions}
          onChange={(v) => { onContentChange({ enhancedGalleryShowCaptions: v }); }}
        />

        <div className="space-y-2">
          <ChromeSwitchRow
            label={t("Border")}
            checked={borderEnabled}
            onChange={(v) => { onContentChange({ enhancedGalleryBorderEnabled: v }); }}
          />
          {borderEnabled && (
            <ColorField
              value={borderColor}
              defaultValue="#000000"
              onChange={(v) => { onContentChange({ enhancedGalleryBorderColor: v }); }}
              size="md"
            />
          )}
        </div>

        <div className="space-y-2">
          <ChromeSwitchRow
            label={t("Glow")}
            checked={glowEnabled}
            onChange={(v) => { onContentChange({ enhancedGalleryGlowEnabled: v }); }}
          />
          {glowEnabled && (
            <ColorField
              value={glowColor}
              defaultValue="#6366f1"
              onChange={(v) => { onContentChange({ enhancedGalleryGlowColor: v }); }}
              size="md"
            />
          )}
        </div>
      </PanelDivision>

      <PanelDivision title={t("Images")} defaultOpen>
        {images.length > pageSize && (
          <div className="flex items-center justify-between gap-2 text-sm text-chrome-ink-2" aria-label={t("Gallery image pages")}>
            <Button type="button" variant="outline" size="sm" disabled={currentImagePage === 0} onClick={() => { setImagePage(currentImagePage - 1); }}>{t("Previous")}</Button>
            <span>{String(firstImage + 1)}–{String(Math.min(firstImage + pageSize, images.length))} {t("of")} {String(images.length)}</span>
            <Button type="button" variant="outline" size="sm" disabled={firstImage + pageSize >= images.length} onClick={() => { setImagePage(currentImagePage + 1); }}>{t("Next")}</Button>
          </div>
        )}
        {images.slice(firstImage, firstImage + pageSize).map((image, offset) => {
          const index = firstImage + offset;
          return (
          <div key={`${image.url}-${String(index)}`} className="border border-chrome-line rounded-lg p-3 space-y-2 bg-chrome-surface">
            <div className="flex items-start gap-2">
              {image.url && (
                <img loading="lazy" decoding="async" src={image.url} alt={image.altText ?? t("Gallery {{n}}", { n: index + 1 })} className="w-14 h-14 object-cover rounded flex-shrink-0" />
              )}
              <div className="flex flex-col gap-1 flex-shrink-0">
                <Button variant="ghost" size="icon" onClick={() => { handleMove(index, "up"); }} disabled={index === 0} className="h-6 w-6">
                  <ChevronUp className="h-3 w-3" />
                </Button>
                <Button variant="ghost" size="icon" onClick={() => { handleMove(index, "down"); }} disabled={index === images.length - 1} className="h-6 w-6">
                  <ChevronDown className="h-3 w-3" />
                </Button>
              </div>
              <div className="flex-1 space-y-1 min-w-0">
                <Input value={image.url} onChange={(e) => { handleUpdateImage(index, "url", e.target.value); }} placeholder={t("Image URL")} className="text-sm h-7" />
                <Input value={image.altText ?? ""} onChange={(e) => { handleUpdateImage(index, "altText", e.target.value); }} placeholder={t("Alt text")} className="text-sm h-7" />
                <Input value={image.caption ?? ""} onChange={(e) => { handleUpdateImage(index, "caption", e.target.value); }} placeholder={isPortrait ? t("Name (optional)") : t("Caption")} className="text-sm h-7" />
              </div>
              <Button variant="ghost" size="icon" onClick={() => { handleRemove(index); }} className="text-chrome-danger hover:text-chrome-danger flex-shrink-0">
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <Textarea value={image.description ?? ""} onChange={(e) => { handleUpdateImage(index, "description", e.target.value); }} placeholder={t("Description (optional)")} className="text-sm min-h-14" rows={2} />
            {isPortrait && (
              <VideoUpload
                value={image.videoUrl ?? ""}
                onChange={(url) => { handleUpdateImage(index, "videoUrl", url); }}
                label={t("Hover video (optional)")}
                pageId={pageId}
              />
            )}
          </div>
        ); })}

        <div className="flex gap-2">
          <Input
            value={urlInput}
            onChange={(e) => { setUrlInput(e.target.value); }}
            onKeyDown={(e) => { if (e.key === "Enter") handleAddUrl(); }}
            placeholder="https://example.com/image.jpg"
            className="text-sm"
          />
          <Button onClick={handleAddUrl} size="sm" variant="outline">
            <Plus className="h-4 w-4" />
          </Button>
        </div>

        <GalleryUploadTile
          key={`${pageId ?? "uploads"}/${sectionId}`}
          pageId={pageId}
          existing={images}
          apply={(next) => { onContentChange({ enhancedGalleryImages: next }); }}
          logLabel="Enhanced gallery image upload failed"
          idleLabel={t("Upload images")}
        />
      </PanelDivision>
    </div>
  );
}
