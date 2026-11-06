/**
 * removed-vocabulary — a denylist of names that belong to REMOVED features, checked by
 * `npm run graph:check` (and so on every pull request).
 *
 * Why: the graph's freshness hash covers the code, not the wording. A removal PR can re-stamp a
 * file's prompt without re-reading its prose, and comments are invisible to the hash, so
 * "verified" prompts, comments and docs kept describing the flag-off Immer editor (#668), the
 * explicit-save machinery (#673), the admin Instagram poster (#674) and the team-glow switch (#675)
 * as if they still existed. This list makes such wording fail as cheaply as a hash change does.
 *
 * What is scanned (`scanRemovedVocabulary`):
 *   - every graph prompt (`docs/codebase-graph/knowledge/file-prompts/**`, tests included), plus
 *     `README.md` and `AGENTS.md` — the current-architecture prose agents navigate by;
 *   - for entries with `inSource: true`, also every non-test `.ts/.tsx/.mjs` file under `src/` and
 *     `server/` (comments included). Entries whose word is legitimate elsewhere stay docs-only
 *     (e.g. `immer` is a German word in the public ui strings; `team_glow` is a schema key kept on
 *     purpose so stored pages still parse).
 * History stays possible: a line that says `removed in #NNN` (the PR that removed it) is allowed.
 * `docs/history/**` and `docs/size-budget-history.md` are logs and are not scanned.
 *
 * To extend: when a PR removes a feature, add one entry per removed identifier (an exact,
 * unambiguous name — not a common word), with the PR number in `removedIn`, and set `inSource`
 * unless the word is still legitimate somewhere in `src/` or `server/`. Then run
 * `npm run graph:check` and rewrite every hit from the current source (or mark it history).
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

export interface RemovedTerm {
  /** What the guard reports. */
  term: string;
  pattern: RegExp;
  /** The PR that removed it (`#NNN`). */
  removedIn: string;
  /** Also forbidden in non-test source under `src/` and `server/`. */
  inSource: boolean;
}

export const REMOVED_VOCABULARY: readonly RemovedTerm[] = [
  // #668 — the flag-off Immer + zundo editor store and the VITE_YJS_EDITOR build flag.
  { term: "VITE_YJS_EDITOR", pattern: /\bVITE_YJS_EDITOR\b/, removedIn: "#668", inSource: true },
  { term: "isCollabEditor", pattern: /\bisCollabEditor\b/, removedIn: "#668", inSource: true },
  { term: "getCollabStore", pattern: /\bgetCollabStore\b/, removedIn: "#668", inSource: true },
  { term: "createLocalEditorStore", pattern: /\bcreateLocalEditorStore\b/, removedIn: "#668", inSource: true },
  { term: "flag-off / flag-on", pattern: /\bflag-(?:off|on)\b/i, removedIn: "#668", inSource: true },
  { term: "zundo", pattern: /\bzundo\b/i, removedIn: "#668", inSource: true },
  { term: "Immer", pattern: /\bimmer\b/i, removedIn: "#668", inSource: false },
  // #673 — the explicit Save button, save-status strip, local backup and recovery dialog.
  { term: "saveStatus", pattern: /\bsaveStatus\b/, removedIn: "#673", inSource: true },
  { term: "savePage", pattern: /\bsavePage\b/, removedIn: "#673", inSource: true },
  { term: "hasUnsavedChanges", pattern: /\bhasUnsavedChanges\b/, removedIn: "#673", inSource: true },
  { term: "markSaved", pattern: /\bmarkSaved\b/, removedIn: "#673", inSource: true },
  { term: "persistedPage", pattern: /\bpersistedPage\b/, removedIn: "#673", inSource: true },
  { term: "BackupRecovery*", pattern: /\b(?:use)?BackupRecovery\w*|use-backup-recovery/, removedIn: "#673", inSource: true },
  { term: "auto backup", pattern: /use-auto-backup|\buseAutoBackup\b|\bBackupIndicator\b|\blib\/backup\b/, removedIn: "#673", inSource: true },
  // #674 — the admin Instagram export (day posters) and its layout config.
  { term: "poster layout", pattern: /\bposter[- ]layout\b|\bschedule-poster\b|\bInstagramExport\w*/i, removedIn: "#674", inSource: true },
  { term: "export_layout / export_background / export_logo", pattern: /\bexport_(?:layout|background|logo)\b|\bexportLogo\b/, removedIn: "#674", inSource: false },
  { term: "posterTitle", pattern: /\bposterTitle\b/, removedIn: "#674", inSource: true },
  // #675 — the "Team glow effects" switch (glow is always on; the stored key is ignored).
  { term: "teamGlow", pattern: /\bteamGlow\b/, removedIn: "#675", inSource: true },
  { term: "team_glow", pattern: /\bteam_glow\b/, removedIn: "#675", inSource: false },
  // #691 — groupRows' options bag: the row stagger is built in (ROW_STAGGER_MAX_MINUTES), not an option.
  { term: "staggerMinutes", pattern: /\bstaggerMinutes\b/, removedIn: "#691", inSource: true },
  { term: "GroupRowsOptions", pattern: /\bGroupRowsOptions\b/, removedIn: "#691", inSource: true },
];

