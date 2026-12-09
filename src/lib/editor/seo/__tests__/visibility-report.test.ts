import { describe, it, expect } from "vitest";
import { evaluateReport, foundByNewCustomers, parseVisibilityReport, rankFraction, type QueryOutcome } from "../visibility-report";
import { DOMAIN, NAME, SITE, asAnswer, makeReport } from "./fixtures";

const site = { baseUrl: SITE, domain: DOMAIN, name: NAME };

describe("parseVisibilityReport", () => {
  it("reads the JSON block out of an answer with prose around it", () => {
    const result = parseVisibilityReport(asAnswer(makeReport()));
    expect(result).toEqual({ ok: true, report: makeReport() });
  });

  it("reads bare JSON and fills the optional lists", () => {
    const bare = { schema: "sdc-visibility/1", site: SITE, checked_at: "2026-12-06", index: { results: [] }, queries: [{ query: "salsa", results: [] }] };
    const result = parseVisibilityReport(JSON.stringify(bare));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.report.queries[0]?.about_us).toEqual([]);
      expect(result.report.changes).toEqual([]);
      expect(result.report.summary).toBe("");
    }
  });

  it("takes the last fenced block when the answer has several", () => {
    const text = `\`\`\`json\n{"note": "draft"}\n\`\`\`\n\n${asAnswer(makeReport())}`;
    expect(parseVisibilityReport(text).ok).toBe(true);
  });

  it("says what is wrong with text it cannot use", () => {
    expect(parseVisibilityReport("   ")).toMatchObject({ ok: false, problem: "empty" });
    expect(parseVisibilityReport("No pude buscar.")).toMatchObject({ ok: false, problem: "no-json" });
    expect(parseVisibilityReport('```json\n{"schema": "sdc-visibility/1", "site":\n```')).toMatchObject({ ok: false, problem: "bad-json" });
  });

  it("rejects JSON that is not a visibility result and names the fields", () => {
    const result = parseVisibilityReport(JSON.stringify({ ...makeReport(), schema: "something-else", queries: "none" }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problem).toBe("bad-shape");
      expect(result.details.map((detail) => detail.split(":")[0])).toEqual(["schema", "queries"]);
    }
  });
});

describe("rankFraction", () => {
  const outcome = (ownRank: number | null, mentionRanks: number[] = []): QueryOutcome => ({
    query: "q",
    kind: "keyword",
    checked: 20,
    ownRank,
    ownUrl: null,
    mentions: mentionRanks.map((rank) => ({ rank, url: "https://x.example/", host: "x.example" })),
    google: null,
    aiOverview: null,
    chatGpt: null,
    claude: null,
  });

  it("falls with the site's position", () => {
    expect([1, 3, 4, 10, 11, 20].map((rank) => rankFraction(outcome(rank)))).toEqual([1, 1, 0.7, 0.7, 0.4, 0.4]);
  });

  it("gives a little when only another site's first-page result is about the business", () => {
    expect(rankFraction(outcome(null, [7]))).toBe(0.25);
    expect(rankFraction(outcome(null, [14]))).toBe(0);
    expect(rankFraction(outcome(null))).toBe(0);
  });
});

