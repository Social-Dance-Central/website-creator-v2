import { describe, expect, it } from "vitest";
import { defaultSearches, languageName, queryKind, searchSetupProposalSchema, setupFindings, splitKeywords } from "../search-setup.js";

const setup = {
  name: "Estudio Ritmo",
  locality: "Valencia",
  focusKeyword: "clases de salsa",
  keywords: ["clases de bachata", "Estudio Ritmo opiniones", "academia de baile valencia"],
};

describe("defaultSearches", () => {
  it("searches the name with its town, then each phrase without the name, with the town added once", () => {
    expect(defaultSearches(setup)).toEqual([
      "Estudio Ritmo Valencia",
      "clases de salsa Valencia",
      "clases de bachata Valencia",
      "academia de baile valencia",
    ]);
  });

  it("takes at most five keyword phrases and drops repeats, accents and case aside", () => {
    const keywords = ["a", "b", "c", "d", "e", "f", "Clases de Salsa"];
    expect(defaultSearches({ ...setup, locality: "", keywords })).toEqual(["Estudio Ritmo", "clases de salsa", "a", "b", "c", "d"]);
  });
});

describe("setupFindings", () => {
  const base = { ...setup, keywords: ["clases de bachata"], siteName: "Estudio Ritmo", businessName: "Estudio Ritmo" };

  it("finds nothing in a setup a new customer's searches can measure", () => {
    expect(setupFindings(base)).toEqual([]);
  });

  it("flags the brand in the focus keyword, missing phrases and a site name that is not the business", () => {
    expect(setupFindings({ ...base, focusKeyword: "Clases de salsa Estúdio Ritmo", keywords: [], siteName: "Clases de baile" })).toEqual([
      "focus-keyword-has-name",
      "no-keywords",
      "site-name-differs",
    ]);
    expect(setupFindings({ ...base, focusKeyword: "", keywords: setup.keywords })).toEqual(["no-focus-keyword", "keywords-have-name"]);
  });

  it("does not compare the site name when no business name was typed", () => {
    expect(setupFindings({ ...base, keywords: ["salsa"], businessName: "", siteName: "Otra cosa" })).toEqual([]);
  });
});

describe("small helpers", () => {
  it("reads a comma list, the brand rule and language names", () => {
    expect(splitKeywords(" a, ,b ,c ")).toEqual(["a", "b", "c"]);
    expect(splitKeywords(null)).toEqual([]);
    expect(queryKind("estudio ritmo valencia", "Estúdio Ritmo")).toBe("brand");
    expect(queryKind("salsa", "")).toBe("keyword");
    expect(languageName("es")).toBe("Spanish");
    expect(languageName("sv")).toBe("sv");
  });

  it("accepts a proposal with only some fields and refuses over-long values", () => {
    expect(searchSetupProposalSchema.parse({ schema: "sdc-search-setup/1", focus_keyword: { value: "salsa" } })).toEqual({
      schema: "sdc-search-setup/1",
      focus_keyword: { value: "salsa", reason: "" },
      summary: "",
    });
    expect(searchSetupProposalSchema.safeParse({ schema: "sdc-search-setup/1", seo_title: { value: "x".repeat(61) } }).success).toBe(false);
    expect(searchSetupProposalSchema.safeParse({ schema: "sdc-visibility/1" }).success).toBe(false);
  });
});
