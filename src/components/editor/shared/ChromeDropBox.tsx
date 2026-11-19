/**
 * @file ChromeDropBox.tsx
 * @description The one drop-or-browse file box of the editor sidebar (§3.4): a
 * `--chrome-control-h-lg` (44px) box with a 28px tile (the brand gradient behind an
 * icon while empty, the caller's preview once set), then "<prompt> **browse**" or
 * the file's name, then a spinner while busy or a trailing slot (default: an accent
 * `Replace`). The whole box is a drop target (1px `--chrome-accent` border +
 * `--chrome-accent-bg` fill on drag-over) and opens the picker on click, Enter or
 * Space. The native `<input type=file>` is `sr-only` — we NEVER render "Browse… No
 * file selected." The box is a `div role=button` so a trailing slot may hold its own
 * button (MediaUpload's Remove). Label, help line and Upload|URL picker stay with
 * the caller's FieldRow. Used by ChromeUpload, MediaUpload, the Downloads editor and
 * the ticket list import. Chrome-only tokens.
 */

import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ChromeDropBoxProps {
  /** Accessible name of the box ("Upload a file"). */
  ariaLabel: string;
  /** The empty-state words before the accent "browse" ("Drop a file or"). */
  prompt: string;
  /**
   * The empty-state words on touch screens, where nothing can be dropped
   * ("Tap to choose an image"). Defaults to "Tap to choose a file".
   */
  touchPrompt?: string;
  /** Icon on the gradient tile while empty (and on the plain tile once set, without a preview). */
  icon: LucideIcon;
  /** The current file's name; empty or unset = the empty state. */
  fileName?: string;
  /** Tile content once set (an image thumbnail). */
  preview?: ReactNode;
  /** `accept` attribute for the native input. */
  accept: string;
  /** A file was picked or dropped. */
  onFile: (file: File) => void;
  busy?: boolean;
  /** Right-hand slot once set; defaults to an accent "Replace". */
  trailing?: ReactNode;
}

export function ChromeDropBox({
  ariaLabel,
  prompt,
  touchPrompt,
  icon: Icon,
  fileName,
  preview,
  accept,
  onFile,
  busy,
  trailing,
}: ChromeDropBoxProps) {
  const { t } = useTranslation("editor");
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const set = Boolean(fileName);

  const pick = (files: FileList | null) => {
    const file = files?.[0];
    if (file) onFile(file);
  };

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        aria-label={ariaLabel}
        onClick={() => { inputRef.current?.click(); }}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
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
            // Empty: the brand mark (Emotion → Shine → Energy Blue) at reduced
            // opacity so the gradient tile reads as a soft affordance, not a
            // loud chip; once set, the preview (or the icon) sits on a plain tile.
            set ? "bg-chrome-open" : "chrome-mark opacity-80",
          )}
        >
          {set && preview ? preview : <Icon className={cn("size-3.5", set ? "text-chrome-ink-2" : "text-white")} aria-hidden />}
        </span>
        <span className="min-w-0 flex-1 truncate text-[13px] text-chrome-ink-2">
          {set ? fileName : (
            <>
              {/* Mouse: drop or browse. Touch (no drag-and-drop): one tap prompt. */}
              <span className="pointer-coarse:hidden">
                {prompt} <span className="font-medium text-chrome-accent">{t("browse")}</span>
              </span>
              <span className="hidden font-medium text-chrome-accent pointer-coarse:inline">
                {touchPrompt ?? t("Tap to choose a file")}
              </span>
            </>
          )}
        </span>
        {busy ? (
          <Loader2 className="size-4 shrink-0 animate-spin text-chrome-ink-3" aria-hidden />
        ) : set ? (
          trailing ?? <span className="shrink-0 text-[12.5px] font-semibold text-chrome-accent">{t("Replace")}</span>
        ) : null}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => { pick(e.target.files); e.target.value = ""; }}
      />
    </>
  );
}
