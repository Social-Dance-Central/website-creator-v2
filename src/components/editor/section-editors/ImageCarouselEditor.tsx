/**
 * @file ImageCarouselEditor.tsx
 * @description Editor for the Image carousel section: how the strip moves and looks
 * (movement, seconds per photo, direction, image fit, heights, gap, corners, arrows,
 * autoplay, pause on hover) and its photos (add / remove / reorder; per photo a
 * description, the file and an optional link).
 *
 * An absent setting shows its default (`CAROUSEL_DEFAULTS`); a setting is only stored
 * once the owner changes it.
 *
 * Uploads and size probes finish asynchronously, so every write patches the LIVE list by
 * photo id (never the render's snapshot): an edit made meanwhile survives and a photo
 * removed meanwhile is not brought back.
 *
 * A photo's pixel size is stored with it (`width` / `height`) when it is added or
 * replaced here. The published strip reserves each photo's real shape from that, so
 * nothing jumps while the photos load. A photo without a stored size (imported content)
 * still works: the site reads its shape once it has loaded. Opening this editor never
 * writes anything by itself.
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ImageIcon } from "lucide-react";
import type { GalleryImage } from "@/types";
import {
  CAROUSEL_LIMITS,
  resolveCarouselSettings,
  type CarouselDirection,
  type CarouselFit,
  type CarouselMovement,
  type CarouselRoundness,
  type CarouselTileShape,
} from "@/lib/public/image-carousel";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { ChromeSlider } from "@/components/editor/shared/ChromeSlider";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { InlineTitleInput } from "@/components/editor/shared/InlineTitleInput";
import { LinkTargetField } from "@/components/editor/shared/LinkTargetField";
import { PanelDivision } from "@/components/editor/shared/PanelDivision";
import { GalleryUploadTile } from "./GalleryUploadTile";
import type { EditorProps } from "./section-editor-props";

/** One stored photo: a gallery image with an id and an optional link. */
type CarouselItem = GalleryImage & { id: string; linkType?: string; linkTarget?: string };

/** Wait this long after the last change to a photo's URL before reading its size (a URL being typed). */
const PROBE_DELAY_MS = 600;

/** Stored `carouselImages` → editable rows. A row without an id gets a positional one. */
function toItems(raw: unknown): CarouselItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry: unknown, index): CarouselItem => {
    const fallbackId = `image-${String(index)}`;
    if (typeof entry === "string") return { id: fallbackId, url: entry };
    const record: Record<string, unknown> =
      typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>) : {};
    return {
      ...record,
      id: typeof record.id === "string" && record.id !== "" ? record.id : fallbackId,
      url: typeof record.url === "string" ? record.url : "",
    };
  });
}

/**
 * `image` with `changes` applied. A change to `undefined` REMOVES the field: list items
 * are stored as they are, so an `undefined` value must never be written into one.
 */
function withChanges(image: CarouselItem, changes: Partial<CarouselItem>): CarouselItem {
  const merged: Record<string, unknown> = { ...image, ...changes };
  const kept = Object.entries(merged).filter(([, value]) => value !== undefined);
  return { ...Object.fromEntries(kept), id: image.id, url: typeof merged.url === "string" ? merged.url : image.url };
}

/** An image's pixel size, or `null` when it cannot be loaded. */
function readImageSize(url: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve(img.naturalWidth > 0 && img.naturalHeight > 0
        ? { width: img.naturalWidth, height: img.naturalHeight }
        : null);
    };
    img.onerror = () => { resolve(null); };
    img.src = url;
  });
}

