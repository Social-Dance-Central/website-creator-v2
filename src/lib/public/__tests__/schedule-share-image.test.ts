import { describe, it, expect } from "vitest";
import { ALL_ROOMS, toSchedule } from "../schedule";
import {
  STORY_MIN_HEIGHT,
  STORY_WIDTH,
  layoutStory,
  myScheduleDays,
  storyTitle,
  wrapText,
  type MeasureText,
  type StoryInput,
} from "../schedule-share-image";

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

const theme = { background: "#000", gradientEnd: "#111", glow: "#0ff", card: "#111", text: "#fff", cardText: "#eee", muted: "#999", accent: "#f0f", headingFont: "H", bodyFont: "B" };

const input = (bookmarked: string[]): StoryInput => ({
  title: storyTitle("Ana"),
  eyebrow: "BCR 2026",
  footer: "bcr.example",
  days: myScheduleDays(schedule, new Set(bookmarked)),
  schedule,
  colorOf: () => "#0f0",
  theme,
});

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
      "bcr.example",
      "Powered by Social Dance Central",
    ]);
  });

  it("centres a short list vertically instead of leaving the bottom empty", () => {
    const layout = layoutStory(input(["ws"]), measure);
    const title = layout.ops.find((op) => op.kind === "text" && op.text === "ANA'S SCHEDULE");
    expect(title?.y).toBeGreaterThan(400);
  });

  it("grows taller than 9:16 for a long schedule, with the footer at the bottom", () => {
    const many = toSchedule({
      days: [{ id: "d", label: "Day" }],
      sessions: Array.from({ length: 20 }, (_, i) => ({ id: `s${String(i)}`, dayId: "d", title: `Session ${String(i)}`, start: "10:00" })),
    });
    const layout = layoutStory(
      { ...input([]), schedule: many, days: myScheduleDays(many, new Set(many.sessions.map((s) => s.id))) },
      measure,
    );
    expect(layout.height).toBeGreaterThan(STORY_MIN_HEIGHT);
    const footer = layout.ops.at(-1);
    expect(footer).toMatchObject({ kind: "text", text: "Powered by Social Dance Central", y: layout.height - 68 });
    // Nothing is drawn past the bottom edge.
    for (const op of layout.ops) expect(op.y).toBeLessThanOrEqual(layout.height);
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
