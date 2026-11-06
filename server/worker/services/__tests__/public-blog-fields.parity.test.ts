// @vitest-environment node
/**
 * SEC-PUB-3: the exported client bundle's `src/data/blogData.ts` is built from an ALLOWLIST
 * (PUBLIC_BLOG_FIELDS), like pageData (public-page-fields.parity.test.ts). These tests keep it
 * honest:
 *
 * - every blog post field is classified exactly once: the blog schema (`blogPostSchema`)
 *   AND every `blog_posts` column the migrations create or add, so a new column forces a
 *   decision instead of shipping in every customer site;
 * - no private field is read by the SHIPPED code (the real generator's output, comments
 *   stripped), so the allowlist never hides a field a customer site needs;
 * - an unknown field and the private ones are not exported; the public ones are.
 */
import { describe, it, expect, beforeAll, vi } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { transform } from "esbuild";
import { generateWebapp } from "../webapp-generator.js";
import { NON_PUBLIC_BLOG_FIELDS, PUBLIC_BLOG_FIELDS } from "../public-blog-fields.js";
import type { InMemoryFile } from "../../../shared/types.js";

vi.mock("../../config/env.js", () => ({
  env: { R2_ENDPOINT: "", R2_ACCESS_KEY: "", R2_SECRET_KEY: "" } as Record<string, string | undefined>,
}));

const NON_PUBLIC = new Set<string>(NON_PUBLIC_BLOG_FIELDS);
const MIGRATIONS_DIR = resolve(__dirname, "../../../../supabase/migrations");

/** Every `blog_posts` column the migrations leave in place (created, added, minus dropped). */
function blogPostColumns(): string[] {
  const columns = new Set<string>();
  for (const file of readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8").replace(/--[^\n]*/g, "");
    const create = /CREATE TABLE(?: IF NOT EXISTS)? (?:public\.)?blog_posts \(([\s\S]*?)\n\);/i.exec(sql);
    if (create?.[1]) {
      for (const line of create[1].split("\n")) {
        const name = /^\s*([a-z_][a-z0-9_]*)\s+[a-z]/i.exec(line)?.[1];
        if (name && !/^(UNIQUE|PRIMARY|CONSTRAINT|CHECK|FOREIGN)$/i.test(name)) columns.add(name);
      }
    }
    for (const m of sql.matchAll(/ALTER TABLE (?:IF EXISTS )?(?:public\.)?blog_posts\s+ADD COLUMN (?:IF NOT EXISTS )?([a-z_][a-z0-9_]*)/gi)) {
      if (m[1]) columns.add(m[1]);
    }
    for (const m of sql.matchAll(/ALTER TABLE (?:IF EXISTS )?(?:public\.)?blog_posts\s+DROP COLUMN (?:IF EXISTS )?([a-z_][a-z0-9_]*)/gi)) {
      if (m[1]) columns.delete(m[1]);
    }
  }
  return [...columns];
}

/** The keys of `blogPostSchema` (src/schemas/blog.ts), read as text: server tests do not import editor code. */
const SCHEMA_FIELDS = [
  ...readFileSync(resolve(__dirname, "../../../../src/schemas/blog.ts"), "utf8")
    .matchAll(/^ {2}([a-z_][a-z0-9_]*): z\./gm),
].map((m) => m[1] ?? "");

function fullPost(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...Object.fromEntries(SCHEMA_FIELDS.map((k) => [k, `value-${k}`])),
    tags: ["salsa"],
    published: true,
    cta_enabled: true,
    ...extra,
  };
}

async function generate(blogData: Array<Record<string, unknown>>): Promise<InMemoryFile[]> {
  const dir = mkdtempSync(join(tmpdir(), "public-blog-fields-"));
  try {
    const output = await generateWebapp(
      {
        pageData: { id: "site", slug: "site", title: "Blog", sections: [] },
        blogData,
        supabaseUrl: "https://example.supabase.co",
        supabaseAnonKey: "fixture",
        siteConfig: {},
      },
      dir,
    );
    expect(output.success).toBe(true);
    return output.files;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function shippedPosts(files: InMemoryFile[]): Array<Record<string, unknown>> {
  const content = files.find((f) => f.path === "src/data/blogData.ts")?.content ?? "";
  return JSON.parse(content.slice(content.indexOf("= [") + 2, content.indexOf("] as BlogPost[]") + 1)) as Array<Record<string, unknown>>;
}

describe("PUBLIC_BLOG_FIELDS classification", () => {
  it("classifies every blog schema field and every blog_posts column exactly once", () => {
    const columns = blogPostColumns();
    expect(SCHEMA_FIELDS).toContain("cta_url");
    expect(columns).toContain("focus_keyword");
    expect(columns).toContain("cta_url");
    const all = [...new Set([...SCHEMA_FIELDS, ...columns])];
    expect(all.filter((k) => !PUBLIC_BLOG_FIELDS.has(k) && !NON_PUBLIC.has(k))).toEqual([]);
    expect(all.filter((k) => PUBLIC_BLOG_FIELDS.has(k) && NON_PUBLIC.has(k))).toEqual([]);
    expect([...PUBLIC_BLOG_FIELDS, ...NON_PUBLIC].filter((k) => !all.includes(k))).toEqual([]);
  });
});

describe("blogData.ts in the exported site", () => {
  let files: InMemoryFile[] = [];

  beforeAll(async () => {
    files = await generate([fullPost({ organizer_private_note: "do-not-ship-marker" })]);
  }, 60_000);

  it("ships every public field and nothing else", () => {
    const [post] = shippedPosts(files);
    expect(Object.keys(post ?? {}).sort()).toEqual([...PUBLIC_BLOG_FIELDS].sort());
    const content = files.find((f) => f.path === "src/data/blogData.ts")?.content ?? "";
    expect(content).not.toContain("do-not-ship-marker");
    for (const field of NON_PUBLIC) expect(content).not.toContain(`value-${field}`);
  });

  it("never reads a private blog field in shipped code", async () => {
    const code = files.filter(
      (f) =>
        f.encoding === "utf8" &&
        /\.(tsx?|m?js)$/.test(f.path) &&
        !f.path.endsWith(".d.ts") &&
        !f.path.startsWith("src/data/") &&
        !f.path.startsWith(".railway/"),
    );
    const stripped = await Promise.all(code.map(async (f) => {
      const loader = f.path.endsWith(".tsx") ? "tsx" : f.path.endsWith(".ts") ? "ts" : "js";
      return (await transform(f.content, { loader, format: "esm", legalComments: "none" })).code;
    }));
    const words = new Set(stripped.join("\n").match(/\w+/g) ?? []);
    // Sanity: the scan sees fields the blog pages do read.
    for (const field of ["featured_image_alt", "published_at", "cta_url"]) expect(words.has(field), field).toBe(true);
    expect([...NON_PUBLIC].filter((k) => words.has(k))).toEqual([]);
  });
});
