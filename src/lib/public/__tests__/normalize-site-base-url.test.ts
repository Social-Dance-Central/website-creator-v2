import { describe, it, expect } from "vitest";
import { normalizeSiteBaseUrl } from "@/lib/public/normalize-site-base-url";

describe("normalizeSiteBaseUrl", () => {
  it("repairs a collapsed protocol (https:/host → https://host)", () => {
    expect(normalizeSiteBaseUrl("https:/clinicaando.es")).toBe("https://clinicaando.es");
    expect(normalizeSiteBaseUrl("http:/example.com")).toBe("http://example.com");
  });

  it("prepends https:// for a bare host", () => {
    expect(normalizeSiteBaseUrl("example.com")).toBe("https://example.com");
    expect(normalizeSiteBaseUrl("www.example.com")).toBe("https://www.example.com");
  });

  it("strips trailing slashes", () => {
    expect(normalizeSiteBaseUrl("https://example.com/")).toBe("https://example.com");
    expect(normalizeSiteBaseUrl("https://example.com///")).toBe("https://example.com");
  });

  it("leaves an already-valid URL unchanged", () => {
    expect(normalizeSiteBaseUrl("https://example.com")).toBe("https://example.com");
    expect(normalizeSiteBaseUrl("https://www.example.com/path")).toBe(
      "https://www.example.com/path",
    );
  });

  it("returns '' when there is no usable host", () => {
    expect(normalizeSiteBaseUrl("")).toBe("");
    expect(normalizeSiteBaseUrl("   ")).toBe("");
    expect(normalizeSiteBaseUrl(undefined)).toBe("");
    expect(normalizeSiteBaseUrl(null)).toBe("");
    expect(normalizeSiteBaseUrl("/relative/path")).toBe("");
    expect(normalizeSiteBaseUrl("not a url")).toBe("");
  });

  it("trims surrounding whitespace before normalizing", () => {
    expect(normalizeSiteBaseUrl("  https:/example.com/  ")).toBe("https://example.com");
  });

  it("preserves a query string while stripping the trailing slash", () => {
    expect(normalizeSiteBaseUrl("https://example.com/?a=1&b=2")).toBe(
      "https://example.com/?a=1&b=2",
    );
  });
});
