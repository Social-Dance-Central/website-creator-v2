import { describe, expect, it } from "vitest";
import { findHighlightSection, initialHighlightContent, readActiveIds, readHighlight, readHighlightButtons } from "../app-highlight";
import type { Section } from "@/types";

const section = (type: string, content: Record<string, unknown> = {}) =>
  ({ id: type, type, label: type, show: true, sort_order: 0, layout: "card", content }) as unknown as Section;

describe("app-highlight", () => {
  it("reads buttons, skipping rows without an id, and defaults the link type to url", () => {
    expect(readHighlightButtons({ buttons: [{ id: "a", label: "Go", link: "/vote" }, { label: "no id" }, "junk"] })).toEqual([
      { id: "a", name: "", label: "Go", linkType: "url", link: "/vote", html: "", css: "" },
    ]);
    expect(readHighlightButtons({ buttons: "nope" })).toEqual([]);
    expect(readHighlightButtons(undefined)).toEqual([]);
  });

  it("shows the active button (an older page's single id), else only the logo", () => {
    const content = { logo: "https://cdn.test/l.png", logo_alt: "L", active: "b", buttons: [{ id: "a" }, { id: "b", label: "Vote" }] };
    expect(readHighlight(content).buttons.map((x) => x.id)).toEqual(["b"]);
    expect(readHighlight({ ...content, active: "" }).buttons).toEqual([]);
    expect(readHighlight({ ...content, active: [] }).buttons).toEqual([]);
    // An active id pointing at a deleted button falls back to the logo.
    expect(readHighlight({ ...content, active: "gone" })).toEqual({ logo: "https://cdn.test/l.png", logoAlt: "L", buttons: [] });
  });

  it("shows up to two active buttons in list order", () => {
    const buttons = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(readHighlight({ active: ["b", "a"], buttons }).buttons.map((x) => x.id)).toEqual(["a", "b"]);
    // More than two (hand-edited data): the two switched on last win.
    expect(readHighlight({ active: ["a", "b", "c"], buttons }).buttons.map((x) => x.id)).toEqual(["b", "c"]);
    expect(readActiveIds({ active: ["a", "a", 3, "b"] })).toEqual(["a", "b"]);
  });

  it("finds the first Highlight section", () => {
    expect(findHighlightSection([section("about"), section("app_highlight")])?.type).toBe("app_highlight");
    expect(findHighlightSection([section("about")])).toBeUndefined();
  });

  it("starts with the Teams logo of the page's schedule", () => {
    expect(initialHighlightContent([section("schedule", { competition_logo: "https://cdn.test/c.png", competition_logo_alt: "Cup" })]))
      .toEqual({ logo: "https://cdn.test/c.png", logo_alt: "Cup" });
    expect(initialHighlightContent([section("schedule", { competition_logo: "https://cdn.test/c.png" })])).toEqual({ logo: "https://cdn.test/c.png" });
    expect(initialHighlightContent([section("schedule")])).toEqual({});
    expect(initialHighlightContent([])).toEqual({});
  });
});
