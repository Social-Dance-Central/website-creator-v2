import { describe, it, expect } from "vitest";
import { ALL_ROOMS, toSchedule } from "../schedule";
import {
  STORY_FIT_MIN_SCALE,
  STORY_MIN_HEIGHT,
  STORY_SAFE_BOTTOM,
  STORY_SAFE_TOP,
  STORY_WIDTH,
  layoutStory,
  myScheduleDays,
  storyTitle,
  type MeasureText,
  type StoryInput,
  type StoryOp,
} from "../schedule-share-image";
import { fontSamples, scaleOps, wrapText } from "../schedule-canvas";

const schedule = toSchedule({
  days: [{ id: "fri", label: "Friday" }, { id: "sat", label: "Saturday" }, { id: "sun", label: "Sunday" }],
  rooms: [{ id: "r1", name: "Prague" }],
  sessions: [
    { id: "late", dayId: "fri", title: "Party", start: "00:30", roomId: ALL_ROOMS },
    { id: "early", dayId: "fri", title: "Show", start: "22:00", roomId: ALL_ROOMS },
    { id: "ws", dayId: "sat", title: "Footwork", artists: "Ana & Leo", start: "10:00", end: "11:00", roomId: "r1" },
    { id: "sun-ws", dayId: "sun", title: "Styling", start: "12:00", roomId: "r1" },
  ],
  all_rooms_label: "Main Hall",
});

/** 0.5em per character: deterministic stand-in for canvas measureText. */
const measure: MeasureText = (text, font) => text.length * Number(/(\d+)px/.exec(font)?.[1] ?? 10) * 0.5;

const theme = { background: "#000", gradientEnd: "#111", glow: "#0ff", card: "#111", text: "#fff", cardText: "#eee", muted: "#999", accent: "#f0f", primary: "#0a84ff", headingFont: "H", bodyFont: "B" };

const input = (bookmarked: string[]): StoryInput => ({
  title: storyTitle("Ana"),
  eyebrow: "BCR 2026",
  days: myScheduleDays(schedule, new Set(bookmarked)),
  schedule,
  colorOf: () => "#0f0",
  theme,
});

const textOp = (layout: { ops: StoryOp[] }, text: string) =>
  layout.ops.find((op): op is Extract<StoryOp, { kind: "text" }> => op.kind === "text" && op.text === text);

const texts = (bookmarked: string[]) =>
  layoutStory(input(bookmarked), measure).ops.flatMap((op) => (op.kind === "text" ? [op.text] : []));

describe("myScheduleDays", () => {
  it("keeps only bookmarked sessions, in schedule order, dropping empty days", () => {
    const days = myScheduleDays(schedule, new Set(["late", "early", "sun-ws", "gone"]));
    expect(days.map((d) => d.day.id)).toEqual(["fri", "sun"]);
    expect(days[0]?.sessions.map((s) => s.id)).toEqual(["early", "late"]);
  });
});

describe("storyTitle", () => {
  it("makes a possessive title, or a generic one without a name", () => {
    expect(storyTitle("  ana  maria ")).toBe("ANA MARIA'S SCHEDULE");
    expect(storyTitle("James")).toBe("JAMES' SCHEDULE");
    expect(storyTitle("")).toBe("MY SCHEDULE");
  });

  it("is written in the site's language", () => {
    expect(storyTitle("Ana", "en")).toBe("ANA'S SCHEDULE");
    expect(storyTitle("Ana", "es")).toBe("HORARIO DE ANA");
    expect(storyTitle("", "es")).toBe("MI HORARIO");
    expect(storyTitle("Joan", "ca")).toBe("HORARI DE JOAN");
    expect(storyTitle("Ana", "ca")).toBe("HORARI D'ANA");
    expect(storyTitle("Hugo", "fr")).toBe("PROGRAMME D'HUGO");
    expect(storyTitle("Max", "de")).toBe("PROGRAMM VON MAX");
    expect(storyTitle("", "de")).toBe("MEIN PROGRAMM");
    // A language without a translation falls back to the English form.
    expect(storyTitle("James", "ru")).toBe("JAMES' SCHEDULE");
  });
});

describe("wrapText", () => {
  it("wraps on words and keeps an over-long word whole", () => {
    expect(wrapText("aa bb cc", 30, "10px X", measure)).toEqual(["aa bb", "cc"]);
    expect(wrapText("abcdefghijklmnop", 20, "10px X", measure)).toEqual(["abcdefghijklmnop"]);
  });
});

