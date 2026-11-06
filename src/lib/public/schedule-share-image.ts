/**
 * @file schedule-share-image.ts
 * @description The My schedule plugin's share image: a visitor's bookmarked
 * sessions drawn as a 1080-wide Instagram story (9:16, taller when the list
 * needs it) in the festival-app look the Bachata Czech Republic app used — the
 * page theme as a gradient with a glow (or a photo under a theme tint: the
 * visitor's team background, else the page's hero), the logo or app name, a big possessive title, frosted day headers,
 * session cards with a time column and a footer holding only the Social Dance
 * Central logo (the app footer's), bottom right — no site address. With Teams & scores on the visitor can pick their team: its emblem and
 * name go under the title, its colour drives the glow and its background photo
 * becomes the backdrop. Short lists are centred vertically instead of leaving
 * the bottom empty; the top and bottom bands Instagram covers with its own UI
 * (profile row, reply bar) are kept clear, and a long list is scaled down to
 * stay 9:16 before the image is allowed to grow taller.
 *
 * Drawn with the Canvas 2D API; the primitives (ops, painter, theme reading,
 * CORS image loading, font preloading, wrapping) live in `schedule-canvas.ts`. Split in two so the layout is testable
 * without a canvas: `layoutStory` turns the content into absolute draw ops using
 * an injected text measurer; `renderStoryImage` loads the images and hands the
 * layout to the shared painter. Export-safe.
 */
import {
  MAX_CANVAS_FONT_WEIGHT,
  POWERED_BY_LOGO,
  canvasFont,
  contain,
  imageSizes,
  loadImage,
  renderLayoutToPng,
  scaleOps,
  wrapText,
  type CanvasLayout,
  type CanvasOp,
  type CanvasTheme,
  type ImageSize,
  type MeasureText,
} from "@/lib/public/schedule-canvas";
import { t, tf } from "@/lib/public/ui-strings";
import {
  sessionPlace,
  sessionsForDay,
  type PublicSchedule,
  type PublicScheduleDay,
  type PublicScheduleSession,
} from "@/lib/public/schedule";

export const STORY_WIDTH = 1080;
export const STORY_MIN_HEIGHT = 1920;
/** Keeps the canvas well under the iOS Safari area limit (16.7M px). */
export const STORY_MAX_HEIGHT = 12000;
/**
 * Bands Instagram draws its own UI over on a 9:16 story (the profile row and
 * progress bar at the top, the reply bar at the bottom): nothing is placed there.
 */
export const STORY_SAFE_TOP = 250;
export const STORY_SAFE_BOTTOM = 250;
/** A long list is shrunk down to this scale to stay 9:16 before the image grows taller. */
export const STORY_FIT_MIN_SCALE = 0.6;

export interface StoryDay {
  day: PublicScheduleDay;
  sessions: PublicScheduleSession[];
}

/** Bookmarked sessions per day, in schedule order; days with none are dropped. */
export function myScheduleDays(schedule: PublicSchedule, bookmarked: ReadonlySet<string>): StoryDay[] {
  return schedule.days.flatMap((day) => {
    const sessions = sessionsForDay(schedule.sessions, day.id).filter((s) => bookmarked.has(s.id));
    return sessions.length > 0 ? [{ day, sessions }] : [];
  });
}

/**
 * The story's title, in the site's language: "MY SCHEDULE" / "ANA'S SCHEDULE" /
 * "JAMES' SCHEDULE" in English, "HORARIO DE ANA" in Spanish, "HORARI D'ANA" in Catalan…
 */
export function storyTitle(name: string, lang = "en"): string {
  const clean = name.trim().replace(/\s+/g, " ").toLocaleUpperCase(lang);
  if (!clean) return t("storyTitleMine", lang).toLocaleUpperCase(lang);
  if (usesEnglishPossessive(lang)) {
    const schedule = t("shareImageTitle", "en").toUpperCase();
    return clean.endsWith("S") ? `${clean}' ${schedule}` : `${clean}'S ${schedule}`;
  }
  // Catalan and French elide "de" before a vowel or h ("d'Ana").
  const elide = /^[AEIOUHÀÈÉÍÒÓÚÂÊÎÔÛ]/.test(clean);
  return tf(elide ? "storyTitleOfElided" : "storyTitleOf", lang, { name: clean }).toLocaleUpperCase(lang);
}

