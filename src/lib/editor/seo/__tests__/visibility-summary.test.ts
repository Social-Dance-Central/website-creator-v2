import { beforeEach, describe, expect, it } from "vitest";
import { storeReport } from "../visibility-storage";
import { storedCheckDate, visibilityReportKey } from "../visibility-summary";
import { makeReport } from "./fixtures";

beforeEach(() => { localStorage.clear(); });

describe("storedCheckDate", () => {
  it("is null while the page has no stored answer", () => {
    expect(storedCheckDate("page-1")).toBeNull();
  });

  it("reads the date of the answer the panel stored, per page", () => {
    storeReport("page-1", makeReport({ checked_at: "2026-12-06" }));
    expect(storedCheckDate("page-1")).toBe("2026-12-06");
    expect(storedCheckDate("page-2")).toBeNull();
    storeReport("page-1", null);
    expect(storedCheckDate("page-1")).toBeNull();
  });

  it("is null for anything in storage that is not an answer with a date", () => {
    for (const stored of ["not json", "null", "[]", '{"checked_at": 5}', '{"checked_at": ""}']) {
      localStorage.setItem(visibilityReportKey("page-1"), stored);
      expect(storedCheckDate("page-1"), stored).toBeNull();
    }
  });
});