describe("layoutStory", () => {
  it("is a 1080-wide story, at least 9:16, on the theme gradient with a glow", () => {
    const layout = layoutStory(input(["ws"]), measure);
    expect(layout.width).toBe(STORY_WIDTH);
    expect(layout.height).toBe(STORY_MIN_HEIGHT);
    expect(layout.ops[0]).toMatchObject({ kind: "gradient", from: "#000", to: "#111", h: STORY_MIN_HEIGHT });
    expect(layout.ops[1]).toMatchObject({ kind: "glow", color: "#0ff" });
  });

  it("draws the header, frosted day headings, a time column per card and the footer", () => {
    expect(texts(["ws", "early"])).toEqual([
      "BCR 2026",
      "ANA'S SCHEDULE",
      "FRIDAY · SATURDAY",
      "FRIDAY",
      "22:00",
      "SHOW",
      "Main Hall",
      "SATURDAY",
      "10:00",
      "11:00",
      "FOOTWORK",
      "Ana & Leo",
      "Prague",
    ]);
  });

  it("does not repeat a single day above its own heading", () => {
    expect(texts(["ws"])).toEqual(["BCR 2026", "ANA'S SCHEDULE", "SATURDAY", "10:00", "11:00", "FOOTWORK", "Ana & Leo", "Prague"]);
  });

  it("centres a short list vertically, clear of the bands Instagram covers", () => {
    const layout = layoutStory(input(["ws"]), measure);
    const title = layout.ops.find((op) => op.kind === "text" && op.text === "ANA'S SCHEDULE");
    expect(title?.y).toBeGreaterThan(STORY_SAFE_TOP + 92);
    // No site address in the footer: the last text is the last card's, not a URL.
    expect(layout.ops.some((op) => op.kind === "text" && op.y > STORY_MIN_HEIGHT - STORY_SAFE_BOTTOM)).toBe(false);
    // Header stays out of the top band.
    const eyebrow = layout.ops.find((op) => op.kind === "text" && op.text === "BCR 2026");
    expect((eyebrow?.y ?? 0) - 34).toBeGreaterThanOrEqual(STORY_SAFE_TOP);
  });

  const manySessions = (count: number) =>
    toSchedule({
      days: [{ id: "d", label: "Day" }],
      sessions: Array.from({ length: count }, (_, i) => ({ id: `s${String(i)}`, dayId: "d", title: `Session ${String(i)}`, start: "10:00" })),
    });
  const manyInput = (count: number): StoryInput => {
    const many = manySessions(count);
    return { ...input([]), schedule: many, days: myScheduleDays(many, new Set(many.sessions.map((s) => s.id))) };
  };

  it("scales a medium list down to stay 9:16 instead of growing", () => {
    const layout = layoutStory(manyInput(9), measure);
    expect(layout.height).toBe(STORY_MIN_HEIGHT);
    const title = textOp(layout, "SESSION 0");
    // Card titles are laid out at 38px, then shrunk with the rest of the content.
    const size = Number(/(\d+)px/.exec(title?.font ?? "")?.[1]);
    expect(size).toBeLessThan(38);
    expect(size).toBeGreaterThanOrEqual(38 * STORY_FIT_MIN_SCALE);
    // Cards keep their horizontal centre and stay inside the page.
    const cards = layout.ops.filter((op): op is Extract<StoryOp, { kind: "rect" }> => op.kind === "rect" && op.w > 500);
    for (const card of cards) {
      expect(card.x).toBeGreaterThan(72);
      expect(card.x + card.w).toBeLessThan(STORY_WIDTH - 72);
      expect(card.x + card.w / 2).toBeCloseTo(STORY_WIDTH / 2, 5);
    }
  });

  it("grows taller than 9:16 only once a long schedule can't fit at the minimum scale", () => {
    const layout = layoutStory(manyInput(30), measure);
    expect(layout.height).toBeGreaterThan(STORY_MIN_HEIGHT);
    // The Social Dance Central logo sits at the bottom of the taller image.
    const tall = layoutStory({ ...manyInput(30), images: { poweredBy: { width: 1920, height: 901 } } }, measure);
    const sdc = tall.ops.find((op) => op.kind === "image" && op.key === "poweredBy");
    expect(sdc && sdc.kind === "image" ? sdc.y + sdc.h : 0).toBe(tall.height - STORY_SAFE_BOTTOM - 16 + 8);
    const title = textOp(layout, "SESSION 0");
    expect(title?.font).toContain(`${String(Math.round(38 * STORY_FIT_MIN_SCALE))}px`);
    // Nothing is drawn past the bottom edge.
    for (const op of layout.ops) expect(op.y).toBeLessThanOrEqual(layout.height);
  });

  it("draws the Social Dance Central logo bottom right, as in the app's footer, instead of a Powered by line", () => {
    const layout = layoutStory({ ...input(["ws"]), images: { poweredBy: { width: 1920, height: 901 } } }, measure);
    const sdc = layout.ops.find((op) => op.kind === "image" && op.key === "poweredBy");
    expect(sdc).toMatchObject({ h: 96, x: 1080 - 72 - Math.round(1920 * 96 / 901) });
    expect(sdc && sdc.kind === "image" ? sdc.y + sdc.h : 0).toBe(STORY_MIN_HEIGHT - STORY_SAFE_BOTTOM - 16 + 8);
    expect(layout.ops.some((op) => op.kind === "text" && op.text.startsWith("Powered by"))).toBe(false);
  });

  it("puts the logo in place of the app name and the photo under a tint when they loaded", () => {
    const layout = layoutStory(
      { ...input(["ws"]), images: { logo: { width: 400, height: 200 }, background: { width: 2000, height: 3000 } } },
      measure,
    );
    expect(layout.ops[0]).toMatchObject({ kind: "image", key: "background", w: STORY_WIDTH, h: STORY_MIN_HEIGHT });
    expect(layout.ops[1]).toMatchObject({ kind: "scrim", color: "#000" });
    expect(layout.ops.some((op) => op.kind === "gradient")).toBe(false);
    expect(layout.ops.find((op) => op.kind === "image" && op.key === "logo")).toMatchObject({ w: 440, h: 220 }); // scaled to fill 620×220
    expect(texts(["ws"])).toContain("BCR 2026");
    expect(layout.ops.some((op) => op.kind === "text" && op.text === "BCR 2026")).toBe(false);
  });

  it("shows the visitor's team under the title and glows in its colour", () => {
    const layout = layoutStory({ ...input(["ws"]), team: { name: "The Piroufae Collective", color: "#1faf7b" } }, measure);
    expect(layout.ops.find((op) => op.kind === "glow")).toMatchObject({ color: "#1faf7b" });
    const titleIndex = layout.ops.findIndex((op) => op.kind === "text" && op.text === "ANA'S SCHEDULE");
    expect(layout.ops[titleIndex + 1]).toMatchObject({ kind: "text", text: "THE PIROUFAE COLLECTIVE", fill: "#1faf7b" });
  });
});