/** English, or a language with no translation (it falls back to English): "ANA'S" / "JAMES'" is built from the name. */
function usesEnglishPossessive(lang: string): boolean {
  return t("storyTitleOf", lang) === t("storyTitleOf", "en");
}

/** The page theme as the canvas reads it (see schedule-canvas.ts). */
export type StoryTheme = CanvasTheme;
/** Natural size of an image the painter will draw (layout only needs the aspect). */
export type StorySize = ImageSize;

export type StoryImageKey = "logo" | "background" | "poweredBy" | "emblem";

/** The visitor's team (Teams & scores), colour already resolved. */
export interface StoryTeam {
  name: string;
  color: string;
}

export interface StoryInput {
  title: string;
  /** App / festival name: shown when there is no logo, and as the image's alt context. */
  eyebrow: string;
  days: StoryDay[];
  schedule: PublicSchedule;
  /** A session's stripe colour (category / team colour, already resolved). */
  colorOf: (session: PublicScheduleSession) => string;
  theme: StoryTheme;
  team?: StoryTeam;
  /** Sizes of the images that loaded; missing ones are left out of the layout. */
  images?: Partial<Record<StoryImageKey, StorySize>>;
}

export type StoryOp = CanvasOp;
export type StoryLayout = CanvasLayout;
export type { MeasureText };

const PAD = 72;
const CONTENT_W = STORY_WIDTH - PAD * 2;
const CARD_PAD = 30;
const STRIPE = 12;
const TIME_COL = 150;
const FOOTER_H = 120;
/** Footer baseline, measured up from the bottom edge: just above Instagram's reply bar. */
const FOOTER_BASELINE = STORY_SAFE_BOTTOM + 16;
/** The footer's Social Dance Central logo box (about the app footer's proportion on a phone). */
const SDC_LOGO_BOX = { w: 240, h: 96 };

const font = canvasFont;
/** Heaviest weight drawn (see {@link MAX_CANVAS_FONT_WEIGHT}). */
const BOLD = MAX_CANVAS_FONT_WEIGHT;

