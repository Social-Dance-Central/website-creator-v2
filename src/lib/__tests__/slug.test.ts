import { generateSlug, isReservedSlug } from "@/lib/slug";

describe("generateSlug", () => {
  it("lowercases and hyphenates words", () => {
    expect(generateSlug("Hello World")).toBe("hello-world");
  });

  it("strips special characters", () => {
    expect(generateSlug("Café & Bar!")).toBe("caf-bar");
  });

  it("collapses multiple spaces and hyphens", () => {
    expect(generateSlug("foo   bar--baz")).toBe("foo-bar-baz");
  });

  it("trims leading and trailing hyphens", () => {
    expect(generateSlug("  --hello--  ")).toBe("hello");
  });
});

describe("isReservedSlug", () => {
  it("returns true for reserved slugs", () => {
    expect(isReservedSlug("api")).toBe(true);
    expect(isReservedSlug("assets")).toBe(true);
    expect(isReservedSlug("media")).toBe(true);
    expect(isReservedSlug("auth")).toBe(true);
    expect(isReservedSlug("edit")).toBe(true);
    expect(isReservedSlug("sign-in")).toBe(true);
    expect(isReservedSlug("p")).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(isReservedSlug("EDIT")).toBe(true);
  });

  it("returns false for non-reserved slugs", () => {
    expect(isReservedSlug("my-page")).toBe(false);
    expect(isReservedSlug("about")).toBe(false);
    expect(isReservedSlug("blog")).toBe(false);
    expect(isReservedSlug(" BLOG ")).toBe(false);
  });

  it("returns false for empty string", () => {
    expect(isReservedSlug("")).toBe(false);
  });
});
