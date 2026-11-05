/**
 * Text-measurement budget of the poster layout (audit ARCH-SCHED-16): the layout used
 * to re-plan every block (wrap + clamp every cell, with a measurer call per candidate
 * string) for each pagination trial and again when painting. Per-block plans are now
 * cached for the scale they were planned at, so laying a day out measures far less —
 * with byte-identical output (the golden test).
 */
import { describe, expect, it } from "vitest";
import { toSchedule } from "@/lib/public/schedule";
import type { CanvasTheme, MeasureText } from "@/lib/public/schedule-canvas";
import { layoutDayPoster } from "../schedule-poster/fit";
import { POSTER_SIZES, type PosterInput } from "../schedule-poster/model";
import { FESTIVAL_SCHEDULE_CONTENT } from "@/test/fixtures/festival-schedule";

const theme: CanvasTheme = { background: "rgb(0, 0, 0)", gradientEnd: "rgb(17, 17, 17)", glow: "rgb(0, 255, 255)", card: "rgb(17, 17, 17)", text: "#fff", cardText: "#eee", muted: "#999", accent: "#f0f", primary: "#0a84ff", headingFont: "H", bodyFont: "B" };

function countMeasures(dayId: string, format: "post" | "story"): number {
  let calls = 0;
  const measure: MeasureText = (text, font) => {
    calls += 1;
    return text.length * Number(/(\d+)px/.exec(font)?.[1] ?? 10) * 0.5;
  };
  const schedule = toSchedule(FESTIVAL_SCHEDULE_CONTENT);
  const day = schedule.days.find((d) => d.id === dayId);
  if (!day) throw new Error("no day");
  const input: PosterInput = { day, schedule, theme, eyebrow: "Bachata Beyond 2026", categoryColor: (c) => c.color, images: {} };
  layoutDayPoster(input, measure, POSTER_SIZES[format]);
  return calls;
}

/** Measurer calls per laid-out day before the per-block plan cache (measured on this fixture). */
const BEFORE = { "fri/post": 5861, "sat/post": 1956, "sun/post": 183, "fri/story": 6081, "sat/story": 439, "sun/story": 183 } as const;

describe("poster layout text-measurement budget", () => {
  it("measures at most half of what the uncached layout did, and never more for any day", () => {
    let before = 0;
    let after = 0;
    for (const format of ["post", "story"] as const) {
      for (const day of ["fri", "sat", "sun"]) {
        const calls = countMeasures(day, format);
        expect(calls).toBeLessThanOrEqual(BEFORE[`${day}/${format}` as keyof typeof BEFORE]);
        before += BEFORE[`${day}/${format}` as keyof typeof BEFORE];
        after += calls;
      }
    }
    // 14703 → ~5400 when the cache landed.
    expect(after).toBeLessThanOrEqual(before / 2);
  });
});
