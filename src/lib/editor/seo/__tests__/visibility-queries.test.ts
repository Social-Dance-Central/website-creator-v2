import { describe, it, expect } from "vitest";
import { collectSiteFacts } from "../site-facts";
import { MAX_QUERIES, defaultCountry, estimateCost, overlongQueryLines, parseQueryLines, queryKind, suggestQueries } from "../visibility-queries";
import { makeSitePage } from "./fixtures";

const facts = collectSiteFacts(makeSitePage());

describe("queryKind", () => {
  it("is a brand search when it names the business, whatever the case or accents", () => {
    expect(queryKind("estudio ritmo valencia opiniones", "Estudio Ritmo")).toBe("brand");
    expect(queryKind("clinica rio valencia", "Clínica Río")).toBe("brand");
    expect(queryKind("clases de salsa Valencia", "Estudio Ritmo")).toBe("keyword");
  });

  it("is a keyword search when the business has no name", () => {
    expect(queryKind("clases de salsa", "")).toBe("keyword");
  });
});

describe("suggestQueries", () => {
  it("searches the business by name, then the focus keyword and keywords, each with the town", () => {
    expect(suggestQueries(facts)).toEqual([
      { query: "Estudio Ritmo Valencia", kind: "brand" },
      { query: "clases de salsa Valencia", kind: "keyword" },
      { query: "clases de bachata Valencia", kind: "keyword" },
      { query: "academia de baile Valencia", kind: "keyword" },
    ]);
  });

  it("does not repeat the town or a keyword, and keeps a name that already has the town", () => {
    const page = makeSitePage({
      business_name: "Baila Valencia",
      focus_keyword: "Clases de salsa en valencia",
      seo_keywords: "clases de salsa en Valencia, bachata",
    });
    expect(suggestQueries(collectSiteFacts(page)).map((query) => query.query)).toEqual([
      "Baila Valencia",
      "Clases de salsa en valencia",
      "bachata Valencia",
    ]);
  });

  it("suggests at most five keyword searches", () => {
    const page = makeSitePage({ seo_keywords: "uno, dos, tres, cuatro, cinco, seis, siete" });
    const suggested = suggestQueries(collectSiteFacts(page));
    expect(suggested.filter((query) => query.kind === "keyword")).toHaveLength(5);
  });

  it("has nothing to suggest for a page with no name, keyword or title", () => {
    const page = makeSitePage({ title: "", business_name: "", focus_keyword: "", seo_keywords: "" });
    expect(suggestQueries(collectSiteFacts(page))).toEqual([]);
  });
});

describe("parseQueryLines", () => {
  it("reads one search per line, dropping blanks and repeats", () => {
    expect(parseQueryLines("  clases de salsa \n\nClases de Salsa\nestudio ritmo opiniones\n", facts)).toEqual([
      { query: "clases de salsa", kind: "keyword" },
      { query: "estudio ritmo opiniones", kind: "brand" },
    ]);
  });

  it("caps the list, because every line is a paid search", () => {
    const lines = Array.from({ length: MAX_QUERIES + 4 }, (_, index) => `búsqueda ${String(index)}`).join("\n");
    expect(parseQueryLines(lines, facts)).toHaveLength(MAX_QUERIES);
  });
});

describe("defaultCountry", () => {
  it("takes the country from the site's language, and Spain when it says nothing", () => {
    expect(defaultCountry("es")).toBe("ES");
    expect(defaultCountry("ca")).toBe("ES");
    expect(defaultCountry("en")).toBe("GB");
    // Norwegian as the language picker offers it ("no"), and its two written forms.
    expect(defaultCountry("no")).toBe("NO");
    expect(defaultCountry("nb")).toBe("NO");
    // A regional language names its country; Brazil is offered.
    expect(defaultCountry("pt-BR")).toBe("BR");
    expect(defaultCountry("es-MX")).toBe("MX");
    expect(defaultCountry("pt")).toBe("PT");
    expect(defaultCountry("xx")).toBe("ES");
  });
});

describe("overlongQueryLines", () => {
  it("names the lines too long for an answer", () => {
    expect(overlongQueryLines(`corta\n${"a".repeat(301)}\nbien`)).toEqual([2]);
    expect(overlongQueryLines("corta\nbien")).toEqual([]);
  });
});

describe("estimateCost", () => {
  it("adds up Google and ChatGPT for each search and the pages read", () => {
    // DataForSEO: Google (20 results) and ChatGPT for each of the 4. Seltz: three pages read, no search.
    const cost = estimateCost(4);
    expect(cost.pageReads).toBe(3);
    expect(cost.usd).toBeCloseTo(4 * (0.004 + 0.004) + 3 * 0.01);
  });
});
