// @vitest-environment node
/**
 * The exported client bundle's `src/data/pageData.ts` is built from an
 * ALLOWLIST (PUBLIC_PAGE_FIELDS). These tests keep that list honest in both directions:
 *
 * - every page field the worker loads is classified exactly once (public or NON_PUBLIC), so a
 *   new field forces a decision instead of shipping (or vanishing) silently. The field set is
 *   what `rpcResponseToAppPage` (the export job's page reader) produces, i.e. every Page schema
 *   field: adapters.roundtrip.test.ts pins those registries to `pageSchema`;
 * - every Page field the SHIPPED code reads is public. "Shipped code" is the real
 *   generator's output for a plain and an app-mode site (every collected component, lib,
 *   hook, shared registry and generated template), comments stripped by esbuild, so a
 *   field a customer site needs can never be dropped by the allowlist;
 * - an unknown new field is not exported, and the private fields stay out.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { transform } from "esbuild";
import { rpcResponseToAppPage, type RpcFullPage } from "../../../shared/page-adapter.js";
import { generateWebapp, withPublicPageFields } from "../webapp-generator.js";
import { NON_PUBLIC_PAGE_FIELDS, PUBLIC_PAGE_FIELDS } from "../public-page-fields.js";
import { appModePageData } from "./app-mode-export-fixture.js";
import type { InMemoryFile } from "../../../shared/types.js";

vi.mock("../../config/env.js", () => ({
  env: { R2_ENDPOINT: "", R2_ACCESS_KEY: "", R2_SECRET_KEY: "" } as Record<string, string | undefined>,
}));

/** Fields the export generator adds to pageData itself (not Page schema keys). */
const GENERATOR_ADDED_FIELDS = ["child_pages"];

/** Every key the export job's page reader produces (the same set as the Page schema). */
const SCHEMA_FIELDS = Object.keys(
  rpcResponseToAppPage({
    page: {
      id: "p", owner_id: "o", slug: "s", status: "draft", default_locale: "en", hero_layout: "centered",
      hero_content: {}, nav_mode: "scroll", nav_links: [], social_links: [], created_at: "", updated_at: "",
    },
    settings: { settings: {} },
    sections: [],
    translations: [{ locale: "es", hero_content: {} }],
    blog_posts: [],
  } satisfies RpcFullPage),
);
const NON_PUBLIC = new Set<string>(NON_PUBLIC_PAGE_FIELDS);
/** Private fields whose names are also ordinary words in shipped code (`res.status`, a package `version`). */
const COMMON_WORDS = new Set(["version", "status"]);

function parseShippedPageData(files: InMemoryFile[]): Record<string, unknown> {
  const content = files.find((f) => f.path === "src/data/pageData.ts")?.content ?? "";
  return JSON.parse(content.slice(content.indexOf("= {") + 2, content.lastIndexOf("}") + 1)) as Record<string, unknown>;
}

