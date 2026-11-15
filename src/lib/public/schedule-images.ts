/**
 * @file schedule-images.ts
 * @description Display URLs for festival imagery — artist photos, team emblems, logos
 * and backgrounds — served from the media CDN's resized variants instead of the
 * original upload (a full-body PNG is multi-MB; a day grid shows dozens). One width per
 * slot, snapped by `cdnImage` onto the variant ladder. Emblems and team logos use the
 * crisp near-lossless variants (like the app header logo); photos and backgrounds the
 * lossy ones. A non-CDN URL (external host, `blob:` preview, relative export path) comes
 * back unchanged. The returned `ref` / `onError` recover from a variant that is missing
 * (job pending, backfill not run) exactly like the older sections.
 *
 * The canvas painter (the share image) does NOT use these slot helpers: it draws through
 * `corsImageUrl` so the pixels stay exportable (see schedule-canvas.ts). Its backdrop is
 * still a resized CDN variant (`ShareScheduleDialog` passes `cdnImage(backdrop, { width:
 * 1920 })`, with the original as fallback).
 *
 * Pure apart from the `image-cdn` URL math; export-safe (`src/lib/public`).
 */
import type { SyntheticEvent } from "react";
import { cdnImage, handleImgVariantError, imgVariantRecoveryRef } from "./image-cdn";

/** Where an image is shown; decides its width and variant profile. */
export type ScheduleImageSlot =
  | "artistCard"
  | "artistPopup"
  | "emblem"
  | "teamLogo"
  | "teamBackgroundSmall"
  | "teamBackground"
  | "competitionLogo";

const SLOTS = {
  /** Half-body photo in a grid card (a ~100-300 px tall slot); 900 so it stays
   *  crisp on high-DPR phones and in the editor's scaled-up preview. */
  artistCard: { width: 900 },
  /** Photo in the session popup (~224 px tall, popup max-w-md). */
  artistPopup: { width: 600 },
  /** Team emblem (40-160 px tall). */
  emblem: { width: 400, profile: "nearLossless" },
  /** Team wordmark (max 16 rem wide). */
  teamLogo: { width: 800, profile: "nearLossless" },
  /** Team art behind a scoreboard tile / session card (a ~100-250 px wide tile). */
  teamBackgroundSmall: { width: 400 },
  /** Team art behind a full-width team card or the popup header. */
  teamBackground: { width: 900 },
  /** The competition's logo under the scoreboard (max 20 rem wide). */
  competitionLogo: { width: 800, profile: "nearLossless" },
} as const satisfies Record<ScheduleImageSlot, { width: number; profile?: "nearLossless" }>;

/** The URL to show for `url` in `slot`. */
export function scheduleImageSrc(url: string, slot: ScheduleImageSlot): string {
  const spec: { width: number; profile?: "nearLossless" } = SLOTS[slot];
  return cdnImage(url, spec);
}

/** `src` plus the variant-recovery handlers, to spread onto an `<img>`. */
export function scheduleImage(url: string, slot: ScheduleImageSlot): {
  src: string;
  onError: (event: SyntheticEvent<HTMLImageElement>) => void;
  ref: (img: HTMLImageElement | null) => void;
} {
  return {
    src: scheduleImageSrc(url, slot),
    onError: handleImgVariantError(url),
    ref: imgVariantRecoveryRef(url),
  };
}
