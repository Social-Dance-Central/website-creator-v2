/**
 * @file schedule-poster.ts
 * @description The admin's Instagram export of the event schedule: one poster
 * image per day listing ALL of that day's sessions, in the layout of a printed
 * festival timetable. Editor-only (it is loaded on demand from the Schedule tab's
 * "Instagram export" group), built on the shared canvas primitives in
 * `lib/public/schedule-canvas.ts` (backdrop: the uploaded photo under the share
 * image's scrim, else the theme gradient + glow).
 *
 * LAYOUT (top to bottom):
 *  - header, centred: "SCHEDULE", then the day ("FRIDAY", "FRIDAY 1/2" when split)
 *    and its date in small type;
 *  - a TABLE grouped by category: a full-width category band (uppercase label,
 *    ordered by each category's earliest session), then one row per session — a
 *    fixed-width time cell on the left (time range centred both ways) and a
 *    content cell on the right (title, artists, and the place when the schedule
 *    has several rooms or the session its own location). No bands at all when no
 *    session that day has a category; sessions without one go in a last "Other" band;
 *  - footer: the page logo (or the app name) left, "Powered by Social Dance
 *    Central" with the SDC symbol right.
 *
 * FIT: a poster is EXACTLY width×height. `layoutDayPoster` lays the day out at a
 * scale factor and binary-searches the largest scale (≤ 1, ≥ MIN_SCALE — the
 * readability floor) at which everything fits on one image. If it still does not
 * fit at the floor, the day is split into pages ("FRIDAY 1/2", "2/2", …) in the
 * same style, packed greedily at one common scale; a category whose rows continue
 * on the next page repeats its band there with " (cont.)". Text never shrinks below
 * the floor and nothing is drawn outside the canvas (long titles, artists and
 * places are clamped to a few lines with an ellipsis).
 *
 * Split like the share image: `layoutDayPoster` is pure (an injected text
 * measurer, no DOM) so it is unit-tested; `renderDayPosters` loads the images
 * and fonts in the preview's document and paints each page to a PNG.
 */
import {
  POWERED_BY_LOGO,
  canvasFont,
  canvasMeasure,
  contain,
  imageSizes,
  loadImage,
  loadLayoutFonts,
  readCanvasTheme,
  renderLayoutToPng,
  resolveCssColor,
  wrapText,
  type CanvasLayout,
  type CanvasOp,
  type CanvasTheme,
  type ImageSize,
  type MeasureText,
} from "@/lib/public/schedule-canvas";
import {
  sessionPlace,
  sessionTime,
  sessionsForDay,
  type PublicSchedule,
  type PublicScheduleCategory,
  type PublicScheduleDay,
  type PublicScheduleSession,
} from "@/lib/public/schedule";

export type PosterFormat = "story" | "post";

export interface PosterSize {
  width: number;
  height: number;
}

/** Instagram portrait feed post (4:5, the default) and story (9:16). */
export const POSTER_SIZES: Readonly<Record<PosterFormat, PosterSize>> = {
  post: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
};

/** The readability floor: text is never laid out smaller than this fraction of its base size. */
export const MIN_SCALE = 0.55;

export type PosterImageKey = "logo" | "background" | "poweredBy";

export interface PosterInput {
  day: PublicScheduleDay;
  /** The day's sessions in schedule order (`sessionsForDay`). */
  sessions: PublicScheduleSession[];
  schedule: PublicSchedule;
  /** A category's band colour (already resolved); undefined → the frosted theme band. */
  categoryColor?: (category: PublicScheduleCategory) => string | undefined;
  theme: CanvasTheme;
  /** App / festival name: the footer's left side when there is no logo. */
  eyebrow: string;
  /** Sizes of the images that loaded; missing ones are left out of the layout. */
  images?: Partial<Record<PosterImageKey, ImageSize>>;
}

export interface PosterPage {
  /** 0-based. */
  index: number;
  count: number;
  /** "FRIDAY" or "FRIDAY 1/2". */
  label: string;
  layout: CanvasLayout;
}

export interface DayPosterLayout {
  pages: PosterPage[];
  /** The common scale factor the pages were laid out at (1 = full size). */
  scale: number;
}

