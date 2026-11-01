/**
 * @file schedule-poster/paint.ts
 * @description Turns laid-out poster pages into paint ops: the page geometry (header
 * top, footer baseline, the lowest y table content may reach), the centred header
 * ("SCHEDULE", the day, its date) and `composePage` — backdrop (uploaded photo under
 * the share image's scrim, else the layout colour or theme gradient + glow), header,
 * the table (category bands, track headers, the time column's cells/text, one content
 * cell per session with its text lines and category pill) and the footer (the logo or
 * app name left, the Social Dance Central logo right). Pure; the ops are painted by
 * `renderLayoutToPng`. Editor-only.
 */
import { MAX_CANVAS_FONT_WEIGHT, canvasFont, contain, wrapText, type CanvasLayout, type CanvasOp } from "@/lib/public/schedule-canvas";
import {
  ARTISTS_FONT,
  BAND_FONT,
  CELL_TIME_FONT,
  CONTENT_W,
  META_FONT,
  PAD,
  PILL_FONT,
  PILL_GAP,
  PILL_H,
  TIME_FONT,
  TITLE_FONT,
  TRACK_FONT,
  clamp,
  ellipsize,
  lay,
  lineH,
  posterDate,
  posterTitle,
  timeSizeOf,
  type Metrics,
  type PosterInput,
  type PosterItem,
  type PosterSize,
} from "./model";
import { cellSlots, planBlock, spacing, type Pill } from "./layout";

/** The Social Dance Central logo's box (bottom right, as in the app's footer): about its proportion (h-7 on a phone) scaled to the poster. */
const SDC_LOGO_BOX = { w: 240, h: 96 };

