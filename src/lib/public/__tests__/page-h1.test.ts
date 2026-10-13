import { describe, it, expect } from "vitest";
import { pageHasVisibleH1 } from "@/lib/public/page-h1";
import type { Section } from "@/types";

function section(overrides: Partial<Section>): Section {
  return {
    id: "s1",
    type: "about",
    label: "About",
    show: true,
    title_heading_level: "h2",
    content: {},
    ...overrides,
  } as unknown as Section;
}

describe("pageHasVisibleH1", () => {
  it("is false when no section uses an h1 heading level", () => {
    expect(pageHasVisibleH1([section({ title_heading_level: "h2" })])).toBe(false);
    expect(pageHasVisibleH1([section({ title_heading_level: undefined })])).toBe(false);
  });

  it("is true for a standard section with a shown, non-empty h1 title", () => {
    expect(
      pageHasVisibleH1([section({ title_heading_level: "h1", label: "Our team" })]),
    ).toBe(true);
  });

  it("treats show_title undefined/true as shown", () => {
    expect(
      pageHasVisibleH1([section({ title_heading_level: "h1", label: "Team", show_title: true })]),
    ).toBe(true);
  });

  it("is false when the h1 title is hidden via show_title === false", () => {
    expect(
      pageHasVisibleH1([
        section({ title_heading_level: "h1", label: "Team", show_title: false }),
      ]),
    ).toBe(false);
  });

  it("is false when the h1 label is empty or whitespace", () => {
    expect(pageHasVisibleH1([section({ title_heading_level: "h1", label: "" })])).toBe(false);
    expect(pageHasVisibleH1([section({ title_heading_level: "h1", label: "   " })])).toBe(false);
  });

  it("ignores spacer and metadata sections even at h1", () => {
    expect(
      pageHasVisibleH1([section({ type: "empty", title_heading_level: "h1", label: "x" })]),
    ).toBe(false);
    expect(
      pageHasVisibleH1([section({ type: "metadata", title_heading_level: "h1", label: "x" })]),
    ).toBe(false);
  });

  it("counts a hero whose own title is a shown h1 even if its label header is hidden", () => {
    expect(
      pageHasVisibleH1([
        section({
          type: "hero",
          title_heading_level: "h1",
          label: "",
          show_title: false,
          content: { title: "Welcome", show_hero_title: true },
        }),
      ]),
    ).toBe(true);
  });

  it("is false for a hero h1 whose title is hidden or empty", () => {
    expect(
      pageHasVisibleH1([
        section({
          type: "hero",
          title_heading_level: "h1",
          label: "",
          content: { title: "Welcome", show_hero_title: false },
        }),
      ]),
    ).toBe(false);
    expect(
      pageHasVisibleH1([
        section({
          type: "hero",
          title_heading_level: "h1",
          label: "",
          content: { title: "", show_hero_title: true },
        }),
      ]),
    ).toBe(false);
  });

  it("is true when any one section in a list qualifies", () => {
    expect(
      pageHasVisibleH1([
        section({ id: "a", title_heading_level: "h2", label: "Intro" }),
        section({ id: "b", title_heading_level: "h1", label: "Real heading" }),
      ]),
    ).toBe(true);
  });

  it("is false for an empty section list", () => {
    expect(pageHasVisibleH1([])).toBe(false);
  });
});

describe("pageHasVisibleH1 — markup-only titles match the title renderers", () => {
  it("treats a markup-only h1 label as empty (SectionBlock/CardGridRow render no heading for it)", () => {
    for (const label of ["<p></p>", "<p>&nbsp;</p>", " <br> "]) {
      expect(pageHasVisibleH1([section({ title_heading_level: "h1", label })])).toBe(false);
    }
    expect(pageHasVisibleH1([section({ title_heading_level: "h1", label: "<p>Real</p>" })])).toBe(true);
  });
});