const PAD = 72;
const CONTENT_W = 1080 - PAD * 2;
/** The time cell's share of the table width. */
const TIME_SHARE = 0.28;
const MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
export const OTHER_BAND = "Other";

/** "27 NOVEMBER" for an ISO `YYYY-MM-DD` day date; "" when there is none. */
export function posterDate(iso: string | undefined): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso ?? "");
  const month = m ? MONTHS[Number(m[1]) - 1] : undefined;
  return m && month ? `${String(Number(m[2]))} ${month}` : "";
}

/** A category band's sessions. `label` null = no band is drawn (no session has a category). */
interface Group {
  key: string;
  label: string | null;
  category?: PublicScheduleCategory;
  sessions: PublicScheduleSession[];
}

/** Sessions by category, bands ordered by each category's earliest session; uncategorised last as "Other". */
export function groupByCategory(input: PosterInput): Group[] {
  const known = new Map(input.schedule.categories.map((c) => [c.id, c]));
  const byKey = new Map<string, Group>();
  const order: string[] = [];
  let other: Group | undefined;
  for (const session of input.sessions) {
    const category = session.categoryId ? known.get(session.categoryId) : undefined;
    if (category) {
      let group = byKey.get(category.id);
      if (!group) {
        group = { key: category.id, label: category.label.trim() || OTHER_BAND, category, sessions: [] };
        byKey.set(category.id, group);
        order.push(category.id);
      }
      group.sessions.push(session);
    } else {
      other ??= { key: "other", label: OTHER_BAND, sessions: [] };
      other.sessions.push(session);
    }
  }
  const groups = order.flatMap((k) => byKey.get(k) ?? []);
  // No categories that day: just the rows, no bands.
  if (groups.length === 0) return other ? [{ ...other, label: null }] : [];
  return other ? [...groups, other] : groups;
}

/** At most `max` lines; the last one ends in an ellipsis when text was dropped. */
function clamp(lines: string[], max: number, f: string, width: number, measure: MeasureText): string[] {
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  let last = `${kept[max - 1] ?? ""}…`;
  while (last.length > 2 && measure(last, f) > width) last = `${last.slice(0, -2).trimEnd()}…`;
  kept[max - 1] = last;
  return kept;
}

interface Metrics {
  s: number;
  /** Scaled integer pixels. */
  m: (n: number) => number;
  measure: MeasureText;
}

function metrics(s: number, measure: MeasureText): Metrics {
  return { s, m: (n) => Math.round(n * s), measure };
}

const TIME_FONT = (k: Metrics, t: CanvasTheme) => canvasFont(800, k.m(34), t.bodyFont);
const TITLE_FONT = (k: Metrics, t: CanvasTheme) => canvasFont(800, k.m(30), t.bodyFont);
const ARTISTS_FONT = (k: Metrics, t: CanvasTheme) => canvasFont(500, k.m(26), t.bodyFont);
const PLACE_FONT = (k: Metrics, t: CanvasTheme) => canvasFont(500, k.m(21), t.bodyFont);
const BAND_FONT = (k: Metrics, t: CanvasTheme) => canvasFont(800, k.m(30), t.headingFont);

const lineH = (px: number) => Math.round(px * 1.18);
const BAND_H = 56;
const BAND_GAP = 10;
const ROW_GAP = 10;
const CELL_GAP = 10;
const BAND_BREAK = 22;
const CELL_PAD = 16;

interface RowPlan {
  session: PublicScheduleSession;
  height: number;
  time: string[];
  title: string[];
  artists: string[];
  place: string[];
  timeW: number;
  contentW: number;
}