export interface PosterGeometry {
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

/** Footer logo box with a logo: about 30% of the width, as prominent as the app header's. */
const LOGO_BOX = { w: 320, h: 170 };
/** Footer box for the app-name text when the page has no logo. */
const NAME_BOX = { w: 260, h: 72 };

/** What the footer holds: the festival logo, the app name, or nothing (layout `footer.logos: false`). */
export type FooterKind = "logo" | "name" | "none";

export function geometry(size: PosterSize, footer: FooterKind): PosterGeometry {
  const story = size.height >= 1700;
  const footerY = size.height - (story ? 110 : 64);
  const logoBox = footer === "logo" ? LOGO_BOX : NAME_BOX;
  return {
    size,
    top: story ? 120 : 72,
    footerY,
    // The table stops above the footer's logo (or name) plus a margin; with no footer, above the bottom margin.
    limit: footer === "none" ? footerY : footerY - logoBox.h - 24,
    logoBox,
    titleFont: story ? 112 : 96,
  };
}

/** The header ("SCHEDULE", the day, its date), centred, from `geo.top`. */
export function layoutHeader(input: PosterInput, k: Metrics, geo: PosterGeometry, label: string): { ops: CanvasOp[]; bottom: number } {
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
  const H = lay(input).header;
  const titleText = posterTitle(H.title.trim(), input.language);
  if (titleText) {
    const title = fit(H.uppercase ? titleText.toUpperCase() : titleText, geo.titleFont, MAX_CANVAS_FONT_WEIGHT);
    ops.push({ kind: "text", x: cx, y: y + title.size, text: H.uppercase ? titleText.toUpperCase() : titleText, font: title.f, fill: H.titleColor ?? theme.text, align: "center" });
    y += Math.round(title.size * 1.12) + k.m(6);
  }
  const dayText = H.uppercase ? label.toUpperCase() : label;
  const day = fit(dayText, H.daySize, MAX_CANVAS_FONT_WEIGHT);
  if (H.glow) ops.push({ kind: "glow", x: cx, y: y + day.size * 0.6, r: Math.max(220, k.measure(dayText, day.f) * 0.8), color: H.dayColor ?? theme.accent, alpha: 0.45 });
  ops.push({ kind: "text", x: cx, y: y + day.size, text: dayText, font: day.f, fill: H.dayColor ?? theme.accent, align: "center" });
  y += Math.round(day.size * 1.12);
  const date = H.showDate ? posterDate(input.day.date, input.language) : "";
  if (date) {
    const df = canvasFont(600, k.m(28), theme.bodyFont);
    y += k.m(6);
    ops.push({ kind: "text", x: cx, y: y + k.m(28), text: date, font: df, fill: H.dateColor ?? theme.muted, align: "center" });
    y += lineH(k.m(28));
  }
  return { ops, bottom: y + k.m(36) };
}

/** Paint ops for one page: backdrop, header, table, footer. */
export function composePage(
  input: PosterInput, k: Metrics, geo: PosterGeometry, items: PosterItem[], label: string,
): CanvasLayout {
  const { theme, images = {} } = input;
  const L = lay(input);
  const { width, height } = geo.size;
  const header = layoutHeader(input, k, geo, label);
  // Top-aligned: the header sits in the same place on every day's image of the series.
  const headerOps = header.ops;
  let y = header.bottom;
  const ops: CanvasOp[] = [];
  const { pad, radius, rowGap, cellGap, bandH, trackH, timeW } = spacing(k, input);
  const cellText = L.cell.text ?? theme.cardText;
  const cellMuted = L.cell.mutedText ?? theme.muted;
  const timeSize = timeSizeOf(input);
  /** A card: filled (translucent theme card) or outlined (solid fill, stroked border). */
  const card = (x: number, top: number, w: number, h: number): CanvasOp =>
    L.cell.style === "outline"
      ? { kind: "rect", x, y: top, w, h, r: radius, fill: L.cell.fill ?? theme.background, stroke: L.cell.border ?? theme.accent }
      : { kind: "rect", x, y: top, w, h, r: radius, fill: L.cell.fill ?? theme.card, alpha: 0.92 };

  const drawPill = (pill: Pill, x: number, top: number) => {
    const h = k.m(PILL_H);
    ops.push({ kind: "rect", x, y: top, w: pill.w, h, r: h / 2, fill: pill.fill });
    ops.push({ kind: "text", x: x + pill.w / 2, y: top + h / 2 + k.m(7), text: pill.text, font: PILL_FONT(k, input), fill: "#ffffff", align: "center" });
  };

  items.forEach((item, j) => {
    if (j > 0) y += rowGap;
    const posterBlock = item.block;
    // A category band: a full-width bar with the festival's label, left-aligned.
    if (item.band !== undefined) {
      const text = L.bands.uppercase ? item.band.toUpperCase() : item.band;
      ops.push({ kind: "rect", x: PAD, y, w: CONTENT_W, h: bandH, r: k.m(4), fill: L.bands.fill ?? theme.accent });
      ops.push({ kind: "text", x: PAD + pad, y: y + bandH / 2 + k.m(L.bands.size) * 0.36, text: ellipsize(text, BAND_FONT(k, input), CONTENT_W - pad * 2, k.measure), font: BAND_FONT(k, input), fill: L.bands.text ?? "#ffffff", align: "left" });
      y += bandH + rowGap;
    }
    // Track headers: a small bar per column where a track block starts.
    if (posterBlock.tracks) {
      const slots = cellSlots(cellGap, timeW, Math.max(1, posterBlock.columns.length));
      posterBlock.tracks.forEach((track, i) => {
        const slot = slots[i];
        if (!track || !slot) return;
        const text = L.trackHeaders.uppercase ? track.toUpperCase() : track;
        ops.push({ kind: "rect", x: slot.x, y, w: slot.w, h: trackH, r: k.m(4), fill: L.trackHeaders.fill ?? theme.accent });
        ops.push({ kind: "text", x: slot.x + slot.w / 2, y: y + trackH / 2 + k.m(L.trackHeaders.size) * 0.36, text: ellipsize(text, TRACK_FONT(k, input), slot.w - pad, k.measure), font: TRACK_FONT(k, input), fill: L.trackHeaders.text ?? "#ffffff", align: "center" });
      });
      y += trackH + rowGap;
    }
    const block = planBlock(input, k, posterBlock);
    // Left: the time column — one cell (or plain text) per segment (a lone time, or one
    // start time per segment of a staggered block), separated like the content cells.
    const tf = TIME_FONT(k, input);
    const half = Math.round(cellGap / 2);
    block.marks.forEach((mark, n) => {
      const top = y + mark.y + (n > 0 ? half : 0);
      const h = mark.h - (n > 0 ? half : 0) - (n < block.marks.length - 1 ? half : 0);
      if (L.timeColumn.style === "cell") ops.push({ kind: "rect", x: PAD, y: top, w: block.timeW, h, r: radius, fill: L.cell.fill ?? theme.card, alpha: 0.92 });
      const textH = mark.lines.length * lineH(k.m(timeSize));
      if (textH > h) return;
      const tTop = top + (h - textH) / 2;
      mark.lines.forEach((l, i) => {
        ops.push({ kind: "text", x: PAD + block.timeW / 2, y: tTop + i * lineH(k.m(timeSize)) + k.m(timeSize) * 0.9, text: l, font: tf, fill: L.timeColumn.color ?? (L.timeColumn.style === "cell" ? theme.cardText : theme.text), align: "center" });
      });
    });
    // Right: one content cell per session, centred text, vertically centred in the cell —
    // which spans its row minus its top/bottom misalignment.
    for (const row of block.rows) for (const cell of row.cells) {
      const cellY = y + row.y + cell.top;
      const cellH = row.height - cell.top - cell.bottom;
      ops.push(card(cell.x, cellY, cell.w, cellH));
      const inner = cellH - pad * 2;
      const mid = cell.x + pad + cell.textW / 2;
      let ty: number;
      if (cell.pill && cell.pillAside) {
        // Text column on the left, pill vertically centred on the right.
        ty = cellY + pad + Math.max(0, (inner - cell.textH) / 2);
        drawPill(cell.pill, cell.x + cell.w - pad - cell.pill.w, cellY + (cellH - k.m(PILL_H)) / 2);
      } else {
        ty = cellY + pad + Math.max(0, (inner - cell.blockH) / 2);
      }
      for (const l of cell.title) {
        ops.push({ kind: "text", x: mid, y: ty + k.m(L.cell.titleSize) * 0.9, text: l, font: TITLE_FONT(k, input), fill: cellText, align: "center" });
        ty += lineH(k.m(L.cell.titleSize));
      }
      if (cell.artists.length) {
        ty += k.m(4);
        for (const l of cell.artists) {
          ops.push({ kind: "text", x: mid, y: ty + k.m(L.cell.artistsSize) * 0.9, text: l, font: ARTISTS_FONT(k, input), fill: cellText, align: "center" });
          ty += lineH(k.m(L.cell.artistsSize));
        }
      }
      if (cell.time.length) {
        ty += k.m(4);
        for (const l of cell.time) {
          ops.push({ kind: "text", x: mid, y: ty + k.m(22) * 0.9, text: l, font: CELL_TIME_FONT(k, input), fill: cellText, align: "center" });
          ty += lineH(k.m(22));
        }
      }
      if (cell.meta.length) {
        ty += k.m(4);
        for (const l of cell.meta) {
          ops.push({ kind: "text", x: mid, y: ty + k.m(21) * 0.9, text: l, font: META_FONT(k, input), fill: cellMuted, align: "center" });
          ty += lineH(k.m(21));
        }
      }
      if (cell.pill && !cell.pillAside) drawPill(cell.pill, mid - cell.pill.w / 2, ty + k.m(PILL_GAP));
    }
    y += block.height;
  });

  const backdrop: CanvasOp[] = [];
  if (images.background) {
    backdrop.push({ kind: "image", key: "background", x: 0, y: 0, w: width, h: height });
    // The same graded scrim as the share image: darker where header and footer text sit.
    backdrop.push({ kind: "scrim", x: 0, y: 0, w: width, h: height, color: theme.background, stops: [[0, 0.85], [0.3, 0.6], [0.7, 0.35], [1, 0.8]] });
  } else if (L.background.color) {
    backdrop.push({ kind: "rect", x: 0, y: 0, w: width, h: height, r: 0, fill: L.background.color });
  } else {
    backdrop.push({ kind: "gradient", x: 0, y: 0, w: width, h: height, from: theme.background, to: theme.gradientEnd });
  }
  if (!L.background.color) backdrop.push({ kind: "glow", x: width / 2, y: geo.top + 120, r: 620, color: theme.glow, alpha: 0.35 });

  // Footer: the logo (or the app name) left, the Social Dance Central logo right — unless the layout drops them.
  const footer: CanvasOp[] = [];
  if (!L.footer.logos) {
    // no footer
  } else if (images.logo) {
    const box = contain(images.logo, geo.logoBox.w, geo.logoBox.h);
    footer.push({ kind: "image", key: "logo", x: PAD, y: geo.footerY + 8 - box.height, w: box.width, h: box.height });
  } else if (input.eyebrow.trim()) {
    const f = canvasFont(700, 28, theme.headingFont);
    const [first] = clamp(wrapText(input.eyebrow.toUpperCase(), width / 2 - PAD, f, k.measure), 1, f, width / 2 - PAD, k.measure);
    if (first) footer.push({ kind: "text", x: PAD, y: geo.footerY, text: first, font: f, fill: theme.accent, align: "left" });
  }
  if (L.footer.logos && images.poweredBy) {
    const box = contain(images.poweredBy, SDC_LOGO_BOX.w, SDC_LOGO_BOX.h);
    footer.push({ kind: "image", key: "poweredBy", x: width - PAD - box.width, y: geo.footerY + 8 - box.height, w: box.width, h: box.height });
  }
  return { width, height, ops: [...backdrop, ...headerOps, ...ops, ...footer] };
}
