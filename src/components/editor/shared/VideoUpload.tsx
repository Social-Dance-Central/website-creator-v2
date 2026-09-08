import { useId, useRef, useState } from "react";
import { Film, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { uploadVideo, uploadErrorMessage } from "@/lib/media-upload";
import { logger } from "@/lib/logger";
import { FieldRow } from "./FieldRow";
import { ChromeSegmented } from "./ChromeSegmented";

interface VideoUploadProps {
  value?: string;
  onChange: (url: string) => void;
  label?: string;
  pageId?: string;
}

function filenameOf(url: string): string {
  try {
    const path = url.split("?")[0] ?? url;
    return decodeURIComponent(path.split("/").pop() || url);
  } catch {
    return url;
  }
}

export function VideoUpload({ value, onChange, label = "Video", pageId }: VideoUploadProps) {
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
      const result = await uploadVideo(file, path);
      onChange(result.url);
    } catch (error) {
      // Surface a friendly reason (size/type/rate-limit) rather than failing silently.
      setUploadError(uploadErrorMessage(error, "We couldn't upload your video. Please try again."));
      logger.error("Video upload failed", { error });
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
      label={label}
      help="MP4, WebM — max 50 MB"
      htmlFor={mode === "url" ? urlId : undefined}
      action={
        <ChromeSegmented
          ariaLabel={`${label} source`}
          variant="pill"
          value={mode}
          onChange={setMode}
          options={[
            { value: "upload", label: "Upload" },
            { value: "url", label: "URL" },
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
            aria-label={`Upload ${label}`}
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
              <Film className={cn("size-3.5", value_ ? "text-chrome-ink-2" : "text-white")} aria-hidden />
            </span>
            <span className="min-w-0 flex-1 truncate text-[13px] text-chrome-ink-2">
              {value_ ? (
                filenameOf(value_)
              ) : (
                <>Drop a video or <span className="font-medium text-chrome-accent">browse</span></>
              )}
            </span>
            {isUploading ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-chrome-ink-3" aria-hidden />
            ) : value_ ? (
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-[12.5px] font-semibold text-chrome-accent">Replace</span>
                <button
                  type="button"
                  aria-label={`Remove ${label}`}
                  onClick={(e) => { e.stopPropagation(); handleRemove(); }}
                  className="text-[12.5px] text-chrome-ink-3 outline-none transition-colors hover:text-chrome-danger focus-visible:text-chrome-danger"
                >
                  Remove
                </button>
              </span>
            ) : null}
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="video/mp4,video/webm"
            className="sr-only"
            aria-hidden
            tabIndex={-1}
            onChange={handleFileInputChange}
          />
          {uploadError && (
            <p role="alert" className="text-[11px] text-chrome-danger">
              {uploadError}
            </p>
          )}
        </>
      )}
    </FieldRow>
  );
}