/** Wrap and clamp one session row's two cells and compute the row height at scale `k.s`. */
function planRow(input: PosterInput, k: Metrics, session: PublicScheduleSession): RowPlan {
  const { theme, schedule } = input;
  const gap = k.m(CELL_GAP);
  const timeW = Math.round(CONTENT_W * TIME_SHARE);
  const contentW = CONTENT_W - timeW - gap;
  const pad = k.m(CELL_PAD);
  const time = clamp(wrapText(sessionTime(session), timeW - pad * 2, TIME_FONT(k, theme), k.measure), 3, TIME_FONT(k, theme), timeW - pad * 2, k.measure);
  const textW = contentW - pad * 2;
  const title = clamp(wrapText(session.title, textW, TITLE_FONT(k, theme), k.measure), 4, TITLE_FONT(k, theme), textW, k.measure);
  const artists = session.artists.trim()
    ? clamp(wrapText(session.artists, textW, ARTISTS_FONT(k, theme), k.measure), 2, ARTISTS_FONT(k, theme), textW, k.measure)
    : [];
  // The place only when it adds information: several rooms, or the session's own location.
  const showPlace = schedule.rooms.length > 1 || Boolean(session.location);
  const place = showPlace
    ? clamp(wrapText(sessionPlace(session, schedule), textW, PLACE_FONT(k, theme), k.measure), 1, PLACE_FONT(k, theme), textW, k.measure)
    : [];
  const contentH =
    title.length * lineH(k.m(30)) +
    (artists.length ? k.m(4) + artists.length * lineH(k.m(26)) : 0) +
    (place.length ? k.m(4) + place.length * lineH(k.m(21)) : 0);
  const timeH = time.length * lineH(k.m(34));
  return { session, height: Math.max(contentH, timeH) + pad * 2, time, title, artists, place, timeW, contentW };
}

/** A run of consecutive rows of one group on one page; the band shows above it. */
interface Segment {
  group: Group;
  sessions: PublicScheduleSession[];
  /** The group's rows started on an earlier page: " (cont.)". */
  cont: boolean;
}

interface PosterGeometry {
  size: PosterSize;
  /** Top of the header. */
  top: number;
  /** Baseline of the footer text. */
  footerY: number;
  /** The lowest y table content may reach. */
  limit: number;
  /** Footer logo box. */
  logoBox: { w: number; h: number };
  titleFont: number;
}

function geometry(size: PosterSize): PosterGeometry {
  const story = size.height >= 1700;
  const footerY = size.height - (story ? 110 : 64);
  return {
    size,
    top: story ? 120 : 72,
    footerY,
    limit: footerY - 96,
    logoBox: { w: 260, h: 72 },
    titleFont: story ? 112 : 96,
  };
}

/** The header ("SCHEDULE", the day, its date), centred, from `geo.top`. */
function layoutHeader(input: PosterInput, k: Metrics, geo: PosterGeometry, label: string): { ops: CanvasOp[]; bottom: number } {
  const { theme } = input;
  const ops: CanvasOp[] = [];
  const cx = geo.size.width / 2;
  let y = geo.top;
  const fit = (text: string, base: number, weight: number) => {
    let size = k.m(base);
    let f = canvasFont(weight, size, theme.headingFont);
    while (size > k.m(36) && k.measure(text, f) > CONTENT_W) {
      size -= 4;
      f = canvasFont(weight, size, theme.headingFont);
    }
    return { size, f };
  };
  const title = fit("SCHEDULE", geo.titleFont, 800);
  ops.push({ kind: "text", x: cx, y: y + title.size, text: "SCHEDULE", font: title.f, fill: theme.text, align: "center" });
  y += Math.round(title.size * 1.12) + k.m(6);
  const day = fit(label, 64, 800);
  ops.push({ kind: "text", x: cx, y: y + day.size, text: label, font: day.f, fill: theme.accent, align: "center" });
  y += Math.round(day.size * 1.12);
  const date = posterDate(input.day.date);
  if (date) {
    const df = canvasFont(600, k.m(28), theme.bodyFont);
    y += k.m(6);
    ops.push({ kind: "text", x: cx, y: y + k.m(28), text: date, font: df, fill: theme.muted, align: "center" });
    y += lineH(k.m(28));
  }
  return { ops, bottom: y + k.m(36) };
}

/** Heights of a page's segments at scale `k.s`. */
function segmentsHeight(input: PosterInput, k: Metrics, segments: Segment[]): number {
  let h = 0;
  segments.forEach((seg, i) => {
    if (i > 0) h += k.m(BAND_BREAK);
    if (seg.group.label !== null) h += k.m(BAND_H) + k.m(BAND_GAP);
    seg.sessions.forEach((s, j) => {
      if (j > 0) h += k.m(ROW_GAP);
      h += planRow(input, k, s).height;
    });
  });
  return h;
}

