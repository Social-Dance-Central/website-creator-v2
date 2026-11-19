/**
 * @file MediaUpload.tsx
 * @description The one image/video upload field for the editor sidebar (§3.4): the
 * shared ChromeDropBox (preview tile · filename / "Drop … or browse" · Replace/Remove)
 * with an Upload|URL segmented picker in FieldRow's action slot and an inline error.
 * Parameterized by `kind` ("image" | "video") — the only differences between the two
 * are the icon/preview, the accept/help/prompt copy, and the upload call (image also
 * fire-and-forgets `enqueueImageVariants`). `ImageUpload`/`VideoUpload` are thin
 * wrappers over this (the ergonomic call-site API); this file is the shared body they
 * previously duplicated. Chrome-only tokens.
 */

import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Image as ImageIcon, Film } from "lucide-react";
import { Input } from "@/components/ui/input";
import { uploadImage, uploadVideo, enqueueImageVariants, uploadErrorMessage } from "@/lib/media-upload";
import { logger } from "@/lib/logger";
import { FieldRow } from "./FieldRow";
import { ChromeSegmented } from "./ChromeSegmented";
import { ChromeDropBox } from "./ChromeDropBox";
import { PanelNote } from "@/components/editor/shared/PanelNote";

export type MediaKind = "image" | "video";

export interface MediaUploadProps {
  kind: MediaKind;
  value?: string;
  onChange: (url: string) => void;
  label?: string;
  pageId?: string;
}

interface KindConfig {
  defaultLabel: string;
  help: string;
  accept: string;
  errorFallback: string;
  logLabel: string;
}

const KIND: Record<MediaKind, KindConfig> = {
  image: {
    defaultLabel: "Image",
    help: "JPEG, PNG, WebP, GIF, SVG",
    accept: "image/jpeg,image/png,image/gif,image/webp,image/svg+xml",
    errorFallback: "We couldn't upload your image. Please try again.",
    logLabel: "Image upload failed",
  },
  video: {
    defaultLabel: "Video",
    help: "MP4, WebM — max 50 MB",
    accept: "video/mp4,video/webm",
    errorFallback: "We couldn't upload your video. Please try again.",
    logLabel: "Video upload failed",
  },
};

function filenameOf(url: string): string {
  try {
    const path = url.split("?")[0] ?? url;
    return decodeURIComponent(path.split("/").pop() || url);
  } catch {
    return url;
  }
}

export function MediaUpload({ kind, value, onChange, label, pageId }: MediaUploadProps) {
  const { t } = useTranslation("editor");
  const cfg = KIND[kind];
  const resolvedLabel = label ?? cfg.defaultLabel;
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [mode, setMode] = useState<"upload" | "url">("upload");
  const urlId = useId();

  const uploadFile = async (file: File) => {
    setIsUploading(true);
    setUploadError(null);
    try {
      const path = pageId ? `pages/${pageId}` : "uploads";
      if (kind === "image") {
        const result = await uploadImage(file, path);
        onChange(result.url);
        // Fire-and-forget: precompute resized variants for the new upload.
        void enqueueImageVariants([result.url]);
      } else {
        const result = await uploadVideo(file, path);
        onChange(result.url);
      }
    } catch (error) {
      // Surface a friendly reason (size/type/rate-limit) rather than failing silently.
      setUploadError(uploadErrorMessage(error, t(cfg.errorFallback)));
      logger.error(cfg.logLabel, { error });
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemove = () => { onChange(""); };

  const value_ = value ?? "";

  return (
    <FieldRow
      label={t(resolvedLabel)}
      help={t(cfg.help)}
      htmlFor={mode === "url" ? urlId : undefined}
      action={
        <ChromeSegmented
          ariaLabel={t("{{label}} source", { label: t(resolvedLabel) })}
          variant="pill"
          value={mode}
          onChange={setMode}
          options={[
            { value: "upload", label: t("Upload") },
            { value: "url", label: t("URL") },
          ]}
        />
      }
    >
      {mode === "url" ? (
        <Input
          id={urlId}
          type="url"
          value={value_}
          onChange={(e) => { onChange(e.target.value); }}
          placeholder="https://…"
        />
      ) : (
        <>
          <ChromeDropBox
            ariaLabel={t("Upload {{label}}", { label: t(resolvedLabel) })}
            prompt={kind === "image" ? t("Drop an image or") : t("Drop a video or")}
            touchPrompt={kind === "image" ? t("Tap to choose an image") : t("Tap to choose a video")}
            icon={kind === "image" ? ImageIcon : Film}
            fileName={value_ ? filenameOf(value_) : ""}
            preview={kind === "image" ? <img src={value_} alt="" className="size-full object-cover" /> : undefined}
            accept={cfg.accept}
            onFile={(file) => { void uploadFile(file); }}
            busy={isUploading}
            trailing={
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-[12.5px] font-semibold text-chrome-accent">{t("Replace")}</span>
                <button
                  type="button"
                  aria-label={t("Remove {{label}}", { label: t(resolvedLabel) })}
                  onClick={(e) => { e.stopPropagation(); handleRemove(); }}
                  className="text-[12.5px] text-chrome-ink-3 outline-none transition-colors hover:text-chrome-danger focus-visible:text-chrome-danger"
                >
                  {t("Remove")}
                </button>
              </span>
            }
          />
          {uploadError && (
            <PanelNote tone="danger" role="alert">
              {uploadError}
            </PanelNote>
          )}
        </>
      )}
    </FieldRow>
  );
}
