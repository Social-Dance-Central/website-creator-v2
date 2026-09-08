/**
 * @file GalleryUploadTile.tsx
 * @description The shared multi-file image upload control for the two gallery editors
 * (GallerySection + EnhancedGallery). Extracted from a near-verbatim tile + async upload
 * loop that lived in both. Owns its own progress state; uploads each file in order,
 * keeps whatever succeeded if a later one fails (partial batch), fire-and-forgets the
 * resized-variant precompute, and reports via toast. The two call sites differ only in
 * the idle label, the log label, and which content key the result is written back to
 * (`apply`). Chrome-only; delegates the actual store write to the caller.
 */

import { useState } from "react";
import { Upload, Loader2 } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { uploadImage, enqueueImageVariants, uploadErrorMessage } from "@/lib/media-upload";
import { logger } from "@/lib/logger";
import { toast } from "sonner";
import { pluralize } from "@/lib/editor/format";
import type { GalleryImage } from "@/types";

export interface GalleryUploadTileProps {
  /** Page id → upload path prefix (`pages/<id>`), or "uploads" when absent. */
  pageId?: string;
  /** The current images; new uploads are appended and handed back via `apply`. */
  existing: GalleryImage[];
  /** Write the merged image list back to the section content. */
  apply: (next: GalleryImage[]) => void;
  /** logger.error label for a failed upload (per section type). */
  logLabel: string;
  /** Idle button text, e.g. "Choose files" / "Upload images". */
  idleLabel: string;
}

export function GalleryUploadTile({ pageId, existing, apply, logLabel, idleLabel }: GalleryUploadTileProps) {
  const [upload, setUpload] = useState<{ done: number; total: number } | null>(null);
  const isUploading = upload !== null;

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    const arr = Array.from(files);
    setUpload({ done: 0, total: arr.length });
    const path = pageId ? `pages/${pageId}` : "uploads";
    const newImages: GalleryImage[] = [];
    let failure: string | null = null;
    try {
      for (let i = 0; i < arr.length; i++) {
        const file = arr[i];
        if (!file) continue;
        try {
          const result = await uploadImage(file, path);
          newImages.push({ url: result.url, altText: "", caption: "" });
          setUpload({ done: i + 1, total: arr.length });
        } catch (error) {
          failure = uploadErrorMessage(error);
          logger.error(logLabel, { error });
          break;
        }
      }
    } finally {
      // Keep any images that did upload, even if a later one failed (e.g. a
      // rate limit partway through a large batch).
      if (newImages.length > 0) {
        apply([...existing, ...newImages]);
        // Fire-and-forget: precompute resized variants for the new uploads.
        // Does not block or alter the upload progress bar.
        void enqueueImageVariants(newImages.map((img) => img.url));
      }
      if (failure) {
        toast.error(failure);
      } else if (newImages.length > 0) {
        toast.success(`Uploaded ${pluralize(newImages.length, "image")}`);
      }
      setUpload(null);
      event.target.value = "";
    }
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    void handleFileUpload(e);
  };

  return (
    <label className="cursor-pointer">
      <div className="flex items-center gap-2 px-3 py-2 border border-chrome-line rounded-md text-sm hover:bg-chrome-surface-3 transition-colors">
        {upload ? (
          <div className="flex-1 space-y-1.5">
            <div className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Uploading {String(Math.min(upload.done + 1, upload.total))} of {String(upload.total)}…</span>
            </div>
            <Progress value={(upload.done / upload.total) * 100} />
          </div>
        ) : (
          <>
            <Upload className="h-4 w-4" />
            <span>{idleLabel}</span>
          </>
        )}
      </div>
      <input
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
        multiple
        onChange={onFileChange}
        disabled={isUploading}
        className="sr-only"
      />
    </label>
  );
}