/** `session` appended to `page`: onto the last segment when it is the same group, else a new segment. */
function addRow(page: Segment[], group: Group, session: PublicScheduleSession, cont: boolean): Segment[] {
  const last = page.at(-1);
  return last && last.group === group
    ? [...page.slice(0, -1), { ...last, sessions: [...last.sessions, session] }]
    : [...page, { group, sessions: [session], cont }];
}

/** Greedy pagination at scale `k.s`: as many rows per page as fit under the header. */
function paginate(input: PosterInput, k: Metrics, groups: Group[], avail: number): Segment[][] {
  const pages: Segment[][] = [];
  let current: Segment[] = [];
  const started = new Set<string>();
  for (const group of groups) {
    for (const session of group.sessions) {
      const cont = started.has(group.key);
      const trial = addRow(current, group, session, cont);
      if (current.length > 0 && segmentsHeight(input, k, trial) > avail) {
        pages.push(current);
        current = addRow([], group, session, cont);
      } else {
        current = trial;
      }
      started.add(group.key);
    }
  }
  if (current.length > 0 || pages.length === 0) pages.push(current);
  return pages;
}

/** Paint ops for one page: backdrop, header, table, footer. */
function composePage(
  input: PosterInput, k: Metrics, geo: PosterGeometry, segments: Segment[], label: string,
): CanvasLayout {
  const { theme, images = {} } = input;
  const { width, height } = geo.size;
  const header = layoutHeader(input, k, geo, label);
  // Top-aligned: the header sits in the same place on every day's image of the series.
  const headerOps = header.ops;
  let y = header.bottom;
  const ops: CanvasOp[] = [];
  const gap = k.m(CELL_GAP);
  const timeW = Math.round(CONTENT_W * TIME_SHARE);
  const contentW = CONTENT_W - timeW - gap;
  const pad = k.m(CELL_PAD);

  segments.forEach((seg, i) => {
    if (i > 0) y += k.m(BAND_BREAK);
    if (seg.group.label !== null) {
      const text = `${seg.group.label.toUpperCase()}${seg.cont ? " (cont.)" : ""}`;
      const color = seg.group.category ? input.categoryColor?.(seg.group.category) : undefined;
      const bandH = k.m(BAND_H);
      // Subtle: the category colour as a tinted band with light text, else the frosted theme band.
      ops.push(color
        ? { kind: "rect", x: PAD, y, w: CONTENT_W, h: bandH, r: k.m(12), fill: color, alpha: 0.9 }
        : { kind: "rect", x: PAD, y, w: CONTENT_W, h: bandH, r: k.m(12), fill: theme.card, alpha: 0.72, stroke: theme.cardText });
      const f = BAND_FONT(k, theme);
      const lines = clamp(wrapText(text, CONTENT_W - pad * 2, f, k.measure), 1, f, CONTENT_W - pad * 2, k.measure);
      ops.push({ kind: "text", x: PAD + CONTENT_W / 2, y: y + bandH / 2 + k.m(11), text: lines[0] ?? text, font: f, fill: color ? "#ffffff" : theme.cardText, align: "center" });
      y += bandH + k.m(BAND_GAP);
    }
    seg.sessions.forEach((session, j) => {
      if (j > 0) y += k.m(ROW_GAP);
      const row = planRow(input, k, session);
      // Left: the time cell, its text centred both ways.
      ops.push({ kind: "rect", x: PAD, y, w: row.timeW, h: row.height, r: k.m(14), fill: theme.card, alpha: 0.92 });
      const tf = TIME_FONT(k, theme);
      const tLines = row.time.length;
      const tTop = y + (row.height - tLines * lineH(k.m(34))) / 2;
      row.time.forEach((l, n) => {
        ops.push({ kind: "text", x: PAD + row.timeW / 2, y: tTop + n * lineH(k.m(34)) + k.m(34) * 0.9, text: l, font: tf, fill: theme.cardText, align: "center" });
      });
      // Right: the content cell, centred text.
      const cx = PAD + row.timeW + gap;
      ops.push({ kind: "rect", x: cx, y, w: contentW, h: row.height, r: k.m(14), fill: theme.card, alpha: 0.92 });
      const contentH = row.height - pad * 2;
      const own =
        row.title.length * lineH(k.m(30)) +
        (row.artists.length ? k.m(4) + row.artists.length * lineH(k.m(26)) : 0) +
        (row.place.length ? k.m(4) + row.place.length * lineH(k.m(21)) : 0);
      let ty = y + pad + Math.max(0, (contentH - own) / 2);
      const mid = cx + contentW / 2;
      for (const l of row.title) {
        ops.push({ kind: "text", x: mid, y: ty + k.m(30) * 0.9, text: l, font: TITLE_FONT(k, theme), fill: theme.cardText, align: "center" });
        ty += lineH(k.m(30));
      }
      if (row.artists.length) {
        ty += k.m(4);
        for (const l of row.artists) {
          ops.push({ kind: "text", x: mid, y: ty + k.m(26) * 0.9, text: l, font: ARTISTS_FONT(k, theme), fill: theme.cardText, align: "center" });
          ty += lineH(k.m(26));
        }
      }
      if (row.place.length) {
        ty += k.m(4);
        for (const l of row.place) {
          ops.push({ kind: "text", x: mid, y: ty + k.m(21) * 0.9, text: l, font: PLACE_FONT(k, theme), fill: theme.muted, align: "center" });
          ty += lineH(k.m(21));
        }
      }
      y += row.height;
    });
  });

  const backdrop: CanvasOp[] = [];
  if (images.background) {
    backdrop.push({ kind: "image", key: "background", x: 0, y: 0, w: width, h: height });
    // The same graded scrim as the share image: darker where header and footer text sit.
    backdrop.push({ kind: "scrim", x: 0, y: 0, w: width, h: height, color: theme.background, stops: [[0, 0.85], [0.3, 0.6], [0.7, 0.35], [1, 0.8]] });
  } else {
    backdrop.push({ kind: "gradient", x: 0, y: 0, w: width, h: height, from: theme.background, to: theme.gradientEnd });
  }
  backdrop.push({ kind: "glow", x: width / 2, y: geo.top + 120, r: 620, color: theme.glow, alpha: 0.35 });

  // Footer: the logo (or the app name) left, "Powered by Social Dance Central" + symbol right.
  const footerFont = canvasFont(600, 24, theme.bodyFont);
  const footer: CanvasOp[] = [];
  if (images.logo) {
    const box = contain(images.logo, geo.logoBox.w, geo.logoBox.h);
    footer.push({ kind: "image", key: "logo", x: PAD, y: geo.footerY + 8 - box.height, w: box.width, h: box.height });
  } else if (input.eyebrow.trim()) {
    const f = canvasFont(700, 28, theme.headingFont);
    const [first] = clamp(wrapText(input.eyebrow.toUpperCase(), width / 2 - PAD, f, k.measure), 1, f, width / 2 - PAD, k.measure);
    if (first) footer.push({ kind: "text", x: PAD, y: geo.footerY, text: first, font: f, fill: theme.accent, align: "left" });
  }
  const powered = "Powered by Social Dance Central";
  footer.push({ kind: "text", x: width - PAD, y: geo.footerY, text: powered, font: footerFont, fill: theme.muted, align: "right" });
  if (images.poweredBy) {
    const icon = contain(images.poweredBy, 40, 40);
    const x = width - PAD - k.measure(powered, footerFont) - 12 - icon.width;
    footer.push({ kind: "image", key: "poweredBy", x, y: geo.footerY - icon.height + 8, w: icon.width, h: icon.height, alpha: 0.8 });
  }
  return { width, height, ops: [...backdrop, ...headerOps, ...ops, ...footer] };
}

