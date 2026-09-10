// @vitest-environment node
/**
 * Tests for server/shared/media-keys.ts — the R2 key layout that IS the tenant
 * boundary. Producers (presign, migration, SVG) and consumers (cleanup,
 * ownership checks) must all agree on these strings.
 */
import { describe, it, expect } from "vitest";
import {
  isPageMediaKey,
  mediaKeyPrefixForPage,
  mediaUploadPathForPage,
} from "../media-keys.js";

const PAGE = "123e4567-e89b-12d3-a456-426614174000";
const OTHER = "00000000-0000-4000-8000-000000000000";

describe("media key layout", () => {
  it("scopes a page's whole subtree with a trailing slash", () => {
    expect(mediaKeyPrefixForPage(PAGE)).toBe(`pages/${PAGE}/`);
  });

  it("puts new uploads under the page subtree, without a trailing slash", () => {
    // generateMediaUploadUrl appends `/{uuid}-{filename}` to this path.
    expect(mediaUploadPathForPage(PAGE)).toBe(`pages/${PAGE}/media`);
    expect(mediaUploadPathForPage(PAGE).startsWith(mediaKeyPrefixForPage(PAGE))).toBe(true);
  });

  it("accepts keys under the upload path and legacy keys directly under the page", () => {
    expect(isPageMediaKey(`${mediaUploadPathForPage(PAGE)}/photo.jpg`, PAGE)).toBe(true);
    expect(isPageMediaKey(`${mediaKeyPrefixForPage(PAGE)}legacy.jpg`, PAGE)).toBe(true);
  });

  it("rejects another page's subtree and prefix-collision neighbours", () => {
    expect(isPageMediaKey(`${mediaUploadPathForPage(OTHER)}/photo.jpg`, PAGE)).toBe(false);
    expect(isPageMediaKey(`pages/${PAGE}0/photo.jpg`, PAGE)).toBe(false);
  });
});
