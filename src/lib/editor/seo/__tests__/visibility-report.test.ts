import { describe, it, expect } from "vitest";
import { evaluateReport, foundByNewCustomers, visibilityReportSchema } from "../visibility-report";
import { DOMAIN, NAME, SITE, makeReport } from "./fixtures";

const site = { baseUrl: SITE, domain: DOMAIN, name: NAME };

describe("visibilityReportSchema", () => {
  it("still reads a result stored before 2026-12-09, without the parts that are no longer measured", () => {
    const older = {
      ...makeReport(),
      agent_index_checked: true,
      index: { results: [`${SITE}/`], newest_fetched_at: "2026-11-20T10:00:00Z" },
      crawlers: { checked: true, blocked: ["GPTBot"] },
      queries: [{ query: "clases de salsa Valencia", results: [`${SITE}/`], about_us: [1] }],
    };
    expect(visibilityReportSchema.parse(older)).toEqual({ ...makeReport(), queries: [{ query: "clases de salsa Valencia" }] });
  });

  it("fills the optional lists", () => {
    const bare = { schema: "sdc-visibility/1", site: SITE, checked_at: "2026-12-06", queries: [] };
    expect(visibilityReportSchema.parse(bare)).toEqual({ ...bare, changes: [], summary: "" });
  });
});

describe("evaluateReport", () => {
  const outcome = evaluateReport(makeReport(), site);

  it("finds the site's place in each search, with or without www", () => {
    expect(outcome.queries.map((query) => [query.query, query.kind, query.google?.ownRank])).toEqual([
      ["Estudio Ritmo Valencia", "brand", 2],
      ["clases de salsa Valencia", "keyword", null],
      ["clases de bachata Valencia", "keyword", null],
    ]);
  });

  it("ranks who shows up on the first page of the keyword searches", () => {
    expect(outcome.competitors).toEqual([
      { host: "otraescuela.example", appearances: 2, bestRank: 1 },
      { host: "directorio.example", appearances: 2, bestRank: 2 },
      { host: "bailes.example", appearances: 1, bestRank: 2 },
    ]);
  });

  it("scores each part with fixed rules", () => {
    expect(outcome.parts).toEqual({
      // 4 for 180 words + 2 for two missing facts
      reading: { points: 6, max: 10 },
      // (1 for position 2 + 0 + 0) / 3 searches × 25
      google: { points: 8, max: 25 },
      // No AI answers in this result: left out, not zero.
      ai: { points: 0, max: 0 },
    });
    // 14 of the 35 points that could be graded
    expect(outcome.score).toBe(40);
  });

  it("has no score when there was nothing to grade", () => {
    const empty = evaluateReport(makeReport({ agent_view: undefined, queries: [{ query: "clases de salsa Valencia" }] }), site);
    expect(empty.score).toBeNull();
  });

  it("gives nothing for the page read when the fetch failed", () => {
    const failed = evaluateReport(makeReport({ agent_view: { fetched: false, missing: [] } }), site);
    expect(failed.parts.reading).toEqual({ points: 0, max: 10 });
  });

  it("scores zero for a site that is nowhere", () => {
    const nowhere = evaluateReport(
      makeReport({
        queries: [{ query: "clases de salsa Valencia", google: { results: ["https://otra.example/"] } }],
        agent_view: { fetched: false, missing: [] },
      }),
      site,
    );
    expect(nowhere.score).toBe(0);
  });

  it("notices an answer that was made for another site", () => {
    expect(outcome.siteMatches).toBe(true);
    expect(evaluateReport(makeReport({ site: "https://otraescuela.example" }), site).siteMatches).toBe(false);
    expect(evaluateReport(makeReport(), { baseUrl: "", domain: "", name: NAME }).siteMatches).toBe(false);
    // www. and a final slash do not matter; another site under the same host does.
    expect(evaluateReport(makeReport({ site: "https://estudioritmo.example/" }), site).siteMatches).toBe(true);
    const underPath = { baseUrl: "https://escuelas.example/ritmo", domain: "escuelas.example", name: NAME };
    expect(evaluateReport(makeReport({ site: "https://escuelas.example/ritmo/" }), underPath).siteMatches).toBe(true);
    expect(evaluateReport(makeReport({ site: "https://escuelas.example/otra" }), underPath).siteMatches).toBe(false);
    expect(evaluateReport(makeReport({ site: "https://escuelas.example" }), underPath).siteMatches).toBe(false);
  });

  it("grades Google's ranking and how many AI answers cite the site, when the answer carries them", () => {
    const withGoogle = makeReport({
      google_location: "Valencia,Valencian Community,Spain",
      queries: [
        {
          query: "clases de salsa Valencia",
          google: {
            results: ["https://otraescuela.example/", "https://bailes.example/", `${SITE}/clases`],
            ai_overview: { shown: true, cited: ["https://otraescuela.example/", `${SITE}/`] },
          },
          chat_gpt: { answered: true, cited: ["https://bailes.example/"] },
          claude: { answered: true, cited: [`https://${DOMAIN}/precios`] },
        },
        {
          query: "clases de bachata Valencia",
          google: { results: ["https://bailes.example/"], ai_overview: { shown: false, cited: [] } },
          chat_gpt: { answered: false, cited: [] },
          claude: { answered: true, cited: [] },
        },
      ],
    });
    const outcome = evaluateReport(withGoogle, site);
    expect(outcome.queries[0]).toMatchObject({
      google: { checked: 3, ownRank: 3 },
      aiOverview: { answered: true, citesUs: true },
      chatGpt: { answered: true, citesUs: false },
      claude: { answered: true, citesUs: true },
    });
    expect(outcome.queries[1]).toMatchObject({
      google: { checked: 1, ownRank: null },
      aiOverview: { answered: false, citesUs: false },
      chatGpt: { answered: false, citesUs: false },
    });
    // Google: (1 for position 3 + 0) / 2 of 25. AI: 2 of the 4 answers given cite the site, of 25.
    expect(outcome.parts.google).toEqual({ points: 13, max: 25 });
    expect(outcome.parts.ai).toEqual({ points: 13, max: 25 });
    // Who people see instead now includes Google's first page.
    expect(outcome.competitors.map((competitor) => competitor.host)).toEqual(expect.arrayContaining(["bailes.example", "otraescuela.example"]));
  });

  it("does not read Google's redirect links as the site being absent", () => {
    const query = { query: "clases de salsa Valencia" };
    const redirects = evaluateReport(makeReport({
      queries: [{ ...query, google: { results: ["https://google.com/goto", "https://www.google.com/goto"], ai_overview: { shown: true, cited: [`${SITE}/`] } } }],
    }), site);
    expect(redirects.queries[0]?.google).toBeNull();
    expect(redirects.parts.google).toEqual({ points: 0, max: 0 });
    expect(redirects.competitors).toEqual([]);
    // The AI Overview's own citations are real addresses and still count.
    expect(redirects.queries[0]?.aiOverview).toEqual({ answered: true, citesUs: true });

    // Addresses as the breadcrumb gives them, with a place holder keeping the positions right.
    const breadcrumbs = evaluateReport(makeReport({
      queries: [{ ...query, google: { results: ["https://www.facebook.com", "unknown", `${SITE}/clases de salsa`] } }],
    }), site);
    expect(breadcrumbs.queries[0]?.google).toEqual({ checked: 3, ownRank: 3 });
  });

  it("leaves the AI part out when no AI gave an answer, instead of scoring it zero", () => {
    const report = makeReport({
      queries: [{
        query: "clases de salsa Valencia",
        google: { results: [], ai_overview: { shown: false, cited: [] } },
        chat_gpt: { answered: false, cited: [] },
        claude: { answered: false, cited: [] },
      }],
    });
    expect(evaluateReport(report, site).parts.ai).toEqual({ points: 0, max: 0 });
  });

  it("does not count a sibling site under the same host as this one", () => {
    const underPath = { baseUrl: "https://escuelas.example/ritmo", domain: "escuelas.example", name: NAME };
    const report = makeReport({
      site: "https://escuelas.example/ritmo",
      queries: [{ query: "clases de salsa", google: { results: ["https://escuelas.example/salsa", "https://escuelas.example/ritmostudio", "https://escuelas.example/ritmo/"] } }],
    });
    const result = evaluateReport(report, underPath);
    expect(result.queries[0]?.google?.ownRank).toBe(3);
    expect(result.competitors.map((competitor) => competitor.host)).toContain("escuelas.example");
  });

  it("does not take a look-alike domain for the site", () => {
    const report = makeReport();
    report.queries = [{ query: "clases de salsa", google: { results: [`https://fake${DOMAIN}/`, `https://blog.${DOMAIN}/post`] } }];
    expect(evaluateReport(report, site).queries[0]?.google?.ownRank).toBe(2);
  });
});

