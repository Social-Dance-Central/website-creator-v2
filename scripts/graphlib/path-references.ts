/**
 * path-references — every repo path the docs name must exist. Checked by `npm run graph:check`
 * (and so on every pull request), next to the removed-vocabulary guard.
 *
 * Why: prompts and guides are "verified" against the source's hash, not against the files they
 * mention. A test that is deleted, renamed or moved leaves `Run: npx vitest run <old path>` and
 * "see <Name>.test.tsx" behind, and nothing notices until someone runs the command. Test-file prompts
 * are untracked by the hash, so they never even go stale.
 *
 * What is checked (`scanPathReferences`), over the same current prose as removed-vocabulary
 * (`docs/**` minus the logs, README/AGENTS, the backend READMEs, `.claude/skills/**`):
 *   - a repo path (`src/…`, `server/…`, `scripts/…`, `supabase/…`, `supabase-app/…`, `docs/…`,
 *     `.github/…`, `.railway/…`) must exist as a file or directory. `{a,b}` is expanded; a path with
 *     a glob or placeholder (`*`, `<name>`, `$VAR`, `…`) is a pattern, not a reference, and is skipped;
 *   - a bare source file name (`<Name>.test.tsx`, `<name>.ts`, `core.mjs`) must be the name of some
 *     file in the repository;
 * and over non-test and test source under `src/`, `server/` and `scripts/`:
 *   - a `@file <name>` header must name the file it is in.
 * Names that are deliberately not in the tree (a GENERATED export project's `src/data/pageData.ts`,
 * the gitignored generated database types) are listed in `NOT_IN_TREE` with the reason.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { proseFiles, walk } from "./removed-vocabulary.ts";

/**
 * Names that look like repo paths but are not in the tree on purpose, each with the reason:
 * files of a GENERATED export project, locally generated (gitignored) files, and non-repo tokens.
 */
export const NOT_IN_TREE: Readonly<Record<string, string>> = {
  "src/data/pageData.ts": "the exported project's page data, written by the export generator",
  "src/data/blogData.ts": "the exported project's blog data, written by the export generator",
  "src/main.tsx": "the exported project's client entry, written by scaffold.ts",
  "src/entry-server.tsx": "the exported project's SSR entry, written by scaffold.ts",
  "entry-server.tsx": "the exported project's SSR entry, written by scaffold.ts",
  "entry-client.tsx": "the exported project's client entry, written by scaffold.ts",
  "pageData.ts": "the exported project's page data module",
  "blogData.ts": "the exported project's blog data module",
  "src/shared/": "the exported project's copy of the browser-safe server/shared modules (file-collector.ts)",
  "src/lib/site-config.ts": "the exported project's site-config module, written by scaffold.ts",
  "site-config.ts": "the exported project's site-config module, written by scaffold.ts",
  "src/pages/Manage.tsx": "the exported project's /manage page, written by webapp-generator.ts",
  "Manage.tsx": "the exported project's /manage page, written by webapp-generator.ts",
  "src/types/database.generated.ts": "generated locally by `npm run db:types` (gitignored)",
  "supabase/tap/supabase": "the Homebrew tap of the Supabase CLI, not a path",
};

/** Listed in `NOT_IN_TREE` (an entry ending in `/` covers everything under it). */
function notInTree(ref: string): boolean {
  return Object.keys(NOT_IN_TREE).some((k) => (k.endsWith("/") ? ref.startsWith(k) : ref === k));
}

const REPO_DIRS = ["src", "server", "scripts", "supabase", "supabase-app", "docs", "\\.github", "\\.railway"];
// eslint-disable-next-line security/detect-non-literal-regexp -- built from the constant REPO_DIRS list above
const REPO_PATH = new RegExp(
  `(?<![\\w@./~*<>$-])((?:${REPO_DIRS.join("|")})/(?:[\\w.{*<$…][\\w.\\-/{},\\[\\]*<>$…]*)?)`,
  "g",
);
/** A bare file name; one inside a `{a,b}` list belongs to its repo path, which is checked above. */
const SOURCE_NAME = /(?<![\w@./~*<>${},-])([A-Za-z0-9_][\w.-]*\.(?:tsx|ts|mjs|cjs))(?![\w/-])/g;
const PLACEHOLDER = /[*<>$…]|\.\.\./;
const FILE_HEADER = /@file\s+([\w.-]+\.[cm]?[jt]sx?)\b/;

/**
 * `src/server`, `scripts/handlers`: one segment, no extension, no trailing slash — an "a or b"
 * slash in prose far more often than a directory reference, so it is not checked.
 */
function isProseSlash(ref: string): boolean {
  const rest = ref.slice(ref.indexOf("/") + 1);
  return rest !== "" && !rest.includes("/") && !/\.\w+$/.test(rest);
}

