import { isReservedSlug, slugifyAscii } from "@/lib/slug";

describe("slugifyAscii", () => {
  it("lowercases and hyphenates words", () => {
    expect(slugifyAscii("Hello World", "x")).toBe("hello-world");
  });

  it("strips accents instead of dropping the letter", () => {
    expect(slugifyAscii("Año nuevo", "x")).toBe("ano-nuevo");
    expect(slugifyAscii("Café & Bar!", "x")).toBe("cafe-bar");
  });

  it("collapses runs and trims hyphens", () => {
    expect(slugifyAscii("  --foo   bar--baz--  ", "x")).toBe("foo-bar-baz");
  });

  it("falls back when nothing usable is left", () => {
    expect(slugifyAscii("日本語", "day")).toBe("day");
    expect(slugifyAscii("", "my")).toBe("my");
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
    // `manage` is blocked only as a NEW claim (see NEW_ONLY_RESERVED_SLUGS).
    expect(isReservedSlug("manage")).toBe(false);
    expect(isNewOnlyReservedSlug("manage")).toBe(true);
    expect(isValidPageSlug("manage")).toBe(false);
    expect(isValidPageSlug("manage-team")).toBe(true);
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

// ── Page-route rules (mirror of the DB trigger) ──────────────────────────────
import {
  MAX_PAGE_DEPTH,
  PAGE_SLUG_FORMAT_HINT,
  PAGE_SLUG_PATTERN,
  RESERVED_SLUGS,
  getPageSlugWarning,
  isNewOnlyReservedSlug,
  getPageSlugError,
  getPageSlugHint,
  isValidPageSlug,
  normalizePageSlug,
  normalizePageSlugWhileTyping,
} from "@/lib/slug";

describe("PAGE_SLUG_PATTERN / isValidPageSlug", () => {
  it.each(["a", "a-b", "a1-b2", "about-us", "2026", "blog"])("accepts %s", (slug) => {
    expect(PAGE_SLUG_PATTERN.test(slug)).toBe(true);
    expect(isValidPageSlug(slug)).toBe(true);
  });

  it.each(["", "-a", "a-", "a--b", "a_b", "A", "Ab", "a b", "próximos", "a/b", " a"])(
    "rejects %j",
    (slug) => {
      expect(isValidPageSlug(slug)).toBe(false);
    },
  );

  it("rejects every reserved slug even though it matches the format", () => {
    for (const slug of RESERVED_SLUGS) {
      expect(PAGE_SLUG_PATTERN.test(slug)).toBe(true);
      expect(isValidPageSlug(slug)).toBe(false);
    }
  });

  it("caps nesting at five levels (the trigger raises at depth > 4)", () => {
    expect(MAX_PAGE_DEPTH).toBe(5);
  });
});

describe("normalizePageSlugWhileTyping", () => {
  it.each([
    ["café", "cafe"],
    ["my-", "my-"],
    ["my ", "my-"],
    ["-x", "x"],
    ["My  Page", "my-page"],
    ["Próximos_", "proximos-"],
    ["", ""],
  ])("%j → %j", (input, expected) => {
    expect(normalizePageSlugWhileTyping(input)).toBe(expected);
  });
});

describe("normalizePageSlug", () => {
  it.each([
    ["Próximos Eventos", "proximos-eventos"],
    ["my_page", "my-page"],
    [" -Hello--World- ", "hello-world"],
    ["ñandú", "nandu"],
    ["Contacto--", "contacto"],
    ["a--b", "a-b"],
    ["日本", ""],
    ["", ""],
  ])("%j → %j", (input, expected) => {
    expect(normalizePageSlug(input)).toBe(expected);
  });

  it("is idempotent and its output is always valid or empty", () => {
    for (const input of ["Próximos Eventos", "my_page", "a--b", "x"]) {
      const once = normalizePageSlug(input);
      expect(normalizePageSlug(once)).toBe(once);
      expect(once === "" || PAGE_SLUG_PATTERN.test(once)).toBe(true);
    }
  });
});

describe("getPageSlugError / getPageSlugHint", () => {
  it("accepts an empty slug (draft page) and only hints", () => {
    expect(getPageSlugError("")).toBeNull();
    expect(getPageSlugHint("")).toMatch(/no url yet/i);
    expect(getPageSlugHint("about")).toBeNull();
  });

  it("blocks choosing `manage` anew but lets a page that already has it keep it, with a warning (SEC-PUB-12)", () => {
    expect(getPageSlugError("manage")).toBe('"/manage" is reserved for system use');
    expect(getPageSlugError("manage", [], "about")).toBe('"/manage" is reserved for system use');
    expect(getPageSlugError("manage", [], "manage")).toBeNull();
    expect(getPageSlugWarning("manage", "manage")).toMatch(/wristband scanner/);
    expect(getPageSlugWarning("manage", "about")).toBeNull();
    expect(getPageSlugWarning("about", "about")).toBeNull();
  });

  it("names the reserved slug", () => {
    expect(getPageSlugError("edit")).toBe('"/edit" is reserved for system use');
  });

  it("explains the format", () => {
    expect(getPageSlugError("a--b")).toBe(PAGE_SLUG_FORMAT_HINT);
    expect(getPageSlugError("-a")).toBe(PAGE_SLUG_FORMAT_HINT);
  });

  it("flags duplicates by exact match only", () => {
    expect(getPageSlugError("about", ["about"])).toBe('"/about" is already used by another page');
    expect(getPageSlugError("about", ["about-us"])).toBeNull();
  });
});
