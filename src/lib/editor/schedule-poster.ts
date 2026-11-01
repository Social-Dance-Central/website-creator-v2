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
 *  - a TABLE in plain time order (no category bands): one row per TIME SLOT — a
 *    fixed-width time cell on the left (time range centred both ways) and one
 *    content cell per session in that slot (see "Staggered rows" below for how a
 *    slot can span several rows). Sessions that start at the same time
 *    in different rooms share a row, side by side in room order (an all-rooms
 *    session always gets its own row), so three parallel workshops take one row,
 *    not three. As in the app grid, a session
 *    starting less than 30 min into a row whose sessions are still running joins
 *    it too (`ROW_STAGGER_MAX_MINUTES`): its cell starts lower by the gap, a cell
 *    that ends before the row's latest end stops higher (3px per minute at full
 *    scale), and every cell of such a row prints its own time under the artists.
 *    The time column of such a block is split into one segment per start time,
 *    each from where its cells begin to the next start — a timeline legend —
 *    instead of one time per row.
 *    A cell shows the title, the artists, a muted "place · track" line (the place
 *    only when the schedule has several rooms or the session its own location)
 *    and the category as a coloured pill tag — on the right of a full-width cell,
 *    under the text in a narrow (shared) one;
 *  - footer: the export logo (`export_logo`, else the page logo; full size, ~30% of
 *    the width, as in the app header; or the app name) left, the Social Dance
 *    Central logo — the one in the app's footer — right.
 *
 * FIT: a poster is EXACTLY width×height. `layoutDayPoster` lays the day out at a
 * scale factor and binary-searches the largest scale (≤ 1, ≥ MIN_SCALE — the
 * readability floor) at which everything fits on one image. If it still does not
 * fit at the floor, the day is split into pages ("FRIDAY 1/2", "2/2", …) in the
 * same style, packed greedily at one common scale. Text never shrinks below
 * the floor and nothing is drawn outside the canvas (long titles, artists and
 * places are clamped to a few lines with an ellipsis).
 *
 * The table's rules (rows, blocks, columns, offsets, capped end gaps, rises, own
 * times, track headers, pill colours) come from the plan shared with the app grid
 * (`lib/public/schedule-plan.ts`, minutes → pixels here); bands, cells and text
 * fitting are the poster's own.
 *
 * Split like the share image: `layoutDayPoster` is pure (an injected text
 * measurer, no DOM) so it is unit-tested; `renderDayPosters` loads the images
 * and fonts in the preview's document and paints each page to a PNG.
 */

// The public API, split by concern (importers keep using this path):
//  - model:       sizes, formats, `PosterInput`, `dayItems`, scale metrics, fonts, text helpers
//  - time-column: the time column's labels, width and lines
//  - layout:      the layout engine (cells, rows, blocks — cached per scale — and pagination)
//  - paint:       page geometry, header and `composePage` (the paint ops)
//  - fit:         `layoutDayPoster` (scale search + pages)
//  - render:      fonts + images + PNG (`renderDayPosters`)
export {
  MIN_SCALE,
  POSTER_SIZES,
  dayItems,
  posterDate,
  posterTitle,
  type DayPosterLayout,
  type PosterFormat,
  type PosterImageKey,
  type PosterInput,
  type PosterItem,
  type PosterPage,
  type PosterSize,
} from "./schedule-poster/model";
export { layoutDayPoster } from "./schedule-poster/fit";
export {
  loadLayoutGoogleFonts,
  renderDayPosters,
  type PosterImage,
  type PosterSources,
  type RenderPostersOptions,
} from "./schedule-poster/render";
