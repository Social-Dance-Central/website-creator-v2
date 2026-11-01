// @vitest-environment node
import { describe, it, expect } from "vitest";
import { formatFieldValue } from "../html-utils.js";

describe("html-utils", () => {
  describe("formatFieldValue", () => {
    it('returns "Not provided" for null', () => {
      expect(formatFieldValue(null, "text")).toBe("Not provided");
    });

    it('returns "Not provided" for undefined', () => {
      expect(formatFieldValue(undefined, "text")).toBe("Not provided");
    });

    it("joins arrays for checkbox type", () => {
      expect(formatFieldValue(["Option A", "Option B"], "checkbox")).toBe("Option A, Option B");
    });

    it('returns "Yes" for truthy checkbox value', () => {
      expect(formatFieldValue(true, "checkbox")).toBe("Yes");
    });

    it('returns "No" for falsy checkbox value', () => {
      expect(formatFieldValue(false, "checkbox")).toBe("No");
    });

    it("formats date values", () => {
      const result = formatFieldValue("2024-03-15", "date");
      expect(result).toContain("March");
      expect(result).toContain("15");
      expect(result).toContain("2024");
    });

    it("formats a file object with a name", () => {
      expect(formatFieldValue({ name: "document.pdf" }, "file")).toBe("File: document.pdf");
    });

    it("converts numbers to string", () => {
      expect(formatFieldValue(42, "number")).toBe("42");
    });

    it("returns string values unchanged", () => {
      expect(formatFieldValue("hello", "text")).toBe("hello");
    });

    it("stringifies booleans for text type", () => {
      expect(formatFieldValue(true, "text")).toBe("true");
    });

    it("coerces a non-name file object via String()", () => {
      expect(formatFieldValue({ size: 1024 }, "file")).toBe("[object Object]");
    });

    it("handles an empty checkbox array", () => {
      expect(formatFieldValue([], "checkbox")).toBe("");
    });

    it("never throws on an invalid date string", () => {
      expect(typeof formatFieldValue("not-a-date", "date")).toBe("string");
    });
  });
});