describe("foundByNewCustomers", () => {
  it("counts the searches of new customers only, per source, and only where the source answered", () => {
    const ours = `${SITE}/`;
    const others = Array.from({ length: 12 }, (_, i) => `https://escuela${String(i)}.example/`);
    const query = (text: string, google: string[], chat?: { answered: boolean; cited: string[] }) => ({
      query: text, google: { results: google }, ...(chat ? { chat_gpt: chat } : {}),
    });
    const outcome = evaluateReport(makeReport({ queries: [
      query(`${NAME} Valencia`, [ours], { answered: true, cited: [ours] }),
      query("clases de salsa Valencia", [others[0] as string, ours], { answered: true, cited: [] }),
      // On the second page: Google shows it, but hardly anyone gets there.
      query("clases de bachata Valencia", [...others, ours], { answered: false, cited: [] }),
    ] }), site);
    expect(foundByNewCustomers(outcome)).toEqual({ google: { found: 1, asked: 2 }, chatGpt: { found: 0, asked: 1 }, claude: null });
  });
});

describe("the kind of a search", () => {
  it("stays as it was measured, also after the headline that named the business was rewritten", () => {
    const queries = [{ query: "Estudio Ritmo Valencia", kind: "brand" as const, google: { results: [`${SITE}/`] } }];
    const renamed = { ...site, name: "Clases de salsa en Valencia" };
    const outcome = evaluateReport(makeReport({ queries }), renamed);
    expect(outcome.queries[0]?.kind).toBe("brand");
    expect(foundByNewCustomers(outcome).google).toBeNull();
    // An older answer has no kind: the business name decides.
    expect(evaluateReport(makeReport({ queries: queries.map((query) => ({ ...query, kind: undefined })) }), site).queries[0]?.kind).toBe("brand");
  });
});
