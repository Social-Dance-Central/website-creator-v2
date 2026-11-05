import { describe, expect, it } from "vitest";
import { toSchedule } from "@/lib/public/schedule";
import type { CanvasOp, CanvasTheme, MeasureText } from "@/lib/public/schedule-canvas";
import { parsePosterLayout } from "../poster-layout";
import { layoutDayPoster } from "../schedule-poster/fit";
import {
  MIN_SCALE,
  POSTER_SIZES,
  dayItems,
  posterDate,
  type PosterFormat,
  type PosterInput,
} from "../schedule-poster/model";
import { geometry } from "../schedule-poster/paint";

/** 0.5em per character: deterministic stand-in for canvas measureText. */
const measure: MeasureText = (text, font) => text.length * Number(/(\d+)px/.exec(font)?.[1] ?? 10) * 0.5;

const theme: CanvasTheme = { background: "rgb(0, 0, 0)", gradientEnd: "rgb(17, 17, 17)", glow: "rgb(0, 255, 255)", card: "rgb(17, 17, 17)", text: "#fff", cardText: "#eee", muted: "#999", accent: "#f0f", primary: "#0a84ff", headingFont: "H", bodyFont: "B" };

interface RawSession { id: string; title: string; artists?: string; start: string; end?: string; roomId?: string; categoryId?: string; location?: string; track?: string }

const CATEGORIES = [
  { id: "ws", label: "Workshops", color: "#4B36A0" },
  { id: "adv", label: "Special adventure" },
  { id: "party", label: "Party", color: "#762D76" },
];

function build(sessions: RawSession[], extra: Record<string, unknown> = {}): PosterInput {
  const schedule = toSchedule({
    days: [{ id: "fri", label: "Friday", date: "2026-11-27" }],
    rooms: [{ id: "r1", name: "Room 1" }, { id: "r2", name: "Room 2" }],
    categories: CATEGORIES,
    sessions: sessions.map((s) => ({ dayId: "fri", artists: "", roomId: "r1", ...s })),
    ...extra,
  });
  const day = schedule.days[0];
  if (!day) throw new Error("no day");
  return { day, schedule, theme, eyebrow: "Fest 2026", categoryColor: (c) => c.color };
}