describe("scaleOps", () => {
  it("shrinks positions, sizes and font sizes about the centre line, and is a no-op at 1", () => {
    const ops: StoryOp[] = [
      { kind: "rect", x: 100, y: 200, w: 880, h: 100, r: 28, fill: "#fff" },
      { kind: "text", x: 540, y: 250, text: "Hi", font: "700 38px H", fill: "#000", align: "center" },
    ];
    expect(scaleOps(ops, 1, 540)).toBe(ops);
    const [rect, text] = scaleOps(ops, 0.5, 540);
    expect(rect).toMatchObject({ x: 320, y: 100, w: 440, h: 50, r: 14 });
    expect(text).toMatchObject({ x: 540, y: 125, font: "700 19px H" });
  });
});

describe("fontSamples", () => {
  it("collects, per font, the characters it draws", () => {
    const ops: StoryOp[] = [
      { kind: "text", x: 0, y: 0, text: "Šárka", font: "700 38px H", fill: "#000" },
      { kind: "text", x: 0, y: 0, text: "ab", font: "700 38px H", fill: "#000" },
      { kind: "text", x: 0, y: 0, text: "10:00", font: "600 26px B", fill: "#000" },
      { kind: "rect", x: 0, y: 0, w: 1, h: 1, r: 0, fill: "#000" },
    ];
    expect([...fontSamples(ops)]).toEqual([["700 38px H", "Šárkab"], ["600 26px B", "10:"]]);
  });
});