export function layoutStory(input: StoryInput, measure: MeasureText): StoryLayout {
  const { theme, images = {} } = input;
  // Content ops are laid out from y = 0, then shifted to centre short lists.
  const ops: StoryOp[] = [];
  const text = (x: number, y: number, s: string, f: string, fill: string, align?: "left" | "center" | "right") => {
    ops.push({ kind: "text", x, y, text: s, font: f, fill, align });
  };
  /** Wrapped lines with their top at `y`; returns the y below them. */
  const lines = (
    x: number, y: number, s: string, f: string, size: number, fill: string, width: number,
    align?: "left" | "center",
  ) => {
    const lh = Math.round(size * 1.18);
    let cursor = y;
    for (const l of wrapText(s, width, f, measure)) {
      text(x, cursor + size, l, f, fill, align);
      cursor += lh;
    }
    return cursor;
  };
  const centerX = STORY_WIDTH / 2;

  // Header: logo (or the app name), title, team, the days covered.
  let y = 0;
  if (images.logo) {
    const box = contain(images.logo, 620, 220);
    ops.push({ kind: "image", key: "logo", x: centerX - box.width / 2, y, w: box.width, h: box.height });
    y += box.height + 44;
  } else if (input.eyebrow.trim()) {
    y = lines(centerX, y, input.eyebrow.toUpperCase(), font(700, 34, theme.headingFont), 34, theme.accent, CONTENT_W, "center") + 28;
  }
  y = lines(centerX, y, input.title, font(BOLD, 92, theme.headingFont), 92, theme.text, CONTENT_W, "center") + 18;
  if (input.team) {
    // Team row: [emblem] TEAM NAME, centred, in the team colour.
    const teamFont = font(BOLD, 36, theme.headingFont);
    const label = input.team.name.toUpperCase();
    const emblem = images.emblem ? contain(images.emblem, 84, 84) : undefined;
    const gap = emblem ? 16 : 0;
    const rowW = (emblem?.width ?? 0) + gap + measure(label, teamFont);
    const rowH = Math.max(emblem?.height ?? 0, 44);
    let x = centerX - rowW / 2;
    if (emblem) {
      ops.push({ kind: "image", key: "emblem", x, y: y + 8 + (rowH - emblem.height) / 2, w: emblem.width, h: emblem.height });
      x += emblem.width + gap;
    }
    text(x, y + 8 + rowH / 2 + 13, label, teamFont, input.team.color, "left");
    y += rowH + 30;
  }
  // The days covered, only when there are two or more: one day is already its own heading below.
  const dayList = input.days.length > 1 ? input.days.map((d) => d.day.label.toUpperCase()).join(" · ") : "";
  if (dayList) y = lines(centerX, y, dayList, font(600, 28, theme.bodyFont), 28, theme.muted, CONTENT_W, "center");
  y += 64;

  const timeFont = font(BOLD, 34, theme.bodyFont);
  const endFont = font(600, 26, theme.bodyFont);
  const titleFont = font(BOLD, 38, theme.headingFont);
  const artistsFont = font(700, 30, theme.bodyFont);
  const placeFont = font(500, 26, theme.bodyFont);
  const bodyX = PAD + STRIPE + CARD_PAD + TIME_COL;
  const bodyW = CONTENT_W - STRIPE - CARD_PAD * 2 - TIME_COL;

  for (const { day, sessions } of input.days) {
    // Frosted day header: mostly-opaque card colour so it reads over any photo.
    const dayH = 76;
    ops.push({ kind: "rect", x: PAD, y, w: CONTENT_W, h: dayH, r: dayH / 2, fill: theme.card, alpha: 0.72, stroke: theme.cardText });
    text(centerX, y + dayH / 2 + 14, day.label.toUpperCase(), font(BOLD, 38, theme.headingFont), theme.cardText, "center");
    y += dayH + 24;

    for (const session of sessions) {
      // Measure the card's content first (positions relative to its top), then
      // emit the card behind it.
      const start = ops.length;
      let ty = CARD_PAD;
      const timeX = PAD + STRIPE + CARD_PAD;
      if (session.timeLabel) {
        ty = lines(timeX, ty, session.timeLabel, endFont, 26, theme.cardText, TIME_COL - 16);
      } else if (session.start) {
        ty = lines(timeX, ty, session.start, timeFont, 34, theme.cardText, TIME_COL - 16);
        if (session.end) ty = lines(timeX, ty + 2, session.end, endFont, 26, theme.muted, TIME_COL - 16);
      }
      let by = CARD_PAD;
      by = lines(bodyX, by, session.title.toUpperCase(), titleFont, 38, theme.cardText, bodyW) + 6;
      if (session.artists.trim()) by = lines(bodyX, by, session.artists, artistsFont, 30, theme.accent, bodyW) + 6;
      by = lines(bodyX, by, sessionPlace(session, input.schedule), placeFont, 26, theme.muted, bodyW);
      const cardH = Math.max(ty, by) + CARD_PAD;
      const body = ops.splice(start).map((op) => ({ ...op, y: op.y + y }));

      ops.push({ kind: "rect", x: PAD, y, w: CONTENT_W, h: cardH, r: 28, fill: theme.card, alpha: 0.92 });
      ops.push({ kind: "rect", x: PAD, y, w: STRIPE, h: cardH, r: 6, fill: input.colorOf(session) });
      ops.push(...body);
      y += cardH + 18;
    }
    y += 34;
  }
  const contentH = y - 34;

  // Page: 9:16 when the content fits — scaled down (to a limit) when it doesn't —
  // else taller; content centred between the safe bands, above the footer.
  const available = STORY_MIN_HEIGHT - STORY_SAFE_TOP - STORY_SAFE_BOTTOM - FOOTER_H;
  const scale = contentH <= available ? 1 : Math.max(STORY_FIT_MIN_SCALE, available / contentH);
  const scaledH = Math.round(contentH * scale);
  const height = Math.min(STORY_MAX_HEIGHT, Math.max(STORY_MIN_HEIGHT, STORY_SAFE_TOP + scaledH + FOOTER_H + STORY_SAFE_BOTTOM));
  const free = height - STORY_SAFE_BOTTOM - FOOTER_H - STORY_SAFE_TOP - scaledH;
  const top = STORY_SAFE_TOP + Math.max(0, Math.round(free / 2));
  const content = scaleOps(ops, scale, centerX).map((op) => ({ ...op, y: op.y + top }));

  const backdrop: StoryOp[] = [];
  if (images.background) {
    backdrop.push({ kind: "image", key: "background", x: 0, y: 0, w: STORY_WIDTH, h: height });
    // Darker where the header and footer text sit, lighter mid-list so the photo shows.
    backdrop.push({ kind: "scrim", x: 0, y: 0, w: STORY_WIDTH, h: height, color: theme.background, stops: [[0, 0.85], [0.3, 0.6], [0.7, 0.35], [1, 0.8]] });
  } else {
    backdrop.push({ kind: "gradient", x: 0, y: 0, w: STORY_WIDTH, h: height, from: theme.background, to: theme.gradientEnd });
  }
  backdrop.push({ kind: "glow", x: centerX, y: top + 120, r: 620, color: input.team?.color ?? theme.glow, alpha: 0.35 });

  // Footer: only the Social Dance Central logo, bottom right (as in the app's footer).
  const footerY = height - FOOTER_BASELINE;
  const footer: StoryOp[] = [];
  if (images.poweredBy) {
    const box = contain(images.poweredBy, SDC_LOGO_BOX.w, SDC_LOGO_BOX.h);
    footer.push({ kind: "image", key: "poweredBy", x: STORY_WIDTH - PAD - box.width, y: footerY + 8 - box.height, w: box.width, h: box.height });
  }

  return { width: STORY_WIDTH, height, ops: [...backdrop, ...content, ...footer] };
}