async function generate(pageData: Record<string, unknown>): Promise<InMemoryFile[]> {
  const dir = mkdtempSync(join(tmpdir(), "public-page-fields-"));
  try {
    const output = await generateWebapp(
      { pageData, supabaseUrl: "https://example.supabase.co", supabaseAnonKey: "fixture", siteConfig: {} },
      dir,
    );
    expect(output.success).toBe(true);
    return output.files;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The shipped program text: every generated code file except the baked data, comments stripped. */
async function shippedCode(files: InMemoryFile[]): Promise<string> {
  const code = files.filter(
    (f) =>
      f.encoding === "utf8" &&
      /\.(tsx?|m?js)$/.test(f.path) &&
      !f.path.endsWith(".d.ts") &&
      !f.path.startsWith("src/data/") &&
      !f.path.startsWith(".railway/"),
  );
  const stripped = await Promise.all(
    code.map(async (f) => {
      const loader = f.path.endsWith(".tsx") ? "tsx" : f.path.endsWith(".ts") ? "ts" : "js";
      return (await transform(f.content, { loader, format: "esm", legalComments: "none" })).code;
    }),
  );
  return stripped.join("\n");
}

describe("PUBLIC_PAGE_FIELDS classification", () => {
  it("classifies every page field exactly once", () => {
    const unclassified = SCHEMA_FIELDS.filter((k) => !PUBLIC_PAGE_FIELDS.has(k) && !NON_PUBLIC.has(k));
    const both = SCHEMA_FIELDS.filter((k) => PUBLIC_PAGE_FIELDS.has(k) && NON_PUBLIC.has(k));
    expect(unclassified).toEqual([]);
    expect(both).toEqual([]);
  });

  it("names only real fields (page fields or the generator's child_pages)", () => {
    const known = new Set([...SCHEMA_FIELDS, ...GENERATOR_ADDED_FIELDS]);
    expect([...PUBLIC_PAGE_FIELDS].filter((k) => !known.has(k))).toEqual([]);
    expect([...NON_PUBLIC].filter((k) => !known.has(k))).toEqual([]);
  });
});

describe("google_places_api_key is admin-only server config, never public", () => {
  it("is classified NON_PUBLIC and absent from PUBLIC_PAGE_FIELDS", () => {
    expect(PUBLIC_PAGE_FIELDS.has("google_places_api_key")).toBe(false);
    expect(NON_PUBLIC.has("google_places_api_key")).toBe(true);
  });

  it("is never baked into the exported page data or any shipped file", async () => {
    const SECRET = "AIza-SECRET-TEST-KEY-should-never-ship";
    const files = await generate({
      id: "site",
      slug: "site",
      title: "Reviews",
      google_places_api_key: SECRET,
      // A testimonials section with NO Place ID: nothing to fetch (so no network call),
      // but the page still carries the key through the generator.
      sections: [
        { id: "t", type: "testimonials", show: true, content: { testimonials: [{ authorName: "A", quote: "q" }] } },
      ],
    });
    const baked = parseShippedPageData(files);
    expect(baked).not.toHaveProperty("google_places_api_key");
    const code = await shippedCode(files);
    const bakedText = files.find((f) => f.path === "src/data/pageData.ts")?.content ?? "";
    expect(code).not.toContain(SECRET);
    expect(bakedText).not.toContain(SECRET);
  });
});

describe("PUBLIC_PAGE_FIELDS covers every Page field the exported site reads", () => {
  let code = "";
  /** Every identifier-like word of the shipped program (property names, string keys). */
  let words = new Set<string>();
  let appFiles: InMemoryFile[] = [];

  beforeAll(async () => {
    const plain = await generate({ id: "site", slug: "site", title: "Plain", sections: [] });
    appFiles = await generate(appModePageData());
    code = `${await shippedCode(plain)}\n${await shippedCode(appFiles)}`;
    words = new Set(code.match(/\w+/g) ?? []);
  }, 60_000);

  afterAll(() => {
    code = "";
    words = new Set();
  });

  it("scans a non-trivial program (sanity)", () => {
    // Fields read by well-known public code: if these are not found, the scan is broken.
    for (const field of ["hero_layout", "nav_layout", "app_timezone", "footer_bg_type", "robots_follow"]) {
      expect(words.has(field), field).toBe(true);
    }
  });

  it("keeps every page field that shipped code mentions, including the ones the generator adds", () => {
    // `child_pages` is not a Page schema key: the generator adds it, and the site reads it.
    const readButDropped = [...SCHEMA_FIELDS, ...GENERATOR_ADDED_FIELDS].filter(
      (k) => !PUBLIC_PAGE_FIELDS.has(k) && !COMMON_WORDS.has(k) && words.has(k),
    );
    expect(readButDropped).toEqual([]);
    for (const field of GENERATOR_ADDED_FIELDS) expect(words.has(field), `shipped code reads ${field}`).toBe(true);
  });

  it("never reads the private bookkeeping fields from the page", () => {
    expect(code).not.toMatch(/\b(page|pageData)\??\.(version|status)\b/);
  });

  it("ships every public field the app-mode fixture sets", () => {
    const shipped = parseShippedPageData(appFiles);
    const fixture = appModePageData();
    const expected = Object.keys(fixture).filter((k) => PUBLIC_PAGE_FIELDS.has(k) && fixture[k] !== null);
    for (const key of expected) expect(shipped).toHaveProperty(key);
  });
});

describe("withPublicPageFields", () => {
  it("drops a field nobody classified (a new private setting does not ship by default)", async () => {
    const files = await generate({
      id: "site",
      slug: "site",
      title: "Fixture",
      sections: [],
      organizer_private_note: "do-not-ship-marker",
    });
    const shipped = parseShippedPageData(files);
    expect(shipped).not.toHaveProperty("organizer_private_note");
    expect(files.find((f) => f.path === "src/data/pageData.ts")?.content).not.toContain("do-not-ship-marker");
    expect(shipped.title).toBe("Fixture");
  });

  it("drops every NON_PUBLIC field and keeps public ones", () => {
    const input = Object.fromEntries(
      [...NON_PUBLIC, "title", "color_primary", "app_mode"].map((k) => [k, `value-${k}`]),
    );
    const out = withPublicPageFields(input);
    expect(Object.keys(out).sort()).toEqual(["app_mode", "color_primary", "title"]);
  });
});