export interface PathReferenceHit {
  file: string;
  line: number;
  reference: string;
  problem: string;
}

/** `a/{b,c}.ts` → `a/b.ts`, `a/c.ts` (one level, enough for prose). */
export function expandBraces(ref: string): string[] {
  const m = /\{([^{}]*)\}/.exec(ref);
  if (!m) return [ref];
  return (m[1] ?? "").split(",").flatMap((part) => expandBraces(ref.slice(0, m.index) + part + ref.slice(m.index + m[0].length)));
}

export interface RepoIndex {
  exists: (rel: string) => boolean;
  /** An extension-less module path (`src/lib/media-upload`) or a numbered prefix (`migrations/0002`). */
  hasPrefix: (rel: string) => boolean;
  hasBasename: (name: string) => boolean;
}

export function indexFiles(files: readonly string[]): RepoIndex {
  const all = new Set<string>();
  const dirs = new Set<string>();
  const basenames = new Set<string>();
  for (const f of files) {
    all.add(f);
    basenames.add(path.posix.basename(f));
    let dir = path.posix.dirname(f);
    while (dir !== "." && !dirs.has(dir)) {
      dirs.add(dir);
      dir = path.posix.dirname(dir);
    }
  }
  return {
    exists: (rel) => {
      const clean = rel.replace(/\/+$/, "");
      return all.has(clean) || dirs.has(clean);
    },
    hasPrefix: (rel) => !/\.\w+$/.test(rel) && files.some((f) => f.startsWith(`${rel}.`) || f.startsWith(`${rel}_`)),
    hasBasename: (name) => basenames.has(name),
  };
}

/** Tracked + untracked-but-not-ignored files (a worktree's new files count); a plain walk outside git. */
export function listRepoFiles(root: string): string[] {
  try {
    const out = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 64 * 1024 * 1024,
    });
    return out.split("\0").filter(Boolean);
  } catch {
    return walk(root, ".", (rel) => !rel.startsWith(".git/") && !rel.includes("/dist/") && !rel.startsWith("dist/"));
  }
}

/** Broken path references in one prose file. */
export function findBrokenPathReferences(file: string, text: string, repo: RepoIndex): PathReferenceHit[] {
  const hits: PathReferenceHit[] = [];
  for (const [i, line] of text.split("\n").entries()) {
    const seen = new Set<string>();
    const report = (reference: string, problem: string) => {
      if (seen.has(reference)) return;
      seen.add(reference);
      hits.push({ file, line: i + 1, reference, problem });
    };
    for (const m of line.matchAll(REPO_PATH)) {
      const raw = (m[1] ?? "").replace(/[.,;:)\]]+$/, "");
      for (const ref of expandBraces(raw)) {
        if (PLACEHOLDER.test(ref) || notInTree(ref) || isProseSlash(ref)) continue;
        if (!repo.exists(ref) && !repo.hasPrefix(ref)) report(ref, "no such file or directory");
      }
    }
    for (const m of line.matchAll(SOURCE_NAME)) {
      const name = m[1] ?? "";
      if (notInTree(name) || repo.hasBasename(name)) continue;
      report(name, "no file of that name in the repository");
    }
  }
  return hits;
}

/** A `@file` header that names another file (the header outlived a rename). */
export function findWrongFileHeader(file: string, text: string): PathReferenceHit[] {
  const lines = text.split("\n").slice(0, 15);
  for (const [i, line] of lines.entries()) {
    const m = FILE_HEADER.exec(line);
    if (!m) continue;
    const named = path.posix.basename(m[1] ?? "");
    if (named === path.posix.basename(file)) return [];
    return [{ file, line: i + 1, reference: named, problem: `the @file header names another file (this is ${path.posix.basename(file)})` }];
  }
  return [];
}

/** Scan the repository at `root`; an empty array means every named path exists. */
export function scanPathReferences(root: string, files: readonly string[] = listRepoFiles(root)): PathReferenceHit[] {
  const repo = indexFiles(files);
  const sources = files.filter((f) => /^(?:src|server|scripts)\//.test(f) && /\.(?:ts|tsx|mjs)$/.test(f) && !f.startsWith("scripts/archive/"));
  return [
    ...proseFiles(root).flatMap((f) => findBrokenPathReferences(f, readFileSync(path.join(root, f), "utf8"), repo)),
    ...sources.flatMap((f) => findWrongFileHeader(f, readFileSync(path.join(root, f), "utf8"))),
  ];
}

export function formatPathReferenceHit(h: PathReferenceHit): string {
  return `${h.file}:${String(h.line)}: \`${h.reference}\`: ${h.problem}; fix the reference from the current tree`;
}