/**
 * Lay out one day as exactly `size`-sized poster page(s). Pure.
 * One page at the largest scale in [MIN_SCALE, 1] that fits; otherwise the
 * fewest pages at MIN_SCALE, re-grown to the largest common scale that keeps
 * that page count.
 */
export function layoutDayPoster(input: PosterInput, measure: MeasureText, size: PosterSize): DayPosterLayout {
  const geo = geometry(size);
  const groups = groupByCategory(input);
  const base = input.day.label.toUpperCase();
  const avail = (k: Metrics) => geo.limit - layoutHeader(input, k, geo, base).bottom;
  const pagesAt = (s: number) => {
    const k = metrics(s, measure);
    return paginate(input, k, groups, avail(k));
  };

  const floorCount = pagesAt(MIN_SCALE).length;
  // Largest scale (to 3 decimals) at which the page count stays at the floor's.
  let scale = MIN_SCALE;
  if (pagesAt(1).length <= floorCount) {
    scale = 1;
  } else {
    let lo = MIN_SCALE;
    let hi = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (pagesAt(mid).length <= floorCount) lo = mid;
      else hi = mid;
    }
    scale = Math.floor(lo * 1000) / 1000;
  }
  const k = metrics(scale, measure);
  const split = paginate(input, k, groups, avail(k));
  const pages = split.map<PosterPage>((segments, index) => {
    const label = split.length > 1 ? `${base} ${String(index + 1)}/${String(split.length)}` : base;
    return { index, count: split.length, label, layout: composePage(input, k, geo, segments, label) };
  });
  return { pages, scale };
}