export interface StoryImageSources {
  /** The page's main logo. */
  logo?: string;
  /** A photo to put behind everything (team background or hero image), under a theme tint. */
  background?: string;
  /** The original of `background` (which may be a resized CDN variant): tried when the variant fails to load, e.g. its job is pending. */
  backgroundFallback?: string;
  /** The visitor's team emblem. */
  emblem?: string;
}

/** Load the images, lay out, paint and encode the story as a PNG, in `doc` (the themed root's document). */
export async function renderStoryImage(
  input: StoryInput,
  doc: Document = document,
  sources: StoryImageSources = {},
): Promise<Blob> {
  const [logo, background, poweredBy, emblem] = await Promise.all([
    loadImage(doc, sources.logo),
    loadImage(doc, sources.background).then(
      (img) => img ?? (sources.backgroundFallback && sources.backgroundFallback !== sources.background
        ? loadImage(doc, sources.backgroundFallback)
        : null),
    ),
    loadImage(doc, POWERED_BY_LOGO),
    input.team ? loadImage(doc, sources.emblem) : Promise.resolve(null),
  ]);
  const loaded: Partial<Record<StoryImageKey, HTMLImageElement>> = {};
  if (logo) loaded.logo = logo;
  if (background) loaded.background = background;
  if (poweredBy) loaded.poweredBy = poweredBy;
  if (emblem) loaded.emblem = emblem;
  const sized: StoryInput = { ...input, images: imageSizes(loaded) };
  return renderLayoutToPng(doc, (measure) => layoutStory(sized, measure), loaded);
}
