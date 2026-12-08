import { describe, expect, it } from "vitest";
import { proposalChanges, shapeStoredProposal } from "../search-setup";

describe("shapeStoredProposal", () => {
  it("reads a stored proposal and drops anything else", () => {
    const proposal = { schema: "sdc-search-setup/1", focus_keyword: { value: "clases de salsa Valencia", reason: "" }, summary: "" };
    expect(shapeStoredProposal({ proposal, proposed_at: "2026-12-09T10:00:00Z" })).toEqual({ proposal, proposedAt: "2026-12-09T10:00:00Z" });
    expect(shapeStoredProposal(null)).toBeNull();
    expect(shapeStoredProposal({ proposal, proposed_at: "not a date" })).toBeNull();
    expect(shapeStoredProposal({ proposal: { schema: "other" }, proposed_at: "2026-12-09T10:00:00Z" })).toBeNull();
  });
});

describe("proposalChanges", () => {
  it("turns each proposed field into a page change, site name first", () => {
    expect(
      proposalChanges({
        schema: "sdc-search-setup/1",
        seo_keywords: { value: "a, b", reason: "r2" },
        seo_title: { value: "Estudio Ritmo", reason: "r1" },
        summary: "",
      }),
    ).toEqual([
      { target: "page.seo_title", value: "Estudio Ritmo", reason: "r1" },
      { target: "page.seo_keywords", value: "a, b", reason: "r2" },
    ]);
  });
});
