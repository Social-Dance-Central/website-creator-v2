/**
 * @file schedule-poster/time-column.ts
 * @description The poster table's time column: the labels the day's column can draw
 * (`timeLabels`), its width (`timeColumnWidth`: an explicit share of the table, else
 * as narrow as the day's labels allow, cached per scale) and how one label becomes
 * lines (`timeLines`: a range stacks start over end, a word label wraps). Pure.
 * Editor-only.
 */
import { wrapText, type MeasureText } from "@/lib/public/schedule-canvas";
import { CONTENT_W, TIME_FONT, clamp, dayItems, lay, withSeparator, type Metrics, type PosterInput } from "./model";

/** A time range ("21:00-22:00", "21:00 - 22:00") → its start, separator and end. */
const TIME_RANGE = /^(\d{1,2}:\d{2})\s*([^\d\s]{1,5})\s*(\d{1,2}:\d{2})$/;
/** An auto time column is never narrower than this share of the table width… */
const AUTO_TIME_MIN = 0.09;
/** …nor wider than this (the former fixed default; a longer label is wrapped or cut). */
const AUTO_TIME_MAX = 0.28;

/** The time labels the day's time column can draw: a lone row's time, else each block's distinct starts. */
function timeLabels(input: PosterInput): string[] {
  const labels = new Set<string>();
  for (const { block } of dayItems(input)) {
    const starts = block.single ? [] : block.rows.flatMap((row) => row.cells.map((cell) => cell.session.start)).filter((s): s is string => Boolean(s));
    if (starts.length === 0) labels.add(block.time);
    for (const start of starts) labels.add(start);
  }
  return [...labels].filter(Boolean);
}

const timeLabelCache = new WeakMap<PosterInput, string[]>();
const timeWidthCache = new WeakMap<Metrics, WeakMap<PosterInput, number>>();

/**
 * The time column's width. An explicit `timeColumn.width` is that share of the table.
 * Otherwise (auto) it is as narrow as the day's time labels allow: the widest line any
 * label draws once a range is stacked on two lines ("21:00-" / "22:00") and a word label
 * ("After class") is wrapped to at most two, plus the cell padding on both sides,
 * between {@link AUTO_TIME_MIN} and {@link AUTO_TIME_MAX} of the table — the rest goes to the sessions.
 */
export function timeColumnWidth(k: Metrics, input: PosterInput): number {
  const L = lay(input);
  if (L.timeColumn.width !== undefined) return Math.round(CONTENT_W * L.timeColumn.width);
  let perInput = timeWidthCache.get(k);
  if (!perInput) timeWidthCache.set(k, perInput = new WeakMap());
  const cached = perInput.get(input);
  if (cached !== undefined) return cached;
  let labels = timeLabelCache.get(input);
  if (!labels) timeLabelCache.set(input, labels = timeLabels(input));
  const f = TIME_FONT(k, input);
  let widest = 0;
  for (const label of labels) {
    const text = withSeparator(label, L.timeColumn.separator);
    const range = TIME_RANGE.exec(text);
    if (range) {
      widest = Math.max(widest, k.measure(`${range[1] ?? ""}${range[2] ?? ""}`, f), k.measure(range[3] ?? "", f));
      continue;
    }
    // The narrowest width that still wraps the label to two lines.
    let lo = Math.max(0, ...text.split(/\s+/).map((w) => k.measure(w, f)));
    let hi = Math.max(lo, k.measure(text, f));
    if (wrapText(text, lo, f, k.measure).length > 2) {
      while (hi - lo > 1) {
        const mid = (lo + hi) / 2;
        if (wrapText(text, mid, f, k.measure).length <= 2) hi = mid;
        else lo = mid;
      }
      lo = hi;
    }
    widest = Math.max(widest, lo);
  }
  const width = Math.min(Math.round(CONTENT_W * AUTO_TIME_MAX), Math.max(Math.round(CONTENT_W * AUTO_TIME_MIN), Math.ceil(widest) + k.m(L.cell.padding) * 2 + 1));
  perInput.set(input, width);
  return width;
}

/**
 * One time label as lines: a range stacks start over end when the column is auto (the
 * narrowest form) or the range does not fit on one line; any other label wraps by words.
 */
export function timeLines(text: string, auto: boolean, width: number, f: string, measure: MeasureText): string[] {
  const range = TIME_RANGE.exec(text);
  if (range && (auto || measure(text, f) > width)) return clamp([`${range[1] ?? ""}${range[2] ?? ""}`, range[3] ?? ""], 2, f, width, measure);
  return clamp(wrapText(text, width, f, measure), 3, f, width, measure);
}