/** A line that names the PR which removed the thing is history, not a claim about today. */
const HISTORY_MARKER = /\bremoved in #\d+/i;

export interface RemovedVocabularyHit {
  file: string;
  line: number;
  term: string;
  removedIn: string;
  text: string;
}

/** Hits of `terms` in one file's text (1-based line numbers). Lines carrying the history marker pass. */
export function findRemovedVocabulary(
  file: string,
  text: string,
  terms: readonly RemovedTerm[] = REMOVED_VOCABULARY,
): RemovedVocabularyHit[] {
  const hits: RemovedVocabularyHit[] = [];
  const lines = text.split("\n");
  for (const [i, line] of lines.entries()) {
    if (HISTORY_MARKER.test(line)) continue;
    for (const t of terms) {
      if (t.pattern.test(line)) {
        hits.push({ file, line: i + 1, term: t.term, removedIn: t.removedIn, text: line.trim().slice(0, 160) });
      }
    }
  }
  return hits;
}

const PROMPTS_DIR = "docs/codebase-graph/knowledge/file-prompts";
const DOC_FILES = ["README.md", "AGENTS.md"];
const SOURCE_DIRS = ["src", "server"];

function walk(root: string, dir: string, keep: (rel: string) => boolean): string[] {
  const abs = path.join(root, dir);
  if (!existsSync(abs)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(abs, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const rel = path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join("/");
    if (rel.includes("node_modules/")) continue;
    if (keep(rel)) out.push(rel);
  }
  return out.sort();
}

function isTestSource(rel: string): boolean {
  return rel.includes("/__tests__/") || /\.test\.[cm]?[jt]sx?$/.test(rel);
}

/** Scan the repository at `root`; an empty array means the removed vocabulary is gone. */
export function scanRemovedVocabulary(root: string): RemovedVocabularyHit[] {
  const docs = [
    ...walk(root, PROMPTS_DIR, (rel) => rel.endsWith(".prompt.md")),
    ...DOC_FILES.filter((f) => existsSync(path.join(root, f))),
  ];
  const sourceTerms = REMOVED_VOCABULARY.filter((t) => t.inSource);
  const sources = SOURCE_DIRS.flatMap((dir) =>
    walk(root, dir, (rel) => /\.(?:ts|tsx|mjs)$/.test(rel) && !isTestSource(rel)),
  );
  return [
    ...docs.flatMap((f) => findRemovedVocabulary(f, readFileSync(path.join(root, f), "utf8"))),
    ...sources.flatMap((f) => findRemovedVocabulary(f, readFileSync(path.join(root, f), "utf8"), sourceTerms)),
  ];
}

export function formatRemovedVocabularyHit(h: RemovedVocabularyHit): string {
  return `${h.file}:${String(h.line)}: "${h.term}" was removed in ${h.removedIn}; rewrite from the current source, or say "removed in ${h.removedIn}" — ${h.text}`;
}
