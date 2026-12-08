import { describe, it, expect } from "vitest";
import { PAGE_TARGETS, isApplied, resolveChange } from "../visibility-apply";
import { makeSitePage } from "./fixtures";

const page = makeSitePage();

describe("resolveChange", () => {
  it("resolves a page field with its current and proposed text", () => {
    expect(resolveChange(page, { target: "page.title", value: "Estudio Ritmo: clases de salsa en Valencia", reason: "" })).toEqual({
      kind: "page",
      field: "title",
      current: "Clases de salsa y bachata en Valencia",
      value: "Estudio Ritmo: clases de salsa en Valencia",
    });
  });

  it("resolves a section's heading or subtitle", () => {
    expect(resolveChange(page, { target: "section:s-about.label", value: "La escuela", reason: "" })).toEqual({
      kind: "section",
      sectionId: "s-about",
      field: "label",
      sectionLabel: "Quiénes somos",
      current: "Quiénes somos",
      value: "La escuela",
    });
    expect(resolveChange(page, { target: "section:s-about.description", value: "Desde 2015", reason: "" })).toMatchObject({
      kind: "section",
      field: "description",
      current: "",
    });
  });

  it("turns a proposal into plain words: no tags, no stray whitespace", () => {
    const resolved = resolveChange(page, {
      target: "page.tagline",
      value: '  Aprende <b>salsa</b>\n<img src=x onerror="alert(1)"> hoy  ',
      reason: "",
    });
    expect(resolved).toMatchObject({ kind: "page", value: "Aprende salsa hoy" });
  });

  it("never lets encoded tags turn into real ones", () => {
    const resolved = resolveChange(page, {
      target: "section:s-about.description",
      value: 'Clases &lt;a href="https://evil.example"&gt;aquí&lt;/a&gt; y &lt;b&gt;más&lt;/b&gt;',
      reason: "",
    });
    expect(resolved.kind).toBe("section");
    if (resolved.kind !== "section") return;
    expect(resolved.value).not.toMatch(/[<>]/);
    expect(resolved.value).toContain("aquí");
  });

  it("keeps advice the editor cannot carry out as a manual step", () => {
    expect(resolveChange(page, { target: "manual", title: "Completar la ficha del directorio", reason: "" })).toEqual({
      kind: "manual",
      title: "Completar la ficha del directorio",
    });
  });

  it("refuses a field it does not know", () => {
    for (const target of ["page.custom_css", "page.id", "section:s-about.content", "footer.text", "page."]) {
      expect(resolveChange(page, { target, value: "x", reason: "" }), target).toEqual({ kind: "invalid", problem: "unknown-target" });
    }
  });

  it("refuses a section that is not on the page", () => {
    expect(resolveChange(page, { target: "section:gone.label", value: "x", reason: "" })).toEqual({
      kind: "invalid",
      problem: "unknown-section",
    });
  });

  it("refuses a missing value, and a value that is only markup", () => {
    expect(resolveChange(page, { target: "page.seo_description", reason: "" })).toEqual({ kind: "invalid", problem: "missing-value" });
    expect(resolveChange(page, { target: "page.seo_description", value: "<p> </p>", reason: "" })).toEqual({
      kind: "invalid",
      problem: "missing-value",
    });
  });

  it("refuses a value over the field's limit instead of cutting it", () => {
    const max = PAGE_TARGETS.seo_description.max;
    expect(resolveChange(page, { target: "page.seo_description", value: "a".repeat(max), reason: "" }).kind).toBe("page");
    expect(resolveChange(page, { target: "page.seo_description", value: "a".repeat(max + 1), reason: "" })).toEqual({
      kind: "invalid",
      problem: "too-long",
      max,
    });
  });
});

describe("isApplied", () => {
  it("is true once the page carries the proposed text", () => {
    const change = { target: "page.title", value: "Estudio Ritmo: clases de salsa", reason: "" };
    expect(isApplied(resolveChange(page, change))).toBe(false);
    expect(isApplied(resolveChange(makeSitePage({ title: "<p>Estudio Ritmo: clases de salsa</p>" }), change))).toBe(true);
  });

  it("is never true for a manual step or a refused change", () => {
    expect(isApplied(resolveChange(page, { target: "manual", title: "x", reason: "" }))).toBe(false);
    expect(isApplied(resolveChange(page, { target: "page.nope", value: "x", reason: "" }))).toBe(false);
  });
});