/** `n` sessions 20 minutes apart, cycling the categories. */
function many(n: number, withCategories = true): RawSession[] {
  return Array.from({ length: n }, (_, i) => {
    const m = 8 * 60 + i * 20;
    const at = (x: number) => `${String(Math.floor(x / 60) % 24).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
    return {
      id: `s${String(i)}`,
      title: `Workshop number ${String(i)}`,
      artists: "Ana & Leo",
      start: at(m),
      end: at(m + 15),
      categoryId: withCategories ? ["ws", "adv", "party"][i % 3] : undefined,
    };
  });
}

/** The table's rows in time order (the plan's blocks flattened), each a list of session ids in room order. */
const dayRows = (input: PosterInput) =>
  dayItems(input).flatMap((item) => item.block.rows.map((row) => row.cells.map((cell) => cell.session)));

const texts = (ops: CanvasOp[]) => ops.flatMap((op) => (op.kind === "text" ? [op] : []));
const textOf = (ops: CanvasOp[]) => texts(ops).map((t) => t.text);
const cells = (ops: CanvasOp[]) =>
  ops.filter((op): op is Extract<CanvasOp, { kind: "rect" }> => op.kind === "rect" && op.alpha === 0.92);
/** Category pills: fully opaque rounded rects that are not cells (r = h / 2). */
const pills = (ops: CanvasOp[]) =>
  ops.filter((op): op is Extract<CanvasOp, { kind: "rect" }> => op.kind === "rect" && op.alpha === undefined && op.r === op.h / 2);
const pageOps = (input: PosterInput, format: PosterFormat = "post", page = 0) =>
  layoutDayPoster(input, measure, POSTER_SIZES[format]).pages[page]?.layout.ops ?? [];

describe("layoutDayPoster: structure", () => {
  it("defaults to the 4:5 post, with the story as the other format", () => {
    expect(POSTER_SIZES.post).toEqual({ width: 1080, height: 1350 });
    expect(POSTER_SIZES.story).toEqual({ width: 1080, height: 1920 });
  });

  it("writes the stock title and the date line in the site's language; English input is unchanged", () => {
    const base = build(many(3));
    const english = textOf(pageOps({ ...base, language: "en" }));
    expect(english).toContain("SCHEDULE");
    expect(english).toContain("27 NOVEMBER");
    expect(textOf(pageOps({ ...base, language: "en" }))).toEqual(textOf(pageOps(base)));
    const spanish = textOf(pageOps({ ...base, language: "es" }));
    expect(spanish).toContain("HORARIO");
    expect(spanish).toContain("27 DE NOVIEMBRE");
    expect(spanish).not.toContain("SCHEDULE");
    expect(textOf(pageOps({ ...base, language: "ca" }))).toContain("27 DE NOVEMBRE");
    // A title the admin wrote is theirs: drawn as written whatever the language.
    const custom = { ...base, language: "es", layout: parsePosterLayout({ header: { title: "SCHEDULE" } }).layout };
    expect(textOf(pageOps(custom))).toContain("HORARIO");
    const own = { ...base, language: "es", layout: parsePosterLayout({ header: { title: "FESTIVAL" } }).layout };
    expect(textOf(pageOps(own))).toContain("FESTIVAL");
  });

  it("centres the title SCHEDULE, then the day, then its date; no festival-name line above the title", () => {
    const ops = pageOps(build(many(3)));
    const t = texts(ops);
    const title = t.find((x) => x.text === "SCHEDULE");
    const day = t.find((x) => x.text === "FRIDAY");
    const date = t.find((x) => x.text === "27 NOVEMBER");
    expect(title?.align).toBe("center");
    expect(title?.x).toBe(540);
    expect(day?.y).toBeGreaterThan(title?.y ?? 0);
    expect(date?.y).toBeGreaterThan(day?.y ?? 0);
    // The app name only appears in the footer (below the table), never above the title.
    const name = t.find((x) => x.text === "FEST 2026");
    expect(name?.align).toBe("left");
    expect(name?.y).toBeGreaterThan(1200);
  });

  it("lists the day in plain time order across categories, with no category bands", () => {
    const input = build([
      { id: "a", title: "A", start: "09:00", categoryId: "party" },
      { id: "b", title: "B", start: "10:00" },
      { id: "c", title: "C", start: "11:00", categoryId: "ws" },
      { id: "d", title: "D", start: "12:00", categoryId: "party" },
      { id: "e", title: "E", start: "08:00", categoryId: "adv" },
    ]);
    expect(dayRows(input).map((r) => r.map((x) => x.id))).toEqual([["e"], ["a"], ["b"], ["c"], ["d"]]);
    const ops = pageOps(input);
    const titles = texts(ops).filter((t) => /^[A-E]$/.test(t.text));
    expect(titles.map((t) => t.text)).toEqual(["E", "A", "B", "C", "D"]);
    for (let i = 1; i < titles.length; i++) expect(titles[i]?.y ?? 0).toBeGreaterThan(titles[i - 1]?.y ?? 0);
    expect(textOf(ops)).not.toContain("WORKSHOPS");
    expect(textOf(ops)).not.toContain("OTHER");
    expect(ops.some((op) => op.kind === "rect" && op.w === 936)).toBe(false);
    expect(cells(ops)).toHaveLength(10); // 5 rows × (time cell + content cell)
  });

  it("draws no pills and no 'Other' label when no session that day has a category", () => {
    const ops = pageOps(build(many(4, false)));
    expect(pills(ops)).toHaveLength(0);
    expect(textOf(ops)).not.toContain("OTHER");
    expect(cells(ops)).toHaveLength(8); // 4 rows × (time cell + content cell)
  });

  it("tags each session with its category as a pill in the category colour (the site's primary when it has none), none without a category", () => {
    const ops = pageOps(build([
      { id: "a", title: "A", start: "10:00", categoryId: "ws" },
      { id: "b", title: "B", start: "11:00", categoryId: "adv" },
      { id: "c", title: "C", start: "12:00" },
    ]));
    const tags = pills(ops);
    expect(tags).toHaveLength(2);
    expect(tags[0]?.fill).toBe("#4B36A0");
    expect(tags[1]?.fill).toBe(theme.primary);
    const label = texts(ops).find((x) => x.text === "Workshops");
    expect(label?.fill).toBe("#ffffff");
    expect(label?.align).toBe("center");
    expect(label?.x).toBe((tags[0]?.x ?? 0) + (tags[0]?.w ?? 0) / 2);
    expect(textOf(ops)).toContain("Special adventure");
    // On a full-width cell the pill sits at the right edge, inside the cell, vertically centred.
    const [, content] = cells(ops);
    const pill = tags[0];
    if (!content || !pill) throw new Error("cells");
    expect(pill.x + pill.w).toBe(content.x + content.w - 16);
    expect(pill.x).toBeGreaterThan(content.x + content.w / 2);
    expect(Math.abs(pill.y + pill.h / 2 - (content.y + content.h / 2))).toBeLessThan(1);
    // The title is centred in the column left of the pill, not under it.
    const title = texts(ops).find((x) => x.text === "A");
    expect((title?.x ?? 0) + 15).toBeLessThan(pill.x);
  });

  it("stacks the pill under the text in a narrow (shared) cell", () => {
    const rooms = [{ id: "r1", name: "Room 1" }, { id: "r2", name: "Room 2" }, { id: "r3", name: "Room 3" }];
    const ops = pageOps(build([
      { id: "a", title: "A", start: "10:00", roomId: "r1", categoryId: "ws" },
      { id: "b", title: "B", start: "10:00", roomId: "r2", categoryId: "party" },
      { id: "c", title: "C", start: "10:00", roomId: "r3", categoryId: "adv" },
    ], { rooms }));
    const tags = pills(ops);
    expect(tags).toHaveLength(3);
    const [, c1, c2, c3] = cells(ops);
    const meta = texts(ops).find((x) => x.text === "Room 1");
    const pill = tags[0];
    if (!c1 || !c2 || !c3 || !pill || !meta) throw new Error("cells");
    expect(pill.x + pill.w / 2).toBe(c1.x + c1.w / 2);
    expect(pill.y).toBeGreaterThan(meta.y);
    expect(pill.y + pill.h).toBeLessThanOrEqual(c1.y + c1.h - 16);
    expect(tags.map((t) => t.fill)).toEqual(["#4B36A0", "#762D76", theme.primary]);
  });

  it("writes a muted 'place · track' line under the artists; only the track with one room, nothing without either", () => {
    const multi = pageOps(build([{ id: "a", title: "A", artists: "Ana", start: "10:00", roomId: "r2", track: "Partner" }]));
    const meta = texts(multi).find((x) => x.text === "Room 2 · Partner");
    expect(meta?.fill).toBe(theme.muted);
    expect(meta?.y).toBeGreaterThan(texts(multi).find((x) => x.text === "Ana")?.y ?? 0);
    const oneRoom = build([{ id: "a", title: "A", start: "10:00", track: "Partner" }], { rooms: [{ id: "r1", name: "Room 1" }] });
    expect(textOf(pageOps(oneRoom))).toContain("Partner");
    expect(textOf(pageOps(oneRoom))).not.toContain("Room 1 · Partner");
    const bare = build([{ id: "a", title: "A", start: "10:00" }], { rooms: [{ id: "r1", name: "Room 1" }] });
    expect(texts(pageOps(bare)).filter((x) => x.fill === theme.muted && x.y < 1200)).toHaveLength(1); // the date only
  });

  it("makes each session a row of two cells: a fixed-width time cell with the time centred both ways, and a centred content cell", () => {
    const ops = pageOps(build([{ id: "a", title: "Hear it", artists: "Jaden", start: "18:00", end: "20:00", categoryId: "ws" }]));
    const [time, content] = cells(ops);
    expect(time).toBeDefined();
    expect(content).toBeDefined();
    if (!time || !content) return;
    expect(time.x).toBe(72);
    expect(time.w).toBeLessThan(Math.round(936 * 0.28)); // auto width: just the stacked range, not the old 28%
    expect(content.x).toBeGreaterThan(time.x + time.w); // a gap between the cells
    expect(content.x + content.w).toBe(72 + 936);
    expect(content.y).toBe(time.y);
    expect(content.h).toBe(time.h);

    // The range is stacked on two lines, both centred in the cell, the pair vertically centred.
    const start = texts(ops).find((x) => x.text === "18:00-");
    const end = texts(ops).find((x) => x.text === "20:00");
    expect(start?.align).toBe("center");
    expect(start?.x).toBe(time.x + time.w / 2);
    expect(end?.x).toBe(time.x + time.w / 2);
    expect(end?.y).toBeGreaterThan(start?.y ?? 0);
    expect(Math.abs(((start?.y ?? 0) + (end?.y ?? 0)) / 2 - (time.y + time.h / 2))).toBeLessThan(time.h / 4);

    const title = texts(ops).find((x) => x.text === "Hear it");
    const artists = texts(ops).find((x) => x.text === "Jaden");
    expect(title?.align).toBe("center");
    // Centred in the text column left of the category pill (the pill takes the cell's right edge).
    const pill = pills(ops)[0];
    expect(pill).toBeDefined();
    expect(title?.x).toBe(content.x + 16 + ((pill?.x ?? 0) - 12 - (content.x + 16)) / 2);
    expect(artists?.x).toBe(title?.x);
    expect(artists?.y).toBeGreaterThan(title?.y ?? 0);
    // Artists in a lighter weight than the title.
    expect(title?.font).toMatch(/^700 /);
    expect(artists?.font).toMatch(/^500 /);
  });

  it("puts sessions that start at the same time in different rooms side by side on ONE row, in room order", () => {
    const ops = pageOps(build([
      { id: "c", title: "Zouk", artists: "Cat", start: "10:00", end: "11:00", roomId: "r3", categoryId: "ws" },
      { id: "a", title: "Bachata", artists: "Ana", start: "10:00", end: "11:00", roomId: "r1", categoryId: "ws" },
      { id: "b", title: "Salsa", artists: "Bea", start: "10:00", end: "11:00", roomId: "r2", categoryId: "ws" },
      { id: "d", title: "Kizomba", artists: "Dan", start: "11:00", end: "12:00", roomId: "r1", categoryId: "ws" },
    ], { rooms: [{ id: "r1", name: "Room 1" }, { id: "r2", name: "Room 2" }, { id: "r3", name: "Room 3" }] }));
    const all = cells(ops);
    // 2 rows: [time | Bachata | Salsa | Zouk] and [time | Kizomba].
    expect(all).toHaveLength(6);
    const [time, c1, c2, c3, time2, c4] = all;
    if (!time || !c1 || !c2 || !c3 || !time2 || !c4) throw new Error("cells");
    for (const c of [c1, c2, c3]) {
      expect(c.y).toBe(time.y);
      expect(c.h).toBe(time.h);
    }
    expect(c1.x).toBeGreaterThan(time.x + time.w);
    expect(c2.x).toBeGreaterThan(c1.x + c1.w);
    expect(c3.x).toBeGreaterThan(c2.x + c2.w);
    expect(c3.x + c3.w).toBe(72 + 936);
    expect(c1.w).toBe(c2.w);
    expect(Math.abs(c3.w - c1.w)).toBeLessThanOrEqual(2);
    expect(time2.y).toBeGreaterThan(time.y + time.h);
    expect(c4.x + c4.w).toBe(72 + 936);

    const t = texts(ops);
    const titleX = (text: string) => t.find((x) => x.text === text)?.x ?? -1;
    expect(titleX("Bachata")).toBe(c1.x + c1.w / 2);
    expect(titleX("Salsa")).toBe(c2.x + c2.w / 2);
    expect(titleX("Zouk")).toBe(c3.x + c3.w / 2);
    // Alone in its row: wide cell, so the pill sits on the right and the title centres in the column left of it.
    expect(titleX("Kizomba")).toBeLessThan(c4.x + c4.w / 2);
    expect(titleX("Kizomba")).toBeGreaterThan(c4.x);
    // One shared time cell for the slot; every cell names its room.
    expect(t.filter((x) => x.text === "10:00-")).toHaveLength(1);
    expect(textOf(ops)).toEqual(expect.arrayContaining(["Room 1", "Room 2", "Room 3"]));
  });

  it("shares a row with a session starting ≤30 min into it: its cell lowered, an earlier end raised, the time column split per start", () => {
    const ops = pageOps(build([
      { id: "a", title: "Boost", artists: "Aaron", start: "18:00", end: "19:00", roomId: "r2", categoryId: "ws" },
      { id: "b", title: "Add Dance", artists: "Diego", start: "18:30", end: "19:30", roomId: "r1", categoryId: "ws" },
      { id: "c", title: "Rumble", artists: "Mads", start: "21:00", end: "22:00", roomId: "r1", categoryId: "ws" },
    ]));
    expect(dayRows(build([
      { id: "a", title: "A", start: "18:00", end: "19:00", roomId: "r2" },
      { id: "b", title: "B", start: "18:30", end: "19:30", roomId: "r1" },
      { id: "c", title: "C", start: "19:01", end: "20:00", roomId: "r2" },
    ])).map((r) => r.map((x) => x.id))).toEqual([["b", "a"], ["c"]]);
    const all = cells(ops);
    // Time column [18:00 | 18:30] + Add Dance (r1) + Boost (r2); then [time | Rumble].
    expect(all).toHaveLength(6);
    const [mark1, mark2, lowered, early] = all;
    if (!mark1 || !mark2 || !lowered || !early) throw new Error("cells");
    // The later start sits 30 min × 3px lower; the earlier end stops 30 min × 3px short of the row bottom.
    expect(early.y).toBe(mark1.y);
    expect(lowered.y).toBe(early.y + 90);
    expect(early.y + early.h).toBe(lowered.y + lowered.h - 90);
    // The legend: "18:00" from the top to where the 18:30 cell begins, "18:30" from there to the bottom (a cell gap between).
    expect(mark1.y + mark1.h).toBe(lowered.y - 5);
    expect(mark2.y).toBe(lowered.y + 5);
    expect(mark2.y + mark2.h).toBe(lowered.y + lowered.h);
    const t = texts(ops);
    const mark = (text: string) => t.find((x) => x.text === text && x.align === "center" && x.x === mark1.x + mark1.w / 2);
    expect(mark("18:00")?.y).toBeLessThan(mark1.y + mark1.h);
    expect(mark("18:30")?.y).toBeGreaterThan(mark2.y);
    expect(textOf(ops)).not.toContain("18:00-19:30");
    // No small start labels above the cells; each cell prints its own time.
    expect(t.some((x) => x.align === "left" && x.text === "18:30")).toBe(false);
    expect(textOf(ops)).toEqual(expect.arrayContaining(["18:30-19:30", "18:00-19:00"]));
    expect(t.filter((x) => x.text === "21:00-")).toHaveLength(1);
  });

  it("chains overlapping staggered rows into one block: a time legend per start, shared room columns, the next row rising by the overlap", () => {
    // Bachata Beyond Friday: rooms staggered by 30 min, slots 15 min apart, then a clean break.
    const ops = pageOps(build([
      { id: "boost", title: "Boost", artists: "Aaron", start: "18:00", end: "19:00", roomId: "r2", categoryId: "ws" },
      { id: "dance", title: "Add Dance", artists: "Diego", start: "18:30", end: "19:30", roomId: "r1", categoryId: "ws" },
      { id: "move", title: "Movement", artists: "Ale", start: "19:15", end: "20:45", roomId: "r2", categoryId: "ws" },
      { id: "touch", title: "Touch", artists: "Lisa", start: "19:45", end: "20:45", roomId: "r1", categoryId: "ws" },
      { id: "rumble", title: "Rumble", artists: "Mads", start: "21:00", end: "22:00", roomId: "r1", categoryId: "ws" },
    ]));
    const all = cells(ops);
    // [18:00 | 18:30 | 19:15 | 19:45] + Add Dance, Boost, Touch, Movement; then [time | Rumble]: 4 + 4 + 2 cells.
    expect(all).toHaveLength(10);
    const [m1, m2, m3, m4, dance, boost, touch, move, time2] = all;
    if (!m1 || !m2 || !m3 || !m4 || !dance || !boost || !touch || !move || !time2) throw new Error("cells");
    expect(textOf(ops)).toEqual(expect.arrayContaining(["18:00", "18:30", "19:15", "19:45", "21:00-", "22:00", "18:00-19:00", "19:15-20:45"]));
    expect(textOf(ops)).not.toContain("18:00-20:45");
    // The legend tiles the block: each segment starts where its cells start (a cell gap between segments).
    expect(m1.y).toBe(boost.y);
    expect(m2.y).toBe(dance.y + 5);
    expect(m3.y).toBe(move.y + 5);
    expect(m4.y).toBe(touch.y + 5);
    expect(m4.y + m4.h).toBe(touch.y + touch.h);
    // Room 1 keeps the left slot in both rows, room 2 the right one.
    expect(dance.x).toBe(touch.x);
    expect(boost.x).toBe(move.x);
    expect(time2.y).toBeGreaterThan(m4.y + m4.h);
    // Each room's two cards sit their 15-min break apart (3px/min) plus the chained-row gap (the 10px row gap,
    // as the app adds its start label): the second row rose by the 15-min overlap.
    expect(move.y - (boost.y + boost.h)).toBe(45 + 10);
    expect(touch.y - (dance.y + dance.h)).toBe(45 + 10);
    // Segment texts are centred in their segment.
    const mark = (text: string) => texts(ops).find((x) => x.text === text && x.align === "center" && x.x === m1.x + m1.w / 2);
    expect(mark("19:15")?.y).toBeGreaterThan(m3.y);
    expect(mark("19:15")?.y).toBeLessThan(m3.y + m3.h);
    expect(texts(ops).some((x) => x.align === "left" && /^\d\d:\d\d$/.test(x.text))).toBe(false);
  });

  it("never lets two cards of one room touch or overlap, even back-to-back sessions in a chained block", () => {
    // Two rooms staggered by 30 min, each running back-to-back (no break): rows [A, B] and [C, D] chain.
    const backToBack = build([
      { id: "a", title: "A", start: "18:00", end: "19:00", roomId: "r1", categoryId: "ws" },
      { id: "b", title: "B", start: "18:30", end: "19:30", roomId: "r2", categoryId: "ws" },
      { id: "c", title: "C", start: "19:00", end: "20:00", roomId: "r1", categoryId: "ws" },
      { id: "d", title: "D", start: "19:30", end: "20:30", roomId: "r2", categoryId: "ws" },
    ]);
    for (const format of ["post", "story"] as const) {
      const ops = pageOps(backToBack, format);
      // Content cells only (the time column sits at the left padding).
      const content = cells(ops).filter((c) => c.x > 72);
      expect(content).toHaveLength(4);
      const byColumn = new Map<number, typeof content>();
      for (const c of content) byColumn.set(c.x, [...(byColumn.get(c.x) ?? []), c]);
      expect(byColumn.size).toBe(2);
      for (const column of byColumn.values()) {
        const sorted = [...column].sort((p, q) => p.y - q.y);
        for (let i = 1; i < sorted.length; i++) {
          const prev = sorted[i - 1];
          const next = sorted[i];
          if (!prev || !next) throw new Error("cells");
          // No break between them: exactly the 10px chained-row gap, never 0 (touching) or less.
          expect(next.y - (prev.y + prev.h)).toBe(10);
        }
      }
    }
  });

  it("keeps an all-rooms session and a second session in the same room on their own rows; different categories do share one", () => {
    const ops = pageOps(build([
      { id: "a", title: "A", start: "10:00", roomId: "r1", categoryId: "ws" },
      { id: "b", title: "B", start: "10:00", roomId: "all", categoryId: "ws" },
      { id: "c", title: "C", start: "11:00", roomId: "r1", categoryId: "ws" },
      { id: "d", title: "D", start: "11:00", roomId: "r1", categoryId: "ws" },
      { id: "e", title: "E", start: "12:00", roomId: "r1", categoryId: "ws" },
      { id: "f", title: "F", start: "12:00", roomId: "r2", categoryId: "party" },
    ]));
    // a | b | c | d on their own rows (4 × 2 cells), e+f one row (1 time + 2 cells).
    expect(cells(ops)).toHaveLength(11);
    expect(new Set(cells(ops).map((c) => c.y)).size).toBe(5);
    const e = texts(ops).find((x) => x.text === "E");
    const f = texts(ops).find((x) => x.text === "F");
    expect(e?.y).toBe(f?.y);
  });

  it("fits a day of three parallel workshop tracks on one image where one-per-row would split it", () => {
    const rooms = [{ id: "r1", name: "Room 1" }, { id: "r2", name: "Room 2" }, { id: "r3", name: "Room 3" }];
    const sessions: RawSession[] = [];
    for (let h = 0; h < 7; h++) {
      for (const [i, room] of rooms.entries()) {
        const at = (x: number) => `${String(x).padStart(2, "0")}:00`;
        sessions.push({ id: `s${String(h)}-${String(i)}`, title: `Workshop ${String(h)}${String(i)}`, artists: "Ana & Leo", start: at(10 + h), end: at(11 + h), roomId: room.id, categoryId: "ws" });
      }
    }
    const { pages, scale } = layoutDayPoster(build(sessions, { rooms }), measure, POSTER_SIZES.post);
    expect(pages).toHaveLength(1);
    expect(scale).toBeGreaterThanOrEqual(MIN_SCALE);
    const ops = pages[0]?.layout.ops ?? [];
    expect(cells(ops)).toHaveLength(7 * 4);
    expect(textOf(ops).filter((t) => t.startsWith("Workshop "))).toHaveLength(21);
  });

  it("cuts a single word wider than a narrow cell with an ellipsis instead of overflowing it", () => {
    const rooms = [{ id: "r1", name: "Room 1" }, { id: "r2", name: "Room 2" }, { id: "r3", name: "Room 3" }];
    const word = "Supercalifragilisticexpialidocious";
    const ops = pageOps(build([
      { id: "a", title: word, start: "10:00", roomId: "r1", categoryId: "ws" },
      { id: "b", title: "B", start: "10:00", roomId: "r2", categoryId: "ws" },
      { id: "c", title: "C", start: "10:00", roomId: "r3", categoryId: "ws" },
    ], { rooms }));
    const cell = cells(ops)[1];
    const line = texts(ops).find((x) => x.text.startsWith("Supercali"));
    expect(cell && line).toBeTruthy();
    if (!cell || !line) return;
    expect(line.text.endsWith("…")).toBe(true);
    expect(measure(line.text, line.font)).toBeLessThanOrEqual(cell.w);
  });

  it("wraps a long title over several centred lines and grows both cells to match", () => {
    const long = "Magical City Tour Through Amsterdam: Meet in Front of Central Station (14:30 at CanDance)";
    const ops = pageOps(build([{ id: "a", title: long, artists: "Guide", start: "14:30", categoryId: "adv" }]));
    const lines = texts(ops).filter((x) => long.includes(x.text) && x.text.length > 5);
    expect(lines.length).toBeGreaterThan(1);
    expect(new Set(lines.map((l) => l.x)).size).toBe(1);
    const [time, content] = cells(ops);
    expect(time?.h).toBe(content?.h);
    expect(content?.h).toBeGreaterThan(120);
  });

  it("shows the place only with more than one room or the session's own location", () => {
    const oneRoom = build([{ id: "a", title: "A", start: "10:00" }], { rooms: [{ id: "r1", name: "Room 1" }] });
    expect(textOf(pageOps(oneRoom))).not.toContain("Room 1");
    const located = build([{ id: "a", title: "A", start: "10:00", location: "Rooftop" }], { rooms: [{ id: "r1", name: "Room 1" }] });
    expect(textOf(pageOps(located))).toContain("Rooftop");
    const multi = build([{ id: "a", title: "A", start: "10:00", roomId: "r2" }]);
    const place = texts(pageOps(multi)).find((x) => x.text === "Room 2");
    expect(place).toBeDefined();
    expect(place?.align).toBe("center");
  });

  it("puts the logo (else the name) on the footer's left and the Social Dance Central logo on its right", () => {
    const withLogo = pageOps({ ...build(many(2)), images: { logo: { width: 400, height: 100 }, poweredBy: { width: 1920, height: 901 } } });
    const logo = withLogo.find((op) => op.kind === "image" && op.key === "logo");
    expect(logo && logo.kind === "image" ? logo.x : 0).toBe(72);
    // The logo is drawn full size — about 30% of the width (a 4:1 logo fills the 320px box) — and the table stops above it.
    expect(logo && logo.kind === "image" ? [logo.w, logo.h] : []).toEqual([320, 80]);
    const tall = pageOps({ ...build(many(2)), images: { logo: { width: 502, height: 287 } } }).find((op) => op.kind === "image" && op.key === "logo");
    expect(tall && tall.kind === "image" ? tall.h : 0).toBe(170);
    const logoTop = (tall && tall.kind === "image" ? tall.y : 0);
    for (const op of pageOps({ ...build(many(12)), images: { logo: { width: 502, height: 287 } } })) {
      if (op.kind === "rect") expect(op.y + op.h).toBeLessThanOrEqual(logoTop - 24 + 1);
    }
    expect(textOf(withLogo)).not.toContain("FEST 2026");
    // The SDC logo (the app footer's) sits bottom right, bottom-aligned with the page logo; no "Powered by" text.
    const sdc = withLogo.find((op) => op.kind === "image" && op.key === "poweredBy");
    expect(sdc && sdc.kind === "image" ? [sdc.x + sdc.w, sdc.h, sdc.y + sdc.h] : []).toEqual([1080 - 72, 96, (logo && logo.kind === "image" ? logo.y + logo.h : 0)]);
    expect(textOf(withLogo).some((x) => x.startsWith("Powered by"))).toBe(false);
  });

  it("uses the uploaded background under the share image's scrim, else the theme gradient", () => {
    const withBg = pageOps({ ...build(many(3)), images: { background: { width: 2000, height: 1000 } } });
    expect(withBg.some((op) => op.kind === "image" && op.key === "background" && op.w === 1080 && op.h === 1350)).toBe(true);
    expect(withBg.some((op) => op.kind === "scrim")).toBe(true);
    expect(withBg.some((op) => op.kind === "gradient")).toBe(false);
    const without = pageOps(build(many(3)));
    expect(without.some((op) => op.kind === "gradient")).toBe(true);
    expect(without.some((op) => op.kind === "scrim")).toBe(false);
  });

});

describe("layoutDayPoster: layout config", () => {
  const friday = (layout: PosterInput["layout"]) => ({
    ...build([
      { id: "tour", title: "Neon City Tour", artists: "Amsterdam", start: "15:00", end: "17:30", roomId: "all", categoryId: "adv" },
      { id: "boost", title: "Boost", artists: "Aaron", start: "18:00", end: "19:00", roomId: "r2", categoryId: "ws" },
      { id: "dance", title: "Add Dance", artists: "Diego", start: "18:30", end: "19:30", roomId: "r1", categoryId: "ws" },
      { id: "move", title: "Movement", artists: "Ale", start: "19:15", end: "20:45", roomId: "r2", categoryId: "ws", track: "Styles" },
      { id: "rumble", title: "Rumble", artists: "Mads", start: "21:00", end: "22:00", roomId: "r1", categoryId: "ws" },
      { id: "party", title: "Party", artists: "DJ", start: "22:15", end: "04:00", roomId: "all", categoryId: "party" },
    ]),
    layout,
  });
  const L = (over: Record<string, unknown>) => parsePosterLayout(over).layout;

  it("track headers match the app: on by default, read from any row of the block (not only its first), off only when the layout says so", () => {
    // Sunday of the festival fixture: the tracks sit on later rows of the block, none on its first.
    const sunday = (layout?: PosterInput["layout"]) => {
      const sessions = [
        { id: "u1", title: "Warm-up", start: "11:00", end: "12:00", roomId: "r1", categoryId: "ws" },
        { id: "u2", title: "Shadow", start: "11:30", end: "12:30", roomId: "r2", categoryId: "ws" },
        { id: "u3", title: "Combos", start: "11:45", end: "13:00", roomId: "r1", categoryId: "ws", track: "Advanced" },
        { id: "u4", title: "Sensual", start: "12:15", end: "13:15", roomId: "r2", categoryId: "ws", track: "Sensual" },
      ];
      return { ...build(sessions), layout };
    };
    const items = dayItems(sunday());
    expect(items[0]?.block.rows.length).toBeGreaterThan(1);
    expect(items[0]?.block.rows[0]?.cells.some((c) => c.session.track)).toBe(false);
    expect(items[0]?.block.tracks).toEqual(["Advanced", "Sensual"]);
    expect(textOf(pageOps(sunday()))).toEqual(expect.arrayContaining(["ADVANCED", "SENSUAL"]));
    // A layout can still turn them off explicitly.
    const off = L({ trackHeaders: { enabled: false } });
    expect(dayItems(sunday(off))[0]?.block.tracks).toBeUndefined();
    expect(textOf(pageOps(sunday(off)))).not.toContain("ADVANCED");
  });

  it("an uncoloured category is drawn in the site's primary colour, not the theme accent", () => {
    const ops = pageOps(build([{ id: "a", title: "A", start: "10:00", categoryId: "adv" }]));
    expect(pills(ops).map((t) => t.fill)).toEqual([theme.primary]);
    expect(theme.primary).not.toBe(theme.accent);
  });

  it("'rows' mode: one row per start, cells fixed to their room column, a lone room-1 class in the left half, all-rooms full width", () => {
    const ops = pageOps(friday(L({ grid: { mode: "rows" } })));
    const all = cells(ops);
    // Every row: a time cell + its cells, no block merging → 6 time cells + 6 content cells.
    expect(all).toHaveLength(12);
    const content = (title: string) => {
      const t = texts(ops).find((x) => x.text === title);
      return all.find((c) => c.x > 72 + 20 && t && t.y > c.y && t.y < c.y + c.h);
    };
    const boost = content("Boost");
    const dance = content("Add Dance");
    const tour = content("Neon City Tour");
    const rumble = content("Rumble");
    if (!boost || !dance || !tour || !rumble) throw new Error("cells");
    // Room 2 takes the right half, room 1 the left half, both of the same width; all-rooms spans the width.
    expect(boost.x).toBeGreaterThan(dance.x);
    expect(boost.x + boost.w).toBe(72 + 936);
    expect(Math.abs(dance.w - boost.w)).toBeLessThanOrEqual(1); // the last cell absorbs the rounding
    expect(rumble.x).toBe(dance.x);
    expect(rumble.w).toBe(dance.w);
    expect(tour.x + tour.w).toBe(72 + 936);
    expect(tour.w).toBeGreaterThan(dance.w * 1.9);
    // Rows in time order, no rise, no own-time line (the time column says it all).
    expect(boost.y).toBeLessThan(dance.y);
    expect(dance.y).toBeGreaterThanOrEqual(boost.y + boost.h);
    expect(textOf(ops)).not.toContain("18:00");
    expect(textOf(ops)).toContain("18:00-");
  });

  it("bands: a full-width bar with the group's label where the group of the category changes; track headers per column", () => {
    const ops = pageOps(friday(L({
      grid: { mode: "rows" },
      bands: { groups: [{ label: "Special adventure", categories: ["adv"] }, { label: "Workshops", categories: ["ws", "party"] }], fill: "#4a1a6b" },
      trackHeaders: { enabled: true, fill: "#4a1a6b" },
    })));
    const bars = ops.filter((op): op is Extract<CanvasOp, { kind: "rect" }> => op.kind === "rect" && op.fill === "#4a1a6b");
    // Two bands (adventure, then workshops — the party stays in the workshops group) + one track bar.
    expect(bars.filter((b) => b.w === 936)).toHaveLength(2);
    expect(textOf(ops)).toEqual(expect.arrayContaining(["SPECIAL ADVENTURE", "WORKSHOPS", "STYLES"]));
    const band = (text: string) => texts(ops).find((x) => x.text === text);
    expect(band("SPECIAL ADVENTURE")?.align).toBe("left");
    expect(band("SPECIAL ADVENTURE")?.y).toBeLessThan(band("WORKSHOPS")?.y ?? 0);
    // The track bar sits in room 2's column (right half) just above the Movement cell.
    const track = bars.find((b) => b.w < 936);
    const move = texts(ops).find((x) => x.text === "Movement");
    expect(track && move ? track.x + track.w === 72 + 936 && track.y < move.y : false).toBe(true);
  });

  it("text time column with a spaced separator, outlined cards without pills, a day-only glowing header, no footer, solid background", () => {
    const ops = pageOps({ ...friday(L({
      header: { title: "", showDate: false, glow: true, dayColor: "#dff6ff" },
      timeColumn: { style: "text", separator: " - " },
      cell: { style: "outline", border: "#7a2fa0", fill: "#0a0a14", showPill: false, showPlace: false },
      footer: { logos: false },
      background: { color: "#050510" },
    })), images: { logo: { width: 502, height: 287 }, poweredBy: { width: 1920, height: 901 } } });
    expect(textOf(ops)).not.toContain("SCHEDULE");
    expect(textOf(ops)).not.toContain("27 NOVEMBER");
    expect(texts(ops).find((x) => x.text === "FRIDAY")?.fill).toBe("#dff6ff");
    expect(ops.filter((op) => op.kind === "glow")).toHaveLength(1); // the day's glow, no backdrop glow on a solid colour
    expect(ops[0]).toMatchObject({ kind: "rect", fill: "#050510", w: 1080 });
    // Times read "18:00 - 19:00" in the column as plain text (no 0.92-alpha time cells) and no pills.
    expect(textOf(ops)).toContain("18:00 - 19:00");
    expect(cells(ops)).toHaveLength(0);
    expect(pills(ops)).toHaveLength(0);
    const outlined = ops.filter((op): op is Extract<CanvasOp, { kind: "rect" }> => op.kind === "rect" && op.stroke === "#7a2fa0");
    expect(outlined.length).toBeGreaterThanOrEqual(6);
    expect(outlined[0]?.fill).toBe("#0a0a14");
    expect(ops.some((op) => op.kind === "image")).toBe(false);
  });

  it("swaps the theme fonts for the layout's Google Fonts families", () => {
    const ops = pageOps(friday(L({ fonts: { heading: "Oswald", body: "Nunito Sans" } })));
    expect(texts(ops).find((x) => x.text === "FRIDAY")?.font).toContain("Oswald");
    expect(texts(ops).find((x) => x.text === "Boost")?.font).toContain("Nunito Sans");
  });
});

describe("layoutDayPoster: fit", () => {
  it.each<PosterFormat>(["post", "story"])("is exactly the %s size, every page", (format) => {
    const size = POSTER_SIZES[format];
    for (const input of [build(many(2)), build(many(18)), build(many(90))]) {
      for (const page of layoutDayPoster(input, measure, size).pages) {
        expect(page.layout.width).toBe(size.width);
        expect(page.layout.height).toBe(size.height);
      }
    }
  });

  it("keeps full size for a short day and shrinks the scale as sessions grow, until it splits", () => {
    const runs = [2, 4, 6, 8].map((n) => layoutDayPoster(build(many(n)), measure, POSTER_SIZES.post));
    const scales = runs.map((r) => r.scale);
    expect(scales[0]).toBe(1);
    for (let i = 1; i < scales.length; i++) expect(scales[i] ?? 0).toBeLessThanOrEqual(scales[i - 1] ?? 0);
    expect(Math.min(...scales)).toBeGreaterThanOrEqual(MIN_SCALE);
    expect(runs.find((r) => r.pages.length === 1 && r.scale < 1)).toBeDefined();
    const split = layoutDayPoster(build(many(40)), measure, POSTER_SIZES.post);
    expect(split.pages.length).toBeGreaterThan(1);
    expect(split.scale).toBeGreaterThanOrEqual(MIN_SCALE);
  });

  it("splits into pages that keep the title SCHEDULE and number the day, each session on exactly one page", () => {
    const { pages } = layoutDayPoster(build(many(40)), measure, POSTER_SIZES.post);
    const n = pages.length;
    expect(pages.map((p) => p.label)).toEqual(pages.map((_, i) => `FRIDAY ${String(i + 1)}/${String(n)}`));
    for (const page of pages) {
      expect(textOf(page.layout.ops)).toContain("SCHEDULE");
      expect(textOf(page.layout.ops)).toContain(page.label);
    }
    const titles = pages.flatMap((p) => textOf(p.layout.ops)).filter((t) => t.startsWith("Workshop number"));
    expect(titles).toHaveLength(40);
    expect(new Set(titles).size).toBe(40);
  });

  it("never draws outside the canvas or into the footer, whatever the content", () => {
    for (const format of ["post", "story"] as const) {
      const size = POSTER_SIZES[format];
      const footerTop = size.height - (format === "story" ? 110 : 64) - 70;
      for (const input of [build(many(1)), build(many(12)), build(many(25)), build(many(60, false)), build(staggeredDay())]) {
        for (const page of layoutDayPoster(input, measure, size).pages) {
          for (const op of page.layout.ops) {
            if (op.kind === "rect") {
              expect(op.y + op.h).toBeLessThanOrEqual(footerTop + 40);
              expect(op.y).toBeGreaterThanOrEqual(0);
              expect(op.x + op.w).toBeLessThanOrEqual(size.width);
            } else if (op.kind === "text") {
              expect(op.y).toBeGreaterThanOrEqual(0);
              // Table / header text stays above the footer; only the footer's own name line sits on its baseline.
              if (op.y !== size.height - (format === "story" ? 110 : 64)) expect(op.y).toBeLessThanOrEqual(footerTop + 40);
            }
          }
        }
      }
    }
  });

  it("clamps very long titles instead of overflowing", () => {
    const long = "word ".repeat(200).trim();
    const ops = pageOps(build([{ id: "a", title: long, start: "10:00", categoryId: "ws" }]));
    const lines = textOf(ops).filter((x) => x.startsWith("word"));
    expect(lines.length).toBeLessThanOrEqual(4);
    expect(lines.some((l) => l.endsWith("…"))).toBe(true);
  });
});

/** "HH:MM" for minutes since midnight. */
const hhmm = (x: number) => `${String(Math.floor(x / 60) % 24).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;

/**
 * The re-audit's probe day: room 1 hourly 12:00-12:55, room 2 hourly 12:20-13:15, until 23:00 —
 * every row staggers into the one above, so the plan chains the whole day into ONE block of 11 rows.
 */
function staggeredDay(): RawSession[] {
  return Array.from({ length: 11 }, (_, i) => {
    const h = (12 + i) * 60;
    return [
      { id: `a${String(i)}`, title: `Room A ${String(i)}`, artists: "Ana & Leo", start: hhmm(h), end: hhmm(h + 55), roomId: "r1", categoryId: "ws" },
      { id: `b${String(i)}`, title: `Room B ${String(i)}`, artists: "Ana & Leo", start: hhmm(h + 20), end: hhmm(h + 75), roomId: "r2", categoryId: "ws" },
    ];
  }).flat();
}

/** Deterministic PRNG (mulberry32): the generated days are the same on every run. */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SHAPES = ["staggered", "chained", "synchronized", "mixed"] as const;

/**
 * A random festival day (seeded) of one of four shapes: "staggered" (each room offset by up to
 * 29 min, random lengths and breaks), "chained" (rooms offset, back-to-back hourly slots: one
 * long block), "synchronized" (every room starts together) and "mixed" (staggered rooms with
 * all-rooms sessions, tracks and long artist lists in between). From 09:00 to at most 23:59.
 * Titles are short and unique ("S12") so each session can be found on the painted pages.
 */
function randomDay(seed: number): { sessions: RawSession[]; rooms: number; shape: (typeof SHAPES)[number] } {
  const rnd = seeded(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const shape = SHAPES[seed % SHAPES.length] ?? "staggered";
  const rooms = int(1, 4);
  const sessions: RawSession[] = [];
  const add = (start: number, end: number, roomId: string, extra: Partial<RawSession> = {}) => {
    const n = sessions.length;
    sessions.push({
      id: `g${String(n)}`,
      title: `S${String(n)}`,
      artists: rnd() < 0.7 ? "Ana & Leo" : "",
      start: hhmm(start),
      end: hhmm(end),
      roomId,
      categoryId: ["ws", "adv", "party", undefined][int(0, 3)],
      ...extra,
    });
  };
  const loose = shape === "staggered" || shape === "mixed";
  const step = int(10, 15);
  for (let r = 1; r <= rooms; r++) {
    let t = 9 * 60 + (shape === "synchronized" ? 0 : shape === "chained" ? (r - 1) * step : int(0, 29));
    while (t < 22 * 60 + 30) {
      const end = Math.min(t + (loose ? int(40, 100) : 60), 23 * 60 + 59);
      const extra = shape === "mixed" && rnd() < 0.3
        ? { track: ["Bachata", "Kizomba", "Zouk"][int(0, 2)], artists: "Ana & Leo & Mia & Tom & Kim & Joe & Eva & Max & Ola & Tiago" }
        : {};
      add(t, end, `r${String(r)}`, extra);
      t = end + (loose ? int(0, 20) : 0);
    }
  }
  if (shape === "mixed") {
    const n = int(1, 3);
    for (let i = 0; i < n; i++) {
      const at = int(10, 21) * 60;
      add(at, at + 30, "all");
    }
  }
  return { sessions, rooms, shape };
}

/** Rooms r1..rN for `build`. */
const roomsOf = (n: number) => ({ rooms: Array.from({ length: n }, (_, i) => ({ id: `r${String(i + 1)}`, name: `Room ${String(i + 1)}` })) });

/**
 * The poster's invariant: every page is exactly the canvas; nothing is painted outside it; the
 * table (cells, pills, bands, track headers, time cells and their text) stays above the
 * footer's limit; and every session's title is painted exactly once over all pages.
 */
function expectPosterInvariant(input: PosterInput, format: PosterFormat, titles: string[]) {
  const size = POSTER_SIZES[format];
  const L = input.layout;
  const geo = geometry(size, L && !L.footer.logos ? "none" : input.images?.logo ? "logo" : "name");
  const { pages, scale } = layoutDayPoster(input, measure, size);
  expect(scale).toBeGreaterThanOrEqual(MIN_SCALE);
  expect(scale).toBeLessThanOrEqual(1);
  for (const page of pages) {
    expect(page.layout.width).toBe(size.width);
    expect(page.layout.height).toBe(size.height);
    for (const op of page.layout.ops) {
      if (op.kind === "rect" || op.kind === "image") {
        expect(op.x).toBeGreaterThanOrEqual(0);
        expect(op.y).toBeGreaterThanOrEqual(0);
        expect(op.x + op.w).toBeLessThanOrEqual(size.width);
        expect(op.y + op.h).toBeLessThanOrEqual(size.height);
        // Table rects (everything but a full-canvas backdrop) end above the footer's limit.
        if (op.kind === "rect" && !(op.w === size.width && op.h === size.height)) expect(op.y + op.h).toBeLessThanOrEqual(geo.limit);
      } else if (op.kind === "text") {
        expect(op.x).toBeGreaterThanOrEqual(0);
        expect(op.x).toBeLessThanOrEqual(size.width);
        expect(op.y).toBeGreaterThanOrEqual(0);
        // Header and table text sits above the limit; only the footer's own name line sits on the footer baseline.
        if (op.y !== geo.footerY) expect(op.y).toBeLessThanOrEqual(geo.limit);
      }
    }
  }
  const painted = pages.flatMap((p) => textOf(p.layout.ops));
  for (const title of titles) expect(painted.filter((t) => t === title), title).toHaveLength(1);
}

describe("layoutDayPoster: overflow (a chained staggered day)", () => {
  it("the probe day is ONE block of 11 rows in the plan", () => {
    const items = dayItems(build(staggeredDay()));
    expect(items).toHaveLength(1);
    expect(items[0]?.block.rows).toHaveLength(11);
  });

  it.each<PosterFormat>(["post", "story"])("never paints a one-block day past the footer (%s): it shrinks, then splits the block at row boundaries", (format) => {
    const input = build(staggeredDay());
    expectPosterInvariant(input, format, staggeredDay().map((s) => s.title));
    const { pages, scale } = layoutDayPoster(input, measure, POSTER_SIZES[format]);
    // Too tall for one full-size image: shrunk to the floor first, then split over numbered pages.
    expect(scale).toBeLessThan(1);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.map((p) => p.label)).toEqual(pages.map((_, i) => `FRIDAY ${String(i + 1)}/${String(pages.length)}`));
    // Each page's time column starts at that page's first start (the continuation re-anchors its timeline).
    for (const page of pages.slice(1)) {
      const first = texts(page.layout.ops).find((t) => /^\d\d:\d\d$/.test(t.text));
      const firstCell = texts(page.layout.ops).find((t) => t.text.startsWith("Room "));
      expect(first?.y).toBeLessThan(firstCell?.y ?? 0);
    }
  });

  it("repeats a split block's track headers on its continuation page", () => {
    const sessions = staggeredDay().map((s) => ({ ...s, track: s.roomId === "r1" ? "Bachata" : "Kizomba" }));
    const { pages } = layoutDayPoster(build(sessions), measure, POSTER_SIZES.post);
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) expect(textOf(page.layout.ops)).toEqual(expect.arrayContaining(["BACHATA", "KIZOMBA"]));
  });

  it("keeps a chained block that already fits whole: one page", () => {
    const { pages } = layoutDayPoster(build(staggeredDay().slice(0, 6)), measure, POSTER_SIZES.story);
    expect(pages).toHaveLength(1);
  });

  // Property-style: random (seeded) staggered, chained, synchronized and mixed days, in every
  // format, in the stock, "rows" and largest-everything layouts.
  const MAXED = parsePosterLayout({
    header: { daySize: 200 },
    cell: { titleSize: 48, artistsSize: 40, padding: 48 },
    grid: { rowGap: 80, cellGap: 60 },
    timeColumn: { size: 60 },
    trackHeaders: { size: 40 },
    bands: { size: 60, groups: [{ label: "Classes", categories: ["ws", "adv"] }, { label: "Night", categories: ["party"] }] },
  }).layout;
  const LAYOUTS = { stock: undefined, rows: parsePosterLayout({ grid: { mode: "rows", minColumns: 2 } }).layout, maxed: MAXED };
  for (let seed = 1; seed <= 24; seed++) {
    const { sessions, rooms, shape } = randomDay(seed);
    it(`holds on generated day #${String(seed)} (${shape}, ${String(rooms)} room(s), ${String(sessions.length)} sessions)`, () => {
      for (const [name, layout] of Object.entries(LAYOUTS)) {
        for (const format of ["post", "story"] as const) {
          const input = { ...build(sessions, roomsOf(rooms)), layout };
          try {
            expectPosterInvariant(input, format, sessions.map((s) => s.title));
          } catch (error) {
            throw new Error(`${name} layout, ${format}: ${String(error)}`);
          }
        }
      }
    });
  }
});

describe("posterDate", () => {
  it("formats an ISO day date", () => {
    expect(posterDate("2026-11-27")).toBe("27 NOVEMBER");
    expect(posterDate("2026-01-05")).toBe("5 JANUARY");
    expect(posterDate(undefined)).toBe("");
    expect(posterDate("soon")).toBe("");
    expect(posterDate("2026-13-01")).toBe("");
    expect(posterDate("2026-02-31")).toBe("");
  });

  it("writes the date in the site's language", () => {
    expect(posterDate("2026-11-27", "en")).toBe("27 NOVEMBER");
    expect(posterDate("2026-11-27", "en-US")).toBe("27 NOVEMBER");
    expect(posterDate("2026-11-27", "es")).toBe("27 DE NOVIEMBRE");
    expect(posterDate("2026-03-01", "ca")).toBe("1 DE MARÇ");
    expect(posterDate("2026-11-27", "fr")).toBe("27 NOVEMBRE");
    expect(posterDate("2026-11-27", "de")).toBe("27. NOVEMBER");
    // Not a language tag: English.
    expect(posterDate("2026-11-27", "not a tag")).toBe("27 NOVEMBER");
  });
});
