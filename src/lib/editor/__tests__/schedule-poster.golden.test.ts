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
import { sessionsForDay, toSchedule } from "@/lib/public/schedule";
import type { CanvasTheme, MeasureText } from "@/lib/public/schedule-canvas";
import { parsePosterLayout } from "../poster-layout";
import { POSTER_SIZES, layoutDayPoster, type PosterFormat, type PosterInput } from "../schedule-poster";
import { FESTIVAL_SCHEDULE_CONTENT } from "@/test/fixtures/festival-schedule";

/** 0.5em per character: deterministic stand-in for canvas measureText. */
const measure: MeasureText = (text, font) => text.length * Number(/(\d+)px/.exec(font)?.[1] ?? 10) * 0.5;

const theme: CanvasTheme = { background: "rgb(0, 0, 0)", gradientEnd: "rgb(17, 17, 17)", glow: "rgb(0, 255, 255)", card: "rgb(17, 17, 17)", text: "#fff", cardText: "#eee", muted: "#999", accent: "#f0f", headingFont: "H", bodyFont: "B" };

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
    sessions: sessionsForDay(schedule.sessions, day.id),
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

  it("falls back to the theme accent for a category pill without a resolved colour", () => {
    const base = input("fri", undefined, true);
    const ops = layoutDayPoster({ ...base, categoryColor: undefined }, measure, POSTER_SIZES.post).pages.flatMap((p) => p.layout.ops);
    const pillFills = new Set(ops.flatMap((op) => (op.kind === "rect" && op.alpha === undefined && op.r === op.h / 2 ? [op.fill] : [])));
    expect([...pillFills]).toEqual(["#f0f"]);
  });
});