/* ───────────────────────────── rendering ───────────────────────────── */

export interface PosterSources {
  logo?: string;
  /** The admin's uploaded background (`export_background`); absent → theme gradient. */
  background?: string;
}

export interface RenderPostersOptions {
  schedule: PublicSchedule;
  dayIds: readonly string[];
  format: PosterFormat;
  /** The page's themed root (the preview iframe's): theme variables, fonts and the document to draw in. */
  root: HTMLElement;
  /** App / festival name (the footer's left side when there is no logo). */
  eyebrow: string;
  sources: PosterSources;
  /** A category's colour as a CSS colour (may be a `var(...)`); undefined → the frosted theme band. */
  cssCategoryColor?: (category: PublicScheduleCategory) => string | undefined;
}

export interface PosterImage {
  dayId: string;
  /** "FRIDAY" or "FRIDAY 1/2". */
  label: string;
  /** Filename-safe stem, e.g. "friday-1-of-2". */
  slug: string;
  blob: Blob;
  width: number;
  height: number;
}

function slugOf(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "day";
}

/** Render every selected day (and page) to PNG, drawing in the preview's document so its web fonts are used. */
export async function renderDayPosters(options: RenderPostersOptions): Promise<PosterImage[]> {
  const { schedule, root, format } = options;
  const doc = root.ownerDocument;
  const size = POSTER_SIZES[format];
  const theme = readCanvasTheme(root);
  const [logo, background, poweredBy] = await Promise.all([
    loadImage(doc, options.sources.logo),
    loadImage(doc, options.sources.background),
    loadImage(doc, POWERED_BY_LOGO),
  ]);
  const loaded: Partial<Record<PosterImageKey, HTMLImageElement>> = {};
  if (logo) loaded.logo = logo;
  if (background) loaded.background = background;
  if (poweredBy) loaded.poweredBy = poweredBy;
  const sizes = imageSizes(loaded);
  const measure = canvasMeasure(doc);
  const out: PosterImage[] = [];
  for (const day of schedule.days.filter((d) => options.dayIds.includes(d.id))) {
    const input: PosterInput = {
      day,
      sessions: sessionsForDay(schedule.sessions, day.id),
      schedule,
      categoryColor: (c) => {
        const css = options.cssCategoryColor?.(c);
        return css ? resolveCssColor(root, css) : undefined;
      },
      theme,
      eyebrow: options.eyebrow,
      images: sizes,
    };
    // Load the fonts this day draws with, then lay out with the real metrics.
    await loadLayoutFonts(doc, layoutDayPoster(input, measure, size).pages.flatMap((p) => p.layout.ops));
    const { pages } = layoutDayPoster(input, measure, size);
    for (const page of pages) {
      const blob = await renderLayoutToPng(
        doc,
        (m) => (layoutDayPoster(input, m, size).pages[page.index] ?? page).layout,
        loaded,
      );
      out.push({
        dayId: day.id,
        label: page.label,
        slug: slugOf(page.count > 1 ? `${day.label} ${String(page.index + 1)} of ${String(page.count)}` : day.label),
        blob,
        width: size.width,
        height: size.height,
      });
    }
  }
  return out;
}
