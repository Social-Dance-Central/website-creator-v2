// @vitest-environment node
import { describe, it, expect } from "vitest";
import { pageMediaPrefix, filterKeysToPage } from "../media-paths.js";

const PAGE = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";

describe("pageMediaPrefix — server-derived upload prefix (never client-chosen)", () => {
  it("scopes to the page prefix when no subdir is given", () => {
    expect(pageMediaPrefix(PAGE)).toBe(`pages/${PAGE}`);
  });

  it("appends a single subdir segment under the page prefix", () => {
    expect(pageMediaPrefix(PAGE, "downloads")).toBe(`pages/${PAGE}/downloads`);
  });

  it("always remains under the owning page's prefix", () => {
    expect(pageMediaPrefix(PAGE, "downloads").startsWith(`pages/${PAGE}/`)).toBe(true);
  });
});

describe("filterKeysToPage — delete is bounded to the owning page's prefix", () => {
  it("keeps only keys under pages/{pageId}/", () => {
    const keys = [
      `pages/${PAGE}/a.png`,
      `pages/${PAGE}/downloads/b.pdf`,
      `pages/${OTHER}/c.png`, // cross-tenant — must be dropped
      `uploads/d.png`, // outside any page — must be dropped
      `pages/${PAGE}`, // prefix without trailing slash — not a child key, dropped
    ];
    expect(filterKeysToPage(keys, PAGE)).toEqual([
      `pages/${PAGE}/a.png`,
      `pages/${PAGE}/downloads/b.pdf`,
    ]);
  });

  it("drops a sibling page whose id is a prefix-collision guard", () => {
    // Ensure we match on the trailing slash, not a bare string prefix, so
    // `pages/{PAGE}-evil/...` can't slip through.
    const keys = [`pages/${PAGE}-evil/x.png`, `pages/${PAGE}/ok.png`];
    expect(filterKeysToPage(keys, PAGE)).toEqual([`pages/${PAGE}/ok.png`]);
  });

  it("returns an empty list when nothing belongs to the page", () => {
    expect(filterKeysToPage([`pages/${OTHER}/x.png`], PAGE)).toEqual([]);
  });
});
