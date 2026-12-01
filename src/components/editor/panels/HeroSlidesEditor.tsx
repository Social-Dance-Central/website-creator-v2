/**
 * @file HeroSlidesEditor.tsx
 * @description Hero media → "Image carousel": add / remove / reorder the posters
 * (`page.hero_slides`) through the shared ChromeItemList control. Each row has the
 * poster's description (its alt text) and its image upload.
 *
 * Writes go through `updatePage` (one undoable Y.Doc transaction each). An upload
 * finishes asynchronously, so it patches the LIVE slide list by slide id — never the
 * render's snapshot — and a slide removed meanwhile is simply not brought back.
 */

import { useState } from "react";
import { toast } from "sonner";
import { ImageIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { ChromeUpload } from "@/components/editor/shared/ChromeUpload";
import { InlineTitleInput } from "@/components/editor/shared/InlineTitleInput";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import type { HeroSlide, Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface HeroSlidesEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
}

export function HeroSlidesEditor({ page, storeApi }: HeroSlidesEditorProps) {
  const { t } = useTranslation("editor");
  const slides: HeroSlide[] = page.hero_slides ?? [];
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const liveSlides = (): HeroSlide[] => storeApi.getState().page?.hero_slides ?? slides;
  const save = (next: HeroSlide[]) => {
    storeApi.getState().updatePage({ hero_slides: next });
  };
  const patch = (id: string, changes: Partial<HeroSlide>) => {
    save(liveSlides().map((slide) => (slide.id === id ? { ...slide, ...changes } : slide)));
  };

  const add = () => {
    save([...liveSlides(), { id: crypto.randomUUID(), image: "" }]);
  };
  const remove = (id: string) => {
    save(liveSlides().filter((slide) => slide.id !== id));
  };
  const reorder = (from: number, to: number) => {
    const next = [...liveSlides()];
    const [moved] = next.splice(from, 1);
    if (moved) next.splice(to, 0, moved);
    save(next);
  };

  const upload = async (id: string, file: File) => {
    setUploadingId(id);
    try {
      const { uploadImage, enqueueImageVariants } = await import("@/lib/media-upload");
      const result = await uploadImage(file, page.id);
      patch(id, { image: result.url });
      void enqueueImageVariants([result.url]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Failed to upload image"));
    } finally {
      setUploadingId(null);
    }
  };

  return (
    <div className="space-y-2">
      <PanelNote>
        {t("The images change every few seconds behind the hero's logo, title and buttons. The hero spans the full width and takes the first image's height, so a poster shows whole; hide the title and tagline in Main hero section if the images already carry them.")}
      </PanelNote>
      <ChromeItemList
        items={slides}
        getKey={(slide) => slide.id}
        onReorder={reorder}
        onAdd={add}
        addLabel={t("Add image")}
        emptyLabel={t("No images yet")}
        renderItem={(slide, index) => ({
          icon: <ImageIcon />,
          label: slide.alt?.trim() || t("Image {{n}}", { n: index + 1 }),
          onDelete: () => { remove(slide.id); },
          name: (
            <InlineTitleInput
              value={slide.alt ?? ""}
              onChange={(e) => { patch(slide.id, { alt: e.target.value }); }}
              placeholder={t("Describe the image (e.g. SideQuest, 28–30 May, Cologne)")}
              aria-label={t("Image {{n}} description", { n: index + 1 })}
            />
          ),
          control: (
            <ChromeUpload
              label={t("Image {{n}} file", { n: index + 1 })}
              value={slide.image}
              onFile={(file) => { void upload(slide.id, file); }}
              onUrlChange={(url) => { patch(slide.id, { image: url }); }}
              help={t("JPEG, PNG, WebP, GIF or SVG · up to 5 MB")}
              uploading={uploadingId === slide.id}
            />
          ),
        })}
      />
    </div>
  );
}
