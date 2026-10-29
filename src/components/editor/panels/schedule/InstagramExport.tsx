/**
 * @file InstagramExport.tsx
 * @description Body of the Schedule tab's "Instagram export" group: the admin picks
 * a background photo (stored in the schedule section as `export_background`), an
 * optional logo for the images (`export_logo`, else the page logo), a format (Story 1080×1920 or Post 1080×1350) and the days, then creates one poster
 * image per day (more than one when a day is too long to stay readable on a single
 * image) and downloads them one by one or all at once, or shares them where the
 * device supports sharing files. The poster renderer is heavy (canvas layout, fonts)
 * and editor-only, so it is imported on click and never sits in the editor's initial
 * chunk. It draws in the live preview's document (`findPreviewThemeRoot`) so the page's
 * own theme and web fonts are used; with no preview mounted it asks the admin to open it.
 */
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, Images, Loader2, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { ToggleChip } from "@/components/editor/shared/ToggleChip";
import { findPreviewThemeRoot } from "@/lib/editor/preview-root";
import type { PublicSchedule } from "@/lib/public/schedule";
import type { PosterFormat, PosterImage } from "@/lib/editor/schedule-poster";

interface InstagramExportProps {
  pageId: string;
  /** URL slug, used for file names. */
  pageSlug: string;
  schedule: PublicSchedule;
  /** The saved background photo URL ("" = none → theme gradient). */
  background: string;
  onBackgroundChange: (url: string) => void;
  /** The saved export-only logo URL ("" = none → the page logo). */
  exportLogo: string;
  onLogoChange: (url: string) => void;
  /** App / festival name (the footer's left side when there is no logo). */
  appName: string;
  logo?: string;
}

interface Result extends PosterImage {
  url: string;
  file: File;
}

/** Days with at least one session (an empty day has nothing to export). */
function exportableDays(schedule: PublicSchedule) {
  return schedule.days.filter((d) => schedule.sessions.some((s) => s.dayId === d.id));
}

function triggerDownload(result: Result) {
  const a = document.createElement("a");
  a.href = result.url;
  a.download = result.file.name;
  a.click();
}

export function InstagramExport({
  pageId, pageSlug, schedule, background, onBackgroundChange, exportLogo, onLogoChange, appName, logo,
}: InstagramExportProps) {
  const { t } = useTranslation("editor");
  const [format, setFormat] = useState<PosterFormat>("post");
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Result[]>([]);

  const days = useMemo(() => exportableDays(schedule), [schedule]);
  const selected = days.filter((d) => !skipped.has(d.id));

  // Images are only valid for the settings they were made with.
  const discard = () => { setResults([]); setError(null); };
  useEffect(() => () => { for (const r of results) URL.revokeObjectURL(r.url); }, [results]);
  useEffect(() => { setResults([]); }, [background, format, skipped]);

  const canShareFiles = (files: File[]) =>
    typeof navigator.canShare === "function" && typeof navigator.share === "function" && navigator.canShare({ files });

  const create = async () => {
    const root = findPreviewThemeRoot();
    if (!root) {
      setError(t("Open the page preview first, so the images use your page's own fonts and colours."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // Heavy, editor-only: loaded here, not with the panel.
      const { renderDayPosters } = await import("@/lib/editor/schedule-poster");
      const posters = await renderDayPosters({
        schedule,
        dayIds: selected.map((d) => d.id),
        format,
        root,
        eyebrow: appName,
        sources: { logo, background: background || undefined },
        cssCategoryColor: (category) => category.color,
      });
      setResults(posters.map((p) => ({
        ...p,
        url: URL.createObjectURL(p.blob),
        file: new File([p.blob], `${pageSlug || "schedule"}-${p.slug}-${format}.png`, { type: "image/png" }),
      })));
    } catch {
      setError(t("Couldn't create the images. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const downloadAll = async () => {
    for (const r of results) {
      triggerDownload(r);
      // Browsers throttle bursts of downloads; a short pause keeps them all.
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
  };

  const share = async (r: Result) => {
    try {
      await navigator.share({ files: [r.file], title: r.label });
    } catch {
      // Dismissed share sheet: nothing to do.
    }
  };

  return (
    <div className="space-y-3">
      <ImageUpload
        label={t("Background")}
        value={background}
        onChange={(url) => { onBackgroundChange(url); }}
        pageId={pageId}
      />
      <p className="text-[11.5px] text-chrome-ink-3">
        {t("Shown under a dark tint so the sessions stay readable. Without one, the images use your theme's gradient.")}
      </p>
      <ImageUpload
        label={t("Logo")}
        value={exportLogo}
        onChange={(url) => { onLogoChange(url); }}
        pageId={pageId}
      />
      <p className="text-[11.5px] text-chrome-ink-3">
        {t("Drawn at the bottom left of the images. Without one, your page logo is used.")}
      </p>

      <FieldRow label={t("Format")}>
        <ChromeSegmented
          ariaLabel={t("Image format")}
          value={format}
          onChange={setFormat}
          options={[
            { value: "post", label: t("Post 1080×1350") },
            { value: "story", label: t("Story 1080×1920") },
          ]}
        />
      </FieldRow>

      <FieldRow label={t("Days")} help={t("One image per day. A day with too many sessions to stay readable is split over several images.")}>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Days to export")}>
          {days.map((d) => (
            <ToggleChip
              key={d.id}
              label={d.label}
              checked={!skipped.has(d.id)}
              onChange={() => {
                setSkipped((cur) => {
                  const next = new Set(cur);
                  if (next.has(d.id)) next.delete(d.id);
                  else next.add(d.id);
                  return next;
                });
              }}
            />
          ))}
        </div>
      </FieldRow>

      <Button
        size="sm"
        className="w-full"
        disabled={busy || selected.length === 0}
        onClick={() => { void create(); }}
      >
        {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden /> : <Images className="mr-1 h-3.5 w-3.5" aria-hidden />}
        {busy ? t("Creating…") : t("Create images")}
      </Button>
      {error && <p role="alert" className="text-[11.5px] text-chrome-danger">{error}</p>}

      {results.length > 0 && (
        <div className="space-y-2" data-instagram-results>
          <div className="grid grid-cols-2 gap-2">
            {results.map((r) => (
              <div key={r.url} className="space-y-1.5">
                <img
                  src={r.url}
                  alt={t("{{label}} image", { label: r.label })}
                  className="w-full rounded-chrome-sm border border-chrome-line"
                  style={{ aspectRatio: `${String(r.width)} / ${String(r.height)}` }}
                />
                <div className="flex items-center gap-1">
                  <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-chrome-ink-2">{r.label}</span>
                  <Button
                    variant="secondary"
                    size="icon"
                    className="h-7 w-7"
                    aria-label={t("Download {{label}}", { label: r.label })}
                    onClick={() => { triggerDownload(r); }}
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden />
                  </Button>
                  {canShareFiles([r.file]) && (
                    <Button
                      variant="secondary"
                      size="icon"
                      className="h-7 w-7"
                      aria-label={t("Share {{label}}", { label: r.label })}
                      onClick={() => { void share(r); }}
                    >
                      <Share2 className="h-3.5 w-3.5" aria-hidden />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {results.length > 1 && (
            <Button variant="secondary" size="sm" className="w-full" onClick={() => { void downloadAll(); }}>
              <Download className="mr-1 h-3.5 w-3.5" aria-hidden />
              {t("Download all")}
            </Button>
          )}
          <button type="button" className="text-[11px] text-chrome-ink-3 underline" onClick={discard}>
            {t("Clear images")}
          </button>
        </div>
      )}
    </div>
  );
}
