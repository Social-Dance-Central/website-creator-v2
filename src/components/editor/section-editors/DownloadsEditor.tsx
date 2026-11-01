import { useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { DownloadFile } from "@/types";
import { Input } from "@/components/ui/input";
import { InlineTitleInput } from "@/components/editor/shared/InlineTitleInput";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import { Plus, Loader2, FileText } from "lucide-react";
import { uploadFile, uploadErrorMessage, ALLOWED_FILE_TYPES } from "@/lib/media-upload";
import { logger } from "@/lib/logger";
import { PanelNote } from "@/components/editor/shared/PanelNote";

// Derived from the client's ALLOWED_FILE_TYPES (src/lib/media-upload.ts) so the
// picker filter never drifts from what uploadFile() actually accepts — e.g.
// .heic/.tiff would otherwise pass the picker but be rejected at upload. The
// server-side presign allow-list (server/web/routes/media.ts) is kept in
// parity with this set (minus svg, which routes through a separate sanitized
// endpoint) by src/lib/__tests__/upload-allowlist-parity.test.ts.
const FILE_UPLOAD_ACCEPT = Array.from(ALLOWED_FILE_TYPES).join(",");

interface DownloadsEditorProps {
  sectionId: string;
  pageId?: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i] ?? "B"}`;
}

export default function DownloadsEditor({ pageId, content, onContentChange }: DownloadsEditorProps) {
  const { t } = useTranslation("editor");
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [addMode, setAddMode] = useState<"upload" | "url">("upload");
  const [urlInput, setUrlInput] = useState("");
  const [urlName, setUrlName] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const files: DownloadFile[] = Array.isArray(content.files) ? (content.files as DownloadFile[]) : [];

  const save = (updated: DownloadFile[]) => { onContentChange({ files: updated }); };

  const uploadPicked = async (file: File) => {
    setIsUploading(true);
    setUploadError(null);
    try {
      // Scope the upload to the PAGE (never the section) so it passes
      // user_can_edit_page; without a page id the shared guard rejects it.
      const path = pageId ? `pages/${pageId}/downloads` : "downloads";
      const result = await uploadFile(file, path);
      save([...files, {
        id: crypto.randomUUID(),
        name: file.name,
        url: result.url,
        fileName: file.name,
        fileSize: file.size,
        fileType: file.type,
        description: "",
      }]);
    } catch (error) {
      // Surface a friendly reason (size/type/rate-limit) rather than failing silently.
      setUploadError(uploadErrorMessage(error, t("We couldn't upload your file. Please try again.")));
      logger.error("File upload failed", { error });
    } finally {
      setIsUploading(false);
    }
  };

  const handleUrlAdd = () => {
    const url = urlInput.trim();
    if (!url) return;
    const name = urlName.trim() || (url.split("/").pop() ?? "File");
    save([...files, { id: crypto.randomUUID(), name, url, fileName: name, fileSize: 0, fileType: "", description: "" }]);
    setUrlInput("");
    setUrlName("");
  };

  const updateFile = (index: number, updates: Partial<DownloadFile>) => {
    const updated = files.map((f, i) => (i === index ? { ...f, ...updates } : f));
    save(updated);
  };

  const removeFile = (index: number) => { save(files.filter((_, i) => i !== index)); };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <PanelFieldLabel>{t("Downloadable files")}</PanelFieldLabel>
        <ChromeItemList
          items={files}
          getKey={(_, i) => String(i)}
          reorderable={false}
          onAdd={() => { /* files are appended via the upload/URL picker below */ }}
          canAdd={false}
          emptyLabel={t("No files added yet.")}
          renderItem={(file, index) => ({
            icon: <FileText />,
            label: file.fileName || file.name || t("File {{n}}", { n: index + 1 }),
            onDelete: () => { removeFile(index); },
            name: (
              <InlineTitleInput
                value={file.name}
                onChange={(e) => { updateFile(index, { name: e.target.value }); }}
                placeholder={t("Display name")}
                aria-label={t("File {{n}} display name", { n: index + 1 })}
              />
            ),
            control: (
              <div className="space-y-1.5">
                <PanelNote className="truncate">{file.fileName}</PanelNote>
                {file.fileSize != null && file.fileSize > 0 && (
                  <PanelNote>{formatFileSize(file.fileSize)}</PanelNote>
                )}
                <Textarea
                  value={file.description ?? ""}
                  onChange={(e) => { updateFile(index, { description: e.target.value }); }}
                  placeholder={t("Optional description...")}
                  aria-label={t("File {{n}} description", { n: index + 1 })}
                  className="text-sm min-h-[60px]"
                />
              </div>
            ),
          })}
        />
      </div>

      <FieldRow
        label={t("Add a file")}
        help={addMode === "upload" ? t("PDF, ZIP, audio, video, images accepted") : t("Link to an external file URL")}
        action={
          <ChromeSegmented
            ariaLabel={t("Add file source")}
            variant="pill"
            value={addMode}
            onChange={setAddMode}
            options={[
              { value: "upload", label: t("Upload") },
              { value: "url", label: t("URL") },
            ]}
          />
        }
      >
        {addMode === "upload" ? (
          <>
            {/* Same drop-or-browse tile as the image/video uploaders (a file-icon
                gradient tile instead of an image thumbnail); each pick appends to
                the list above. */}
            <button
              type="button"
              aria-label={t("Upload a file")}
              onClick={() => { inputRef.current?.click(); }}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => { setDragOver(false); }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const file = e.dataTransfer.files[0];
                if (file) void uploadPicked(file);
              }}
              className={cn(
                "flex h-[var(--chrome-control-h-lg)] w-full items-center gap-2.5 rounded-[var(--chrome-control-r)] border px-[var(--chrome-control-px)] text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-chrome-ring",
                dragOver
                  ? "border-chrome-accent bg-chrome-accent-bg"
                  : "border-chrome-line hover:border-chrome-line-strong",
              )}
            >
              <span className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-[5px] chrome-mark opacity-80">
                <FileText className="size-3.5 text-white" aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-chrome-ink-2">
                {t("Drop a file or")} <span className="font-medium text-chrome-accent">{t("browse")}</span>
              </span>
              {isUploading && (
                <Loader2 className="size-4 shrink-0 animate-spin text-chrome-ink-3" aria-hidden />
              )}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept={FILE_UPLOAD_ACCEPT}
              className="sr-only"
              aria-hidden
              tabIndex={-1}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadPicked(file);
                e.target.value = "";
              }}
            />
            {uploadError && (
              <PanelNote tone="danger" role="alert">
                {uploadError}
              </PanelNote>
            )}
          </>
        ) : (
          <div className="space-y-2">
            <Input
              value={urlName}
              onChange={(e) => { setUrlName(e.target.value); }}
              placeholder={t("File name (optional)")}
              className="text-sm"
            />
            <div className="flex gap-2">
              <Input
                type="url"
                value={urlInput}
                onChange={(e) => { setUrlInput(e.target.value); }}
                placeholder="https://example.com/file.pdf"
                className="flex-1"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleUrlAdd(); } }}
              />
              <Button type="button" onClick={handleUrlAdd} variant="secondary" size="icon">
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </FieldRow>
    </div>
  );
}
