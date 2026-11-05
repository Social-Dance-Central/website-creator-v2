import { describe, expect, it } from "vitest";
import { DEFAULT_POSTER_LAYOUT, parsePosterLayout, posterLayoutJson, posterLayoutOf } from "../poster-layout";

describe("parsePosterLayout", () => {
  it("fills every default from an empty object and keeps the overrides of a partial file", () => {
    expect(parsePosterLayout({})).toEqual({ layout: DEFAULT_POSTER_LAYOUT, errors: [] });
    const { layout, errors } = parsePosterLayout({
      header: { title: "", glow: true },
      grid: { mode: "rows" },
      timeColumn: { style: "text", separator: " - " },
      cell: { style: "outline", border: "#7a2fa0", showTime: false },
      bands: { groups: [{ label: "Workshops", categories: ["ws"] }] },
      footer: { logos: false },
      fonts: { heading: "Oswald" },
    });
    expect(errors).toEqual([]);
    expect(layout.header).toMatchObject({ title: "", glow: true, showDate: true, daySize: 64 });
    expect(layout.grid).toMatchObject({ mode: "rows", minColumns: 2, rowGap: 10 });
    expect(layout.timeColumn).toMatchObject({ style: "text", separator: " - " });
    // Width and size are absent by default: the poster sizes the time column itself (auto).
    expect(layout.timeColumn.width).toBeUndefined();
    expect(layout.timeColumn.size).toBeUndefined();
    expect(layout.cell).toMatchObject({ style: "outline", border: "#7a2fa0", showTime: false, showArtists: true });
    expect(layout.bands.groups).toEqual([{ label: "Workshops", categories: ["ws"] }]);
    expect(layout.footer.logos).toBe(false);
    expect(layout.fonts.heading).toBe("Oswald");
  });

  it("drops a wrong value (reported by path) and keeps the rest; a broken group falls back whole", () => {
    const { layout, errors } = parsePosterLayout({
      grid: { mode: "diagonal", minColumns: 3 },
      header: 5,
      cell: { style: "outline" },
      extra: true,
    });
    expect(errors).toContainEqual({ path: "grid.mode", reason: "choice" });
    expect(errors).toContainEqual({ path: "header", reason: "type" });
    expect(layout.grid).toMatchObject({ mode: "blocks", minColumns: 3 });
    expect(layout.header).toEqual(DEFAULT_POSTER_LAYOUT.header);
    expect(layout.cell.style).toBe("outline");
  });

  it("treats a non-object as the default layout with an error, and posterLayoutOf tolerates anything", () => {
    expect(parsePosterLayout("nope")).toEqual({ layout: DEFAULT_POSTER_LAYOUT, errors: [{ path: "", reason: "root" }] });
    expect(posterLayoutOf(undefined)).toBe(DEFAULT_POSTER_LAYOUT);
    expect(posterLayoutOf({ grid: { mode: "rows" } }).grid.mode).toBe("rows");
  });

  it("serialises a layout as pretty JSON that parses back unchanged", () => {
    const json = posterLayoutJson();
    expect(json.endsWith("\n")).toBe(true);
    expect(parsePosterLayout(JSON.parse(json)).layout).toEqual(DEFAULT_POSTER_LAYOUT);
  });

  it("timeColumn.width and size are optional: absent = auto, an explicit value stays valid, a bad one falls back to auto", () => {
    expect(parsePosterLayout({}).layout.timeColumn).toMatchObject({ style: "cell", separator: "-" });
    expect(parsePosterLayout({}).layout.timeColumn.width).toBeUndefined();
    const set = parsePosterLayout({ timeColumn: { width: 0.3, size: 30 } });
    expect(set.errors).toEqual([]);
    expect(set.layout.timeColumn).toMatchObject({ width: 0.3, size: 30 });
    const bad = parsePosterLayout({ timeColumn: { width: 0.9 } });
    expect(bad.errors).toEqual([{ path: "timeColumn.width", reason: "range" }]);
    expect(bad.layout.timeColumn.width).toBeUndefined();
  });

  it("repairs several invalid array entries without dropping the valid ones that follow", () => {
    const group = (label: string) => ({ label, categories: ["A"] });
    const { layout, errors } = parsePosterLayout({
      bands: { groups: [group("keep 0"), 5, "nope", group("keep 3"), group("keep 4")] },
    });
    expect(errors.map((e) => e.path).sort()).toEqual(["bands.groups.1", "bands.groups.2"]);
    // Ascending deletion would have removed entries 1 and (shifted) 3; the bands survive intact.
    expect(layout.bands.groups.map((g) => g.label)).toEqual(["keep 0", "keep 3", "keep 4"]);
  });

  it("deletes invalid array entries in descending index order (category strings)", () => {
    const { layout, errors } = parsePosterLayout({
      bands: { groups: [{ label: "G", categories: ["ok 0", "x".repeat(61), "y".repeat(61), "ok 3", "ok 4"] }] },
    });
    expect(errors.map((e) => e.path).sort()).toEqual(["bands.groups.0.categories.1", "bands.groups.0.categories.2"]);
    expect(layout.bands.groups[0]?.categories).toEqual(["ok 0", "ok 3", "ok 4"]);
  });

  it("bounds the groups, the categories per group and the category names", () => {
    const tooMany = parsePosterLayout({ bands: { groups: Array.from({ length: 21 }, (_, i) => ({ label: `G${String(i)}` })) } });
    expect(tooMany.errors).toEqual([{ path: "bands.groups", reason: "range" }]);
    expect(tooMany.layout.bands.groups).toEqual([]);
    const manyCategories = parsePosterLayout({ bands: { groups: [{ label: "G", categories: Array.from({ length: 41 }, () => "c") }] } });
    expect(manyCategories.errors).toEqual([{ path: "bands.groups.0.categories", reason: "range" }]);
  });
});
