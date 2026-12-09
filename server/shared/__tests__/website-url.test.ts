import { describe, expect, it } from "vitest";
import { normalizeWebsiteUrl } from "../website-url.js";

describe("normalizeWebsiteUrl", () => {
  it.each([
    ["www.example.com", "https://www.example.com"],
    ["https:/example.com/", "https://example.com"],
    ["example.com/?a=1", "https://example.com/?a=1"],
    ["  http://example.com/book?ref=x#top ", "http://example.com/book?ref=x#top"],
    ["example.com:8080/a", "https://example.com:8080/a"],
  ])("makes %j absolute and keeps path, query and fragment", (input, expected) => {
    expect(normalizeWebsiteUrl(input)).toBe(expected);
  });

  it.each(["", "  ", "/contact", "mailto:hi@example.com", "javascript:alert(1)", "https://", null, undefined])(
    "rejects %j",
    (input) => {
      expect(normalizeWebsiteUrl(input)).toBe("");
    },
  );
});
