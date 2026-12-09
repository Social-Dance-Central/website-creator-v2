import { describe, it, expect } from "vitest";
import { collectSiteFacts } from "../site-facts";
import { runOnPageChecks, type OnPageCheck, type OnPageCheckId } from "../on-page-checks";
import { foldText } from "../text-utils";
import { makeSitePage } from "./fixtures";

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
    for (const id of ["business-identity", "faq", "duplicate-titles"] as const) {
      expect(checks.get(id)?.status, id).toBe("pass");
    }
    expect(checks.get("faq")?.count).toBe(3);
  });

  it("warns when the home page title does not name the business", () => {
    expect(checks.get("brand-in-title")?.status).toBe("warn");
    expect(checksFor({ title: "ESTUDIO RITMO · Clases de baile" }).get("brand-in-title")?.status).toBe("pass");
  });

  it("counts thin pages", () => {
    expect(checks.get("thin-pages")).toMatchObject({ status: "warn", count: 2 });
  });

  it("counts sub-pages that fall back to the home page's description", () => {
    expect(checks.get("duplicate-descriptions")).toMatchObject({ status: "warn", count: 2 });
  });

  it("counts images without alt text", () => {
    expect(checks.get("image-alt")).toMatchObject({ status: "warn", count: 1 });
  });

  it("grades the business details: none, incomplete, complete", () => {
    expect(checksFor({ business_name: undefined }).get("business-identity")?.status).toBe("fail");
    expect(
      checksFor({ business_phone: undefined, business_address: undefined, business_locality: undefined }).get("business-identity"),
    ).toMatchObject({ status: "warn" });
  });

  it("leaves pages that are kept out of search out of the page checks", () => {
    const hidden = checksFor({ robots_index: false });
    expect(hidden.get("thin-pages")).toMatchObject({ status: "pass", count: 0 });
  });
});