describe("evaluateReport", () => {
  const outcome = evaluateReport(makeReport(), site);

  it("finds the site's own rank in each search, with or without www", () => {
    expect(outcome.queries.map((query) => [query.query, query.kind, query.ownRank])).toEqual([
      ["Estudio Ritmo Valencia", "brand", 2],
      ["clases de salsa Valencia", "keyword", null],
      ["clases de bachata Valencia", "keyword", null],
    ]);
    expect(outcome.queries[0]?.ownUrl).toBe(`${SITE}/`);
  });

  it("lists the other sites that are about the business", () => {
    expect(outcome.queries[1]?.mentions).toEqual([
      { rank: 3, url: "https://directorio.example/estudio-ritmo", host: "directorio.example" },
    ]);
  });

  it("ignores a mention rank that points at the site itself or at nothing", () => {
    const report = makeReport();
    report.queries = [{ query: "clases de salsa", results: [`${SITE}/`, "https://otra.example/"], about_us: [1, 2, 2, 9] }];
    expect(evaluateReport(report, site).queries[0]?.mentions).toEqual([
      { rank: 2, url: "https://otra.example/", host: "otra.example" },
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
    expect(outcome.indexedPages).toBe(2);
    expect(outcome.parts).toEqual({
      index: { points: 5, max: 10 },
      brand: { points: 10, max: 10 },
      // (0.25 for a mention + 0 for nothing) / 2 searches × 20
      keywords: { points: 3, max: 20 },
      // 4 for 180 words + 2 for two missing facts
      reading: { points: 6, max: 10 },
      // No Google or AI answers in this answer: left out, not zero.
      google: { points: 0, max: 0 },
      ai: { points: 0, max: 0 },
    });
    // 24 of the 50 points that could be graded
    expect(outcome.score).toBe(48);
  });

  it("leaves out the parts the answer could not be graded on", () => {
    const report = makeReport({ agent_view: undefined });
    report.queries = report.queries.slice(1);
    const partial = evaluateReport(report, site);
    expect(partial.parts.brand).toEqual({ points: 0, max: 0 });
    expect(partial.parts.reading).toEqual({ points: 0, max: 0 });
    // 5 + 3 out of 10 + 20
    expect(partial.score).toBe(27);
  });

  it("gives nothing for the page read when the fetch failed", () => {
    const failed = evaluateReport(makeReport({ agent_view: { fetched: false, missing: [] } }), site);
    expect(failed.parts.reading).toEqual({ points: 0, max: 10 });
  });

  it("scores zero for a site that is nowhere", () => {
    const nowhere = evaluateReport(
      makeReport({
        index: { results: [] },
        queries: [{ query: "clases de salsa Valencia", results: ["https://otra.example/"], about_us: [] }],
        agent_view: { fetched: false, missing: [] },
      }),
      site,
    );
    expect(nowhere.indexedPages).toBe(0);
    expect(nowhere.score).toBe(0);
  });

  it("separates blocked search and answer crawlers from blocked training crawlers", () => {
    const blocked = evaluateReport(
      makeReport({ crawlers: { checked: true, blocked: ["GPTBot", "oai-searchbot", "ClaudeBot", "GPTBot"] } }),
      site,
    );
    expect(blocked.blockedAnswerBots).toEqual(["oai-searchbot"]);
    expect(blocked.blockedOtherBots).toEqual(["GPTBot", "ClaudeBot"]);
    expect(outcome.blockedAnswerBots).toEqual([]);
  });

  it("reports no blocked crawlers when robots.txt was not read", () => {
    const unchecked = evaluateReport(makeReport({ crawlers: { checked: false, blocked: ["GPTBot"] } }), site);
    expect(unchecked.blockedOtherBots).toEqual([]);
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
    const report = makeReport();
    // Only the Seltz parts: Google and AI are left out, not counted as zero.
    const seltzOnly = evaluateReport(report, site);
    expect(seltzOnly.parts.google).toEqual({ points: 0, max: 0 });
    expect(seltzOnly.parts.ai).toEqual({ points: 0, max: 0 });
    expect(seltzOnly.queries[0]).toMatchObject({ google: null, aiOverview: null, chatGpt: null, claude: null });

    const withGoogle = makeReport({
      google_location: "Valencia,Valencian Community,Spain",
      queries: [
        {
          query: "clases de salsa Valencia",
          results: [],
          about_us: [],
          google: {
            results: ["https://otraescuela.example/", "https://bailes.example/", `${SITE}/clases`],
            ai_overview: { shown: true, cited: ["https://otraescuela.example/", `${SITE}/`] },
          },
          chat_gpt: { answered: true, cited: ["https://bailes.example/"] },
          claude: { answered: true, cited: [`https://${DOMAIN}/precios`] },
        },
        {
          query: "clases de bachata Valencia",
          results: [],
          about_us: [],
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
    const query = { query: "clases de salsa Valencia", results: [], about_us: [] };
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
        results: [],
        about_us: [],
        google: { results: [], ai_overview: { shown: false, cited: [] } },
        chat_gpt: { answered: false, cited: [] },
        claude: { answered: false, cited: [] },
      }],
    });
    expect(evaluateReport(report, site).parts.ai).toEqual({ points: 0, max: 0 });
  });

  it("reads an answer with no Google or AI parts, as stored before they existed", () => {
    expect(parseVisibilityReport(asAnswer(makeReport())).ok).toBe(true);
  });

  it("does not count a sibling site under the same host as this one", () => {
    const underPath = { baseUrl: "https://escuelas.example/ritmo", domain: "escuelas.example", name: NAME };
    const report = makeReport({
      site: "https://escuelas.example/ritmo",
      index: { results: ["https://escuelas.example/salsa/", "https://escuelas.example/ritmo/precios"] },
      queries: [{ query: "clases de salsa", results: ["https://escuelas.example/salsa", "https://escuelas.example/ritmostudio", "https://escuelas.example/ritmo/"], about_us: [] }],
    });
    const result = evaluateReport(report, underPath);
    expect(result.queries[0]?.ownRank).toBe(3);
    expect(result.indexedPages).toBe(1);
    expect(result.competitors.map((competitor) => competitor.host)).toContain("escuelas.example");
  });

  it("does not take a look-alike domain for the site", () => {
    const report = makeReport();
    report.queries = [{ query: "clases de salsa", results: [`https://fake${DOMAIN}/`, `https://blog.${DOMAIN}/post`], about_us: [] }];
    expect(evaluateReport(report, site).queries[0]?.ownRank).toBe(2);
  });
});

describe("a run without Seltz", () => {
  const searched = (google: string[], extra: Record<string, unknown> = {}) => ({ query: "clases de salsa Valencia", results: [], about_us: [], google: { results: google }, ...extra });

  it("leaves everything Seltz measures out of the score instead of grading it 0", () => {
    const report = makeReport({ agent_index_checked: false, index: { results: [] }, queries: [searched([`${SITE}/`])], agent_view: undefined });
    const outcome = evaluateReport(report, site);
    expect(outcome.indexChecked).toBe(false);
    expect([outcome.parts.index.max, outcome.parts.brand.max, outcome.parts.keywords.max]).toEqual([0, 0, 0]);
    expect(outcome.score).toBe(100);
  });
});

describe("foundByNewCustomers", () => {
  it("counts the searches of new customers only, per source, and only where the source answered", () => {
    const ours = `${SITE}/`;
    const others = Array.from({ length: 12 }, (_, i) => `https://escuela${String(i)}.example/`);
    const query = (text: string, google: string[], chat?: { answered: boolean; cited: string[] }) => ({
      query: text, results: [], about_us: [], google: { results: google }, ...(chat ? { chat_gpt: chat } : {}),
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
    const queries = [{ query: "Estudio Ritmo Valencia", kind: "brand" as const, results: [], about_us: [], google: { results: [`${SITE}/`] } }];
    const renamed = { ...site, name: "Clases de salsa en Valencia" };
    const outcome = evaluateReport(makeReport({ queries }), renamed);
    expect(outcome.queries[0]?.kind).toBe("brand");
    expect(foundByNewCustomers(outcome).google).toBeNull();
    // An older answer has no kind: the business name decides.
    expect(evaluateReport(makeReport({ queries: queries.map((query) => ({ ...query, kind: undefined })) }), site).queries[0]?.kind).toBe("brand");
  });
});
