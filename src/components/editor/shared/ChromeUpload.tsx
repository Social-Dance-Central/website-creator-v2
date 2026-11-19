/**
 * @file ChromeUpload.tsx
 * @description A lower-level single-image upload primitive (control-set §3.4); for
 * most fields prefer ImageUpload/VideoUpload (thin wrappers over the shared
 * MediaUpload body). Two call sites remain, both hero media in ContentPanel (the
 * main and the mobile hero image). Upload mode is the shared ChromeDropBox with the
 * image thumbnail as its preview ("Drop an image or **browse**" while empty, or
 * "Tap to choose an image" on touch screens; the filename + `Replace` once set). An Upload | URL segmented rides the
 * label row (FieldRow `action`); URL mode swaps the box for a `--chrome-control-h`
 * (34px) text control at
 * the same width (a height change is fine, a control-type change is not). The
 * accept + size limit render once, as the `help` line. Chrome-only tokens.
 */

import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { ImageIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { FieldRow } from "./FieldRow";
import { ChromeSegmented } from "./ChromeSegmented";
import { ChromeDropBox } from "./ChromeDropBox";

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
  const urlId = useId();
  const [mode, setMode] = useState<"upload" | "url">("upload");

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
        <ChromeDropBox
          ariaLabel={t("Upload {{label}}", { label })}
          prompt={t("Drop an image or")}
          touchPrompt={t("Tap to choose an image")}
          icon={ImageIcon}
          fileName={value ? filenameOf(value) : ""}
          preview={<img src={value} alt="" className="size-full object-cover" />}
          accept={acceptAttr}
          onFile={onFile}
          busy={uploading}
        />
      )}
    </FieldRow>
  );
}
