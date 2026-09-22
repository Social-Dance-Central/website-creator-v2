/**
 * Multi-image gallery uploader. Four files transfer at a time; each successful
 * image is committed immediately in selection order. Failed files remain available
 * for retry until this editor unmounts. Originals are never buffered/decoded here.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Upload, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { uploadImage, enqueueImageVariants, uploadErrorMessage } from "@/lib/media-upload";
import { logger } from "@/lib/logger";
import type { GalleryImage } from "@/types";

export interface GalleryUploadTileProps {
  pageId?: string;
  existing: GalleryImage[];
  apply: (next: GalleryImage[]) => void;
  logLabel: string;
  idleLabel: string;
}

interface UploadItem {
  file?: File;
  name: string;
  filename: string;
  image?: GalleryImage;
  error?: string;
}

export function GalleryUploadTile({ pageId, existing, apply, logLabel, idleLabel }: GalleryUploadTileProps) {
  const { t } = useTranslation("editor");
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState({ total: 0, uploaded: 0, failed: 0 });
  const [failures, setFailures] = useState<string[]>([]);
  const [processingFailures, setProcessingFailures] = useState<string[]>([]);
  const [preparing, setPreparing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const itemsRef = useRef<UploadItem[]>([]);
  const controllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const latest = useRef({ existing, apply });

  // Read current gallery data rather than the selection-time snapshot: edits,
  // removals, and URL additions made during a long upload must survive.
  useLayoutEffect(() => { latest.current = { existing, apply }; }, [existing, apply]);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  const report = () => {
    const items = itemsRef.current;
    setSummary({ total: items.length, uploaded: items.filter((i) => i.image).length, failed: items.filter((i) => i.error).length });
    setFailures(items.filter((i) => i.error).map((i) => `${i.name}: ${i.error ?? ""}`));
  };

  const prepareImages = async (urls: string[], signal: AbortSignal) => {
    if (!urls.length || signal.aborted) return;
    setPreparing(true);
    const failed = await enqueueImageVariants(urls, signal);
    if (mountedRef.current) {
      setProcessingFailures(failed);
      setPreparing(false);
    }
  };

  const run = async (pending: UploadItem[]) => {
    if (controllerRef.current) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(true);
    pending.forEach((item) => { item.error = undefined; });
    report();
    let cursor = 0;
    const completedUrls: string[] = [];
    const path = pageId ? `pages/${pageId}` : "uploads";
    const worker = async () => {
      while (cursor < pending.length && !controller.signal.aborted) {
        const item = pending[cursor++];
        if (!item?.file) continue;
        try {
          const result = await uploadImage(item.file, path, {
            filename: item.filename,
            signal: controller.signal,
            retryRateLimit: true,
          });
          if (!mountedRef.current) return;
          const image: GalleryImage = {
            id: crypto.randomUUID(),
            url: result.url,
            altText: "",
            caption: "",
          };
          // Insert ahead of the next completed selection, including on retry.
          // Keep the current objects so captions/reorders/removals aren't reset.
          const following = itemsRef.current.slice(itemsRef.current.indexOf(item) + 1);
          const nextUrl = following.find((entry) => entry.image && latest.current.existing.some((img) => img.url === entry.image?.url))?.image?.url;
          const index = nextUrl ? latest.current.existing.findIndex((img) => img.url === nextUrl) : -1;
          const next = [...latest.current.existing];
          next.splice(index < 0 ? next.length : index, 0, image);
          latest.current.apply(next);
          latest.current.existing = next;
          item.image = image;
          item.file = undefined; // release the original File after success
          completedUrls.push(result.url);
        } catch (error) {
          if (!mountedRef.current) return;
          item.error = uploadErrorMessage(error);
          logger.error(logLabel, { error });
        }
        report();
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(4, pending.length) }, worker));
      await prepareImages([...processingFailures, ...completedUrls], controller.signal);
    } finally {
      controllerRef.current = null;
      if (mountedRef.current) setBusy(false);
    }
  };

  const chooseFiles = (files: FileList | null) => {
    if (!files?.length || controllerRef.current) return;
    const pending = Array.from(files, (file): UploadItem => ({
      file,
      name: file.name,
      // Same-named images in one selection (or a later selection) must not
      // overwrite one another. Keep the generated name stable across retries.
      filename: `${crypto.randomUUID()}-${file.name.slice(-200)}`,
    }));
    itemsRef.current.push(...pending);
    void run(pending);
  };

  return (
    <FieldRow htmlFor={inputId} label={t("Add images")} help={t("Select 1,000 images at once. Up to 10 MB per image. Keep this editor open until uploads finish.")}>
      <div className="space-y-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => { inputRef.current?.click(); }}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {idleLabel}
        </Button>
        <input
          ref={inputRef}
          id={inputId}
          aria-describedby={`${inputId}-desc`}
          type="file"
          aria-label={idleLabel}
          accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
          multiple
          onChange={(event) => { chooseFiles(event.target.files); event.target.value = ""; }}
          disabled={busy}
          className="sr-only"
          tabIndex={-1}
        />
        {summary.total > 0 && (
          <div role="status" aria-live="polite" className="text-sm text-chrome-ink-2">
            {t("{{uploaded}} of {{total}} uploaded", { uploaded: summary.uploaded, total: summary.total })}
            {summary.failed ? ` · ${t("{{failed}} failed", { failed: summary.failed })}` : ""}
            {preparing && <span> · {t("Preparing images…")}</span>}
            <Progress aria-label={t("Image upload progress")} value={((summary.uploaded + summary.failed) / summary.total) * 100} />
          </div>
        )}
        {!busy && failures.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm text-chrome-danger">{failures[0]}{failures.length > 1 ? ` ${t("(+{{n}} more)", { n: failures.length - 1 })}` : ""}</p>
            <Button type="button" variant="outline" onClick={() => { void run(itemsRef.current.filter((item) => item.error)); }}>
              {/* TODO(i18n): plural */}
              {t("Retry {{count}} failed", { count: failures.length })} {failures.length === 1 ? t("image") : t("images")}
            </Button>
          </div>
        )}
        {!busy && processingFailures.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm text-chrome-ink-2">{t("Images uploaded. Some optimized previews could not be queued.")}</p>
            <Button type="button" variant="outline" onClick={() => { void run([]); }}>{t("Retry image processing")}</Button>
          </div>
        )}
      </div>
    </FieldRow>
  );
}
