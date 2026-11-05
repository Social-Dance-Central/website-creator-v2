/**
 * Golden (characterization) test of the admin's Instagram posters: the full painted op
 * list (every rect, text and image with its coordinates) of each day of a rich festival
 * fixture, in the post and story formats, for the stock layout and the layout options
 * that change the table (rows grid, track headers, category bands, outlined cells).
 * Written before the schedule-model refactor (audit ARCH-SCHED-3/4/6) so the refactor
 * can prove the posters are pixel-identical; update the snapshot only for an intended
 * visual change.
 */
import { describe, expect, it } from "vitest";
import { toSchedule } from "@/lib/public/schedule";
import type { CanvasTheme, MeasureText } from "@/lib/public/schedule-canvas";
import { parsePosterLayout } from "../poster-layout";
import { layoutDayPoster } from "../schedule-poster/fit";
import { POSTER_SIZES, type PosterFormat, type PosterInput } from "../schedule-poster/model";
import { FESTIVAL_SCHEDULE_CONTENT } from "@/test/fixtures/festival-schedule";

/** 0.5em per character: deterministic stand-in for canvas measureText. */
const measure: MeasureText = (text, font) => text.length * Number(/(\d+)px/.exec(font)?.[1] ?? 10) * 0.5;

const theme: CanvasTheme = { background: "rgb(0, 0, 0)", gradientEnd: "rgb(17, 17, 17)", glow: "rgb(0, 255, 255)", card: "rgb(17, 17, 17)", text: "#fff", cardText: "#eee", muted: "#999", accent: "#f0f", primary: "#0a84ff", headingFont: "H", bodyFont: "B" };

const LAYOUTS: Record<string, unknown> = {
  stock: undefined,
  rows: { grid: { mode: "rows", minColumns: 2 } },
  tracksAndBands: {
    trackHeaders: { enabled: true },
    bands: { groups: [{ label: "Classes", categories: ["ws"] }, { label: "Night", categories: ["party", "show"] }] },
    cell: { style: "outline" },
    timeColumn: { style: "text", separator: " - " },
  },
};

function input(dayId: string, layout: unknown, withLogo: boolean): PosterInput {
  const schedule = toSchedule(FESTIVAL_SCHEDULE_CONTENT);
  const day = schedule.days.find((d) => d.id === dayId);
  if (!day) throw new Error("no day");
  return {
    day,
    schedule,
    theme,
    eyebrow: "Bachata Beyond 2026",
    categoryColor: (c) => c.color,
    images: withLogo ? { logo: { width: 400, height: 200 }, poweredBy: { width: 300, height: 100 } } : {},
    layout: layout === undefined ? undefined : parsePosterLayout(layout).layout,
  };
}

describe("schedule poster golden (painted ops)", () => {
  for (const [name, layout] of Object.entries(LAYOUTS)) {
    for (const format of ["post", "story"] as PosterFormat[]) {
      it(`paints every day unchanged — ${name} layout, ${format}`, () => {
        const out: Record<string, unknown> = {};
        for (const dayId of ["fri", "sat", "sun"]) {
          const result = layoutDayPoster(input(dayId, layout, dayId !== "sun"), measure, POSTER_SIZES[format]);
          out[dayId] = { scale: result.scale, pages: result.pages.map((p) => ({ label: p.label, count: p.count, ops: p.layout.ops })) };
        }
        expect(out).toMatchSnapshot();
      });
    }
  }

  it("falls back to the site's primary colour for a category pill without a resolved colour", () => {
    const base = input("fri", undefined, true);
    const ops = layoutDayPoster({ ...base, categoryColor: undefined }, measure, POSTER_SIZES.post).pages.flatMap((p) => p.layout.ops);
    const pillFills = new Set(ops.flatMap((op) => (op.kind === "rect" && op.alpha === undefined && op.r === op.h / 2 ? [op.fill] : [])));
    expect([...pillFills]).toEqual([theme.primary]);
  });

  it("the auto time column is narrower than the old fixed 28% and gives the room to the sessions; an explicit width is honoured", () => {
    const OLD = Math.round(936 * 0.28);
    const timeCellWidths = (dayId: string, layout: unknown, format: PosterFormat) => {
      const pages = layoutDayPoster(input(dayId, layout, true), measure, POSTER_SIZES[format]).pages;
      return new Set(pages.flatMap((p) => p.layout.ops).flatMap((op) => (op.kind === "rect" && op.x === 72 && op.alpha === 0.92 ? [op.w] : [])));
    };
    for (const format of ["post", "story"] as PosterFormat[]) {
      for (const dayId of ["fri", "sat", "sun"]) {
        const auto = [...timeCellWidths(dayId, undefined, format)];
        expect(auto).toHaveLength(1); // one width for the whole day
        expect(auto[0]).toBeLessThan(OLD * 0.6);
        expect(auto[0]).toBeGreaterThanOrEqual(Math.round(936 * 0.09));
        // The freed width goes to the content: the widest content cell is wider than before.
        const widest = (layout: unknown) => Math.max(...layoutDayPoster(input(dayId, layout, true), measure, POSTER_SIZES[format]).pages
          .flatMap((p) => p.layout.ops).flatMap((op) => (op.kind === "rect" && op.x > 72 && op.alpha === 0.92 && op.w > 300 ? [op.w] : [])));
        expect(widest(undefined)).toBeGreaterThan(widest({ timeColumn: { width: 0.28 } }));
        // An explicit width in the layout JSON still wins.
        expect([...timeCellWidths(dayId, { timeColumn: { width: 0.28 } }, format)]).toEqual([OLD]);
        expect([...timeCellWidths(dayId, { timeColumn: { width: 0.2 } }, format)]).toEqual([Math.round(936 * 0.2)]);
      }
    }
  });

  it("the time font defaults to a small size no bigger than the session title; an explicit size wins", () => {
    const timeFont = (layout: unknown) => {
      const ops = layoutDayPoster(input("fri", layout, true), measure, { ...POSTER_SIZES.post }).pages.flatMap((p) => p.layout.ops);
      const op = ops.find((o) => o.kind === "text" && o.text === "18:00");
      return op && op.kind === "text" ? Number(/(\d+)px/.exec(op.font)?.[1]) : NaN;
    };
    const title = (layout: unknown) => {
      const ops = layoutDayPoster(input("fri", layout, true), measure, { ...POSTER_SIZES.post }).pages.flatMap((p) => p.layout.ops);
      const op = ops.find((o) => o.kind === "text" && o.text === "Boost your Bachata");
      return op && op.kind === "text" ? Number(/(\d+)px/.exec(op.font)?.[1]) : NaN;
    };
    expect(timeFont(undefined)).toBeLessThanOrEqual(title(undefined));
    expect(timeFont(undefined)).toBeLessThan(34 * 0.8);
    expect(timeFont({ timeColumn: { size: 40 } })).toBeGreaterThan(timeFont(undefined));
  });
});
