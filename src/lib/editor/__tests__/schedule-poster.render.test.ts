/**
 * `renderDayPosters` lays each day out ONCE, with the metrics the fonts have AFTER they
 * loaded, and paints exactly those pages (audit ARCH-SCHED-3). WebKit keeps a canvas
 * context's first resolution of a font string, so a measuring canvas created before the
 * load keeps the fallback face's metrics. The stub below reproduces that: every canvas
 * context fixes its glyph width when it is created, narrow before `fonts.load` ran and
 * wide after it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toSchedule } from "@/lib/public/schedule";
import { readCanvasTheme } from "@/lib/public/schedule-canvas";
import { FESTIVAL_SCHEDULE_CONTENT } from "@/test/fixtures/festival-schedule";
import { layoutDayPoster } from "../schedule-poster/fit";
import { POSTER_SIZES, type PosterInput } from "../schedule-poster/model";
import { renderDayPosters } from "../schedule-poster/render";

vi.mock("@/lib/public/schedule-canvas", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  // No image decoding in jsdom (and no 5 s waits).
  loadImage: () => Promise.resolve(null),
}));

/** Glyph width per font-size unit: the fallback face is narrower than the web font. */
const NARROW = 0.3;
/** Wide enough that Friday needs a second page (the layout shrinks to fit before it paginates). */
const WIDE = 4;

let fontsLoaded = false;
let fontLoads = 0;
let contextsCreated: { loadedAtCreation: boolean }[] = [];

beforeEach(() => {
  fontsLoaded = false;
  fontLoads = 0;
  contextsCreated = [];
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { load: () => { fontLoads += 1; fontsLoaded = true; return Promise.resolve([]); } },
  });
  const contexts = new WeakMap<HTMLCanvasElement, unknown>();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function getContext(this: HTMLCanvasElement) {
    let ctx = contexts.get(this);
    if (!ctx) {
      const ratio = fontsLoaded ? WIDE : NARROW;
      contextsCreated.push({ loadedAtCreation: fontsLoaded });
      const state: Record<string, unknown> = { font: "10px sans-serif" };
      ctx = new Proxy(state, {
        get: (target, prop: string) => {
          if (prop === "measureText") {
            return (text: string) => ({ width: text.length * Number(/(\d+)px/.exec(String(target.font))?.[1] ?? 10) * ratio });
          }
          if (prop in target) return target[prop];
          return () => ({ addColorStop: () => undefined });
        },
        set: (target, prop: string, value: unknown) => { target[prop] = value; return true; },
      });
      contexts.set(this, ctx);
    }
    return ctx as never;
  });
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback: BlobCallback) => {
    callback(new Blob(["png"], { type: "image/png" }));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "fonts");
});

describe("renderDayPosters (ARCH-SCHED-3)", () => {
  const schedule = toSchedule(FESTIVAL_SCHEDULE_CONTENT);

  /** The pages a day needs when every glyph is `ratio` wide. */
  function pagesWith(root: HTMLElement, dayId: string, ratio: number) {
    const day = schedule.days.find((d) => d.id === dayId);
    if (!day) throw new Error("no day");
    const input: PosterInput = { day, schedule, theme: readCanvasTheme(root), eyebrow: "Fest", categoryColor: (c) => c.color, images: {} };
    const measure = (text: string, font: string) => text.length * Number(/(\d+)px/.exec(font)?.[1] ?? 10) * ratio;
    return layoutDayPoster(input, measure, POSTER_SIZES.post).pages;
  }

  it("takes the page count and labels from the post-load metrics, not the pre-load ones", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    try {
      const dayIds = schedule.days.map((d) => d.id);
      // The stub must be discriminating: some day paginates differently with the two faces.
      const counts = dayIds.map((id) => [pagesWith(root, id, NARROW).length, pagesWith(root, id, WIDE).length] as const);
      expect(counts.some(([narrow, wide]) => narrow !== wide)).toBe(true);

      const images = await renderDayPosters({
        schedule,
        dayIds,
        format: "post",
        root,
        eyebrow: "Fest",
        sources: {},
        cssCategoryColor: (c) => c.color,
      });

      // Exactly the pages the real (wide) metrics need: none dropped, none duplicated.
      for (const [i, id] of dayIds.entries()) {
        const expected = pagesWith(root, id, WIDE);
        const rendered = images.filter((image) => image.dayId === id);
        expect(rendered.map((image) => image.label)).toEqual(expected.map((page) => page.label));
        expect(rendered).toHaveLength(counts[i]?.[1] ?? -1);
      }
      expect(fontLoads).toBeGreaterThan(0);
    } finally {
      root.remove();
    }
  });

  it("measures only on canvases created after the fonts loaded (the draft that finds the fonts is never reused)", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    try {
      const day = schedule.days[0];
      await renderDayPosters({
        schedule,
        dayIds: day ? [day.id] : [],
        format: "post",
        root,
        eyebrow: "Fest",
        sources: {},
      });
      // The draft context (and only the draft) predates the font load; the measuring and
      // painting canvases come after it.
      const early = contextsCreated.filter((c) => !c.loadedAtCreation);
      const late = contextsCreated.filter((c) => c.loadedAtCreation);
      expect(early.length).toBeLessThanOrEqual(1);
      expect(late.length).toBeGreaterThanOrEqual(2);
    } finally {
      root.remove();
    }
  });
});