export default function ImageCarouselEditor({
  sectionId,
  content,
  onContentChange,
  pageId,
  sections,
}: EditorProps<"image_carousel">) {
  const { t } = useTranslation("editor");

  const settings = resolveCarouselSettings({
    movement: content.carouselMovement,
    fit: content.carouselImageFit,
    tileShape: content.carouselTileShape,
    interval: content.carouselInterval,
    direction: content.carouselDirection,
    height: content.carouselHeight,
    heightMobile: content.carouselHeightMobile,
    gap: content.carouselGap,
    roundness: content.carouselRoundness,
    showArrows: content.carouselShowArrows,
    autoplay: content.carouselAutoplay,
    pauseOnHover: content.carouselPauseOnHover,
  });
  const images = useMemo(() => toItems(content.carouselImages), [content.carouselImages]);

  // The current list and writer, for writes that finish after this render.
  const latest = useRef({ images, onContentChange });
  useLayoutEffect(() => {
    latest.current = { images, onContentChange };
  }, [images, onContentChange]);

  const mounted = useRef(true);
  const probeTimers = useRef(new Map<string, number>());
  useEffect(() => {
    mounted.current = true;
    const timers = probeTimers.current;
    return () => {
      mounted.current = false;
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const save = (next: CarouselItem[]) => {
    latest.current.images = next;
    latest.current.onContentChange({ carouselImages: next });
  };
  const patch = (id: string, changes: Partial<CarouselItem>) => {
    save(latest.current.images.map((image) => (image.id === id ? withChanges(image, changes) : image)));
  };

  /** Store the pixel size of a photo that was just added or replaced. */
  const probeSize = (id: string, url: string) => {
    const pending = probeTimers.current.get(id);
    if (pending !== undefined) window.clearTimeout(pending);
    if (url.trim() === "") {
      probeTimers.current.delete(id);
      return;
    }
    const timer = window.setTimeout(() => {
      probeTimers.current.delete(id);
      void readImageSize(url).then((size) => {
        if (!size || !mounted.current) return;
        // Still the same photo, and nobody stored a size meanwhile.
        const current = latest.current.images.find((image) => image.id === id);
        if (!current || current.url !== url || (current.width && current.height)) return;
        patch(id, size);
      });
    }, PROBE_DELAY_MS);
    probeTimers.current.set(id, timer);
  };

  const setUrl = (id: string, url: string) => {
    // A different file has a different shape: drop the old size, then read the new one.
    patch(id, { url, width: undefined, height: undefined });
    probeSize(id, url);
  };

  const add = () => {
    save([...latest.current.images, { id: crypto.randomUUID(), url: "", altText: "" }]);
  };
  const remove = (id: string) => {
    save(latest.current.images.filter((image) => image.id !== id));
  };
  const reorder = (from: number, to: number) => {
    const next = [...latest.current.images];
    const [moved] = next.splice(from, 1);
    if (moved) next.splice(to, 0, moved);
    save(next);
  };

  /** Bulk upload: the tile hands back the list with the uploaded photos inserted. */
  const applyUploads = (next: GalleryImage[]) => {
    const known = new Set(latest.current.images.map((image) => image.id));
    const items = toItems(next);
    save(items);
    for (const item of items) {
      if (!known.has(item.id)) probeSize(item.id, item.url);
    }
  };

  const MOVEMENTS: { value: CarouselMovement; label: string }[] = [
    { value: "steps", label: t("Step by step") },
    { value: "continuous", label: t("Continuous") },
  ];
  const DIRECTIONS: { value: CarouselDirection; label: string }[] = [
    { value: "left", label: t("To the left") },
    { value: "right", label: t("To the right") },
  ];
  const FITS: { value: CarouselFit; label: string }[] = [
    { value: "whole", label: t("Whole photo") },
    { value: "tiles", label: t("Equal tiles") },
  ];
  const TILE_SHAPES: { value: CarouselTileShape; label: string }[] = [
    { value: "portrait", label: t("Portrait") },
    { value: "square", label: t("Square") },
    { value: "landscape", label: t("Landscape") },
  ];
  const CORNERS: { value: CarouselRoundness; label: string }[] = [
    { value: "none", label: t("Square") },
    { value: "sm", label: t("Small") },
    { value: "md", label: t("Medium") },
    { value: "lg", label: t("Large") },
  ];

  return (
    <div>
      <PanelDivision title={t("Carousel settings")} defaultOpen>
        <FieldRow
          label={t("Movement")}
          help={settings.movement === "steps"
            ? t("One photo at a time slides to the middle.")
            : t("The strip glides without stopping.")}
        >
          <ChromeSegmented
            ariaLabel={t("Movement")}
            value={settings.movement}
            onChange={(value) => { onContentChange({ carouselMovement: value }); }}
            options={MOVEMENTS}
          />
        </FieldRow>

        <ChromeSlider
          label={t("Seconds per photo")}
          value={settings.interval}
          onChange={(value) => { onContentChange({ carouselInterval: value }); }}
          min={CAROUSEL_LIMITS.interval.min}
          max={CAROUSEL_LIMITS.interval.max}
          unit="s"
          help={settings.movement === "steps"
            ? t("How long each photo stays before the next one slides in.")
            : t("How long a photo takes to glide past. Higher is slower.")}
        />

        <FieldRow label={t("Direction")}>
          <ChromeSegmented
            ariaLabel={t("Direction")}
            value={settings.direction}
            onChange={(value) => { onContentChange({ carouselDirection: value }); }}
            options={DIRECTIONS}
          />
        </FieldRow>

        <FieldRow
          label={t("Image fit")}
          help={settings.fit === "whole"
            ? t("Every photo shows whole, as wide as its own shape. Best for posters.")
            : t("Every photo is cropped to the same tile.")}
        >
          <ChromeSegmented
            ariaLabel={t("Image fit")}
            value={settings.fit}
            onChange={(value) => { onContentChange({ carouselImageFit: value }); }}
            options={FITS}
          />
        </FieldRow>

        {settings.fit === "tiles" && (
          <FieldRow label={t("Tile shape")}>
            <ChromeSegmented
              ariaLabel={t("Tile shape")}
              value={settings.tileShape}
              onChange={(value) => { onContentChange({ carouselTileShape: value }); }}
              options={TILE_SHAPES}
            />
          </FieldRow>
        )}

        <ChromeSlider
          label={t("Height on desktop")}
          value={settings.height}
          onChange={(value) => { onContentChange({ carouselHeight: value }); }}
          min={CAROUSEL_LIMITS.height.min}
          max={CAROUSEL_LIMITS.height.max}
          step={10}
          unit="px"
          help={t("The strip is never taller than the screen.")}
        />

        <ChromeSlider
          label={t("Height on phones")}
          value={settings.heightMobile}
          onChange={(value) => { onContentChange({ carouselHeightMobile: value }); }}
          min={CAROUSEL_LIMITS.heightMobile.min}
          max={CAROUSEL_LIMITS.heightMobile.max}
          step={10}
          unit="px"
        />

        <ChromeSlider
          label={t("Space between photos")}
          value={settings.gap}
          onChange={(value) => { onContentChange({ carouselGap: value }); }}
          min={CAROUSEL_LIMITS.gap.min}
          max={CAROUSEL_LIMITS.gap.max}
          step={2}
          unit="px"
        />

        <FieldRow label={t("Corners")}>
          <ChromeSegmented
            ariaLabel={t("Corners")}
            value={settings.roundness}
            onChange={(value) => { onContentChange({ carouselRoundness: value }); }}
            options={CORNERS}
          />
        </FieldRow>

        <ChromeSwitchRow
          label={t("Show arrows")}
          checked={settings.showArrows}
          onChange={(checked) => { onContentChange({ carouselShowArrows: checked }); }}
        />

        <ChromeSwitchRow
          label={t("Move automatically")}
          help={t("Off: visitors move it with the arrows or by swiping.")}
          checked={settings.autoplay}
          onChange={(checked) => { onContentChange({ carouselAutoplay: checked }); }}
        />

        {settings.autoplay && (
          <ChromeSwitchRow
            label={t("Pause on hover")}
            help={t("Stops while the mouse is over the strip. On a tall strip the mouse is nearly always over it, so it can look frozen.")}
            checked={settings.pauseOnHover}
            onChange={(checked) => { onContentChange({ carouselPauseOnHover: checked }); }}
          />
        )}
      </PanelDivision>

      <PanelDivision title={t("Images")} summary={images.length > 0 ? String(images.length) : undefined} defaultOpen>
        <ChromeItemList
          items={images}
          getKey={(image) => image.id}
          onReorder={reorder}
          onAdd={add}
          addLabel={t("Add image")}
          emptyLabel={t("No images yet")}
          renderItem={(image, index) => ({
            icon: <ImageIcon />,
            label: image.altText?.trim() || t("Image {{n}}", { n: index + 1 }),
            onDelete: () => { remove(image.id); },
            name: (
              <InlineTitleInput
                value={image.altText ?? ""}
                onChange={(e) => { patch(image.id, { altText: e.target.value }); }}
                placeholder={t("Describe the image (e.g. Salsa beginners, Mondays 19:00)")}
                aria-label={t("Image {{n}} description", { n: index + 1 })}
              />
            ),
            control: (
              <div className="space-y-2">
                <ImageUpload
                  label={t("Image {{n}} file", { n: index + 1 })}
                  value={image.url}
                  onChange={(url) => { setUrl(image.id, url); }}
                  pageId={pageId}
                />
                <FieldRow
                  label={t("Link on Click (optional)")}
                  help={image.linkType ? undefined : t("Without a link, the photo opens larger.")}
                >
                  <LinkTargetField
                    type={image.linkType ?? ""}
                    target={image.linkTarget ?? ""}
                    sections={sections ?? []}
                    allowNone
                    idPrefix={`carouselLink-${image.id}`}
                    onChange={({ type, target }) => {
                      patch(image.id, {
                        linkType: type === "" ? undefined : type,
                        linkTarget: target === "" ? undefined : target,
                      });
                    }}
                  />
                </FieldRow>
              </div>
            ),
          })}
        />

        <GalleryUploadTile
          key={`${pageId ?? "uploads"}/${sectionId}`}
          pageId={pageId}
          existing={images}
          apply={applyUploads}
          logLabel="Image carousel upload failed"
          idleLabel={t("Upload images")}
        />
      </PanelDivision>
    </div>
  );
}
