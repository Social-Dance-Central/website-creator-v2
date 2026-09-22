/**
 * @file ChromeUpload.tsx
 * @description A lower-level single-image upload primitive (control-set §3.4); for
 * most fields prefer ImageUpload/VideoUpload (thin wrappers over the shared
 * MediaUpload body). Two call sites remain, both hero media in ContentPanel (the
 * main and the mobile hero image). A `--chrome-control-h-lg` (44px) box
 * with a 28px preview tile then either "Drop an image or **browse**" (empty) or the
 * filename + a `Replace` accent button (set). The whole box is a drop target
 * (1px `--chrome-accent` border + `--chrome-accent-bg` fill on drag-over). The
 * native `<input type=file>` is `sr-only` and triggered by the visible box's click
 * — we NEVER render "Browse… No file selected." An Upload | URL segmented rides the
 * label row (FieldRow `action`); URL mode swaps the box for a `--chrome-control-h`
 * (34px) text control at
 * the same width (a height change is fine, a control-type change is not). The
 * accept + size limit render once, as the `help` line. Chrome-only tokens.
 */

import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ImageIcon, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { FieldRow } from "./FieldRow";
import { ChromeSegmented } from "./ChromeSegmented";

export interface ChromeUploadProps {
  label: string;
  /** The current image URL ("" when unset). Shared by both modes. */
  value: string;
  /** A file was picked/dropped (upload mode). */
  onFile: (file: File) => void;
  /** The URL text changed (url mode). */
  onUrlChange: (url: string) => void;
  /** Single help line — accept list + size limit merge here, once per field. */
  help?: string;
  /** `accept` attribute for the native input. */
  acceptAttr?: string;
  uploading?: boolean;
}

function filenameOf(url: string): string {
  try {
    const path = url.split("?")[0] ?? url;
    return decodeURIComponent(path.split("/").pop() || url);
  } catch {
    return url;
  }
}

export function ChromeUpload({
  label,
  value,
  onFile,
  onUrlChange,
  help,
  acceptAttr = "image/*",
  uploading,
}: ChromeUploadProps) {
  const { t } = useTranslation("editor");
  const inputRef = useRef<HTMLInputElement>(null);
  const urlId = useId();
  const [mode, setMode] = useState<"upload" | "url">("upload");
  const [dragOver, setDragOver] = useState(false);

  const pick = (files: FileList | null) => {
    const file = files?.[0];
    if (file) onFile(file);
  };

  return (
    <FieldRow
      label={label}
      help={help}
      htmlFor={mode === "url" ? urlId : undefined}
      action={
        <ChromeSegmented
          ariaLabel={t("{{label}} source", { label })}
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
          value={value}
          onChange={(e) => { onUrlChange(e.target.value); }}
          placeholder="https://…"
        />
      ) : (
        <>
          <button
            type="button"
            aria-label={t("Upload {{label}}", { label })}
            onClick={() => { inputRef.current?.click(); }}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => { setDragOver(false); }}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); pick(e.dataTransfer.files); }}
            className={cn(
              "flex h-[var(--chrome-control-h-lg)] w-full items-center gap-2.5 rounded-[var(--chrome-control-r)] border px-[var(--chrome-control-px)] text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-chrome-ring",
              dragOver
                ? "border-chrome-accent bg-chrome-accent-bg"
                : "border-chrome-line hover:border-chrome-line-strong",
            )}
          >
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-[5px]",
                // Empty: the brand mark (Emotion → Shine → Energy Blue) at reduced
                // opacity so the gradient tile reads as a soft affordance, not a
                // loud chip; once set, the thumbnail fills it.
                value ? "bg-chrome-open" : "chrome-mark opacity-80",
              )}
            >
              {value ? (
                <img src={value} alt="" className="size-full object-cover" />
              ) : (
                <ImageIcon className="size-3.5 text-white" aria-hidden />
              )}
            </span>
            <span className="min-w-0 flex-1 truncate text-[13px] text-chrome-ink-2">
              {value ? (
                filenameOf(value)
              ) : (
                <>{t("Drop an image or")} <span className="font-medium text-chrome-accent">{t("browse")}</span></>
              )}
            </span>
            {uploading ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-chrome-ink-3" aria-hidden />
            ) : value ? (
              <span className="shrink-0 text-[12.5px] font-semibold text-chrome-accent">{t("Replace")}</span>
            ) : null}
          </button>
          <input
            ref={inputRef}
            type="file"
            accept={acceptAttr}
            className="sr-only"
            aria-hidden
            tabIndex={-1}
            onChange={(e) => { pick(e.target.files); e.target.value = ""; }}
          />
        </>
      )}
    </FieldRow>
  );
}
