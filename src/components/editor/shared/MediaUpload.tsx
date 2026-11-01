/**
 * @file MediaUpload.tsx
 * @description The one image/video upload field for the editor sidebar (§3.4): a 44px
 * drop box (preview tile · filename / "Drop … or browse" · Replace/Remove) with an
 * Upload|URL segmented picker in FieldRow's action slot, inline error, and drag-drop.
 * Parameterized by `kind` ("image" | "video") — the only differences between the two
 * are the icon/preview, the accept/help copy, and the upload call (image also
 * fire-and-forgets `enqueueImageVariants`). `ImageUpload`/`VideoUpload` are thin
 * wrappers over this (the ergonomic call-site API); this file is the shared body they
 * previously duplicated. Chrome-only tokens.
 */

import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Image as ImageIcon, Film, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { uploadImage, uploadVideo, enqueueImageVariants, uploadErrorMessage } from "@/lib/media-upload";
import { logger } from "@/lib/logger";
import { FieldRow } from "./FieldRow";
import { ChromeSegmented } from "./ChromeSegmented";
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
  dropPrompt: string;
  errorFallback: string;
  logLabel: string;
}

const KIND: Record<MediaKind, KindConfig> = {
  image: {
    defaultLabel: "Image",
    help: "JPEG, PNG, WebP, GIF, SVG",
    accept: "image/jpeg,image/png,image/gif,image/webp,image/svg+xml",
    dropPrompt: "Drop an image or ",
    errorFallback: "We couldn't upload your image. Please try again.",
    logLabel: "Image upload failed",
  },
  video: {
    defaultLabel: "Video",
    help: "MP4, WebM — max 50 MB",
    accept: "video/mp4,video/webm",
    dropPrompt: "Drop a video or ",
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
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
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

  const pick = (files: FileList | null) => {
    const file = files?.[0];
    if (file) void uploadFile(file);
  };

  const handleFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    pick(event.target.files);
    event.target.value = "";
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
          <div
            role="button"
            tabIndex={0}
            aria-label={t("Upload {{label}}", { label: t(resolvedLabel) })}
            onClick={() => { inputRef.current?.click(); }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => { setDragOver(false); }}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); pick(e.dataTransfer.files); }}
            className={cn(
              "flex h-[var(--chrome-control-h-lg)] w-full cursor-pointer items-center gap-2.5 rounded-[var(--chrome-control-r)] border px-[var(--chrome-control-px)] text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-chrome-ring",
              dragOver
                ? "border-chrome-accent bg-chrome-accent-bg"
                : "border-chrome-line hover:border-chrome-line-strong",
            )}
          >
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-[5px]",
                value_ ? "bg-chrome-open" : "chrome-mark opacity-80",
              )}
            >
              {kind === "image" ? (
                value_ ? (
                  <img src={value_} alt="" className="size-full object-cover" />
                ) : (
                  <ImageIcon className="size-3.5 text-white" aria-hidden />
                )
              ) : (
                <Film className={cn("size-3.5", value_ ? "text-chrome-ink-2" : "text-white")} aria-hidden />
              )}
            </span>
            <span className="min-w-0 flex-1 truncate text-[13px] text-chrome-ink-2">
              {value_ ? (
                filenameOf(value_)
              ) : (
                <>{t(cfg.dropPrompt)}<span className="font-medium text-chrome-accent">{t("browse")}</span></>
              )}
            </span>
            {isUploading ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-chrome-ink-3" aria-hidden />
            ) : value_ ? (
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
            ) : null}
          </div>
          <input
            ref={inputRef}
            type="file"
            accept={cfg.accept}
            className="sr-only"
            aria-hidden
            tabIndex={-1}
            onChange={handleFileInputChange}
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
