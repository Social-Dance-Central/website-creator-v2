import { describe, it, expect } from "vitest";
import { collectSiteFacts } from "../site-facts";
import { runOnPageChecks, type OnPageCheck, type OnPageCheckId } from "../on-page-checks";
import { foldText } from "../text-utils";
import { DESCRIPTION, makeSitePage } from "./fixtures";

function checksFor(...args: Parameters<typeof makeSitePage>): Map<OnPageCheckId, OnPageCheck> {
  return new Map(runOnPageChecks(collectSiteFacts(makeSitePage(...args))).map((check) => [check.id, check]));
}

describe("foldText", () => {
  it("ignores case and accents", () => {
    expect(foldText("  Clínica RÍO ")).toBe("clinica rio");
  });
});

describe("runOnPageChecks", () => {
  const checks = checksFor();

  it("passes what the sample site gets right", () => {
    for (const id of ["site-address", "indexable", "focus-keyword", "home-description", "business-identity", "faq", "duplicate-titles"] as const) {
      expect(checks.get(id)?.status, id).toBe("pass");
    }
    expect(checks.get("home-description")?.count).toBe(DESCRIPTION.length);
    expect(checks.get("faq")?.count).toBe(3);
  });

  it("warns when the home page title does not name the business", () => {
    expect(checks.get("brand-in-title")).toMatchObject({
      status: "warn",
      detail: 'The home page title is "Clases de salsa y bachata en Valencia". It does not contain the business name "Estudio Ritmo".',
    });
    expect(checksFor({ title: "ESTUDIO RITMO · Clases de baile" }).get("brand-in-title")?.status).toBe("pass");
  });

  it("counts thin pages and names them", () => {
    expect(checks.get("thin-pages")).toMatchObject({
      status: "warn",
      count: 2,
      detail: "2 of 2 pages have fewer than 120 words: /, /precios.",
    });
  });

  it("counts sub-pages that fall back to the home page's description", () => {
    expect(checks.get("duplicate-descriptions")).toMatchObject({ status: "warn", count: 2 });
  });

  it("counts images without alt text", () => {
    expect(checks.get("image-alt")).toMatchObject({ status: "warn", count: 1, detail: "1 image has no alt text." });
  });

  it("fails without a site address, when indexing is off and without a description", () => {
    expect(checksFor({ canonical_url: undefined }).get("site-address")?.status).toBe("fail");
    expect(checksFor({ robots_index: false }).get("indexable")?.status).toBe("fail");
    expect(checksFor({ seo_description: undefined, tagline: undefined }).get("home-description")).toMatchObject({
      status: "fail",
      detail: "The home page has no meta description.",
    });
  });

  it("warns on a description outside 70-160 characters and a missing focus keyword", () => {
    expect(checksFor({ seo_description: "Clases de baile." }).get("home-description")).toMatchObject({ status: "warn", count: 16 });
    expect(checksFor({ focus_keyword: "  " }).get("focus-keyword")?.status).toBe("warn");
  });

  it("grades the business details: none, incomplete, complete", () => {
    expect(checksFor({ business_name: undefined }).get("business-identity")?.status).toBe("fail");
    expect(
      checksFor({ business_phone: undefined, business_address: undefined, business_locality: undefined }).get("business-identity"),
    ).toMatchObject({
      status: "warn",
      detail: "The business structured data is missing a phone number or email and an address.",
    });
  });

  it("leaves pages that are kept out of search out of the page checks", () => {
    const hidden = checksFor({ robots_index: false });
    expect(hidden.get("thin-pages")).toMatchObject({ status: "pass", count: 0 });
  });
});
