/**
 * removed-vocabulary — a denylist of names and phrases that belong to REMOVED features, checked by
 * `npm run graph:check` (and so on every pull request).
 *
 * Why: the graph's freshness hash covers the code, not the wording. A removal PR can re-stamp a
 * file's prompt without re-reading its prose, and comments are invisible to the hash, so
 * "verified" prompts, comments and docs kept describing the flag-off Immer editor (#668), the
 * explicit-save machinery (#673), the admin Instagram poster (#674) and the team-glow switch (#675)
 * as if they still existed. This list makes such wording fail as cheaply as a hash change does.
 *
 * What is scanned (`scanRemovedVocabulary`):
 *   - prose: every `*.md` under `docs/` (graph prompts, HANDOFF/INSIGHTS and the guides), `README.md`,
 *     `AGENTS.md`, `supabase/README.md`, `supabase-app/README.md` and `.claude/skills/**` — the
 *     current-architecture prose agents navigate by. `docs/history/**` and
 *     `docs/size-budget-history.md` are logs and are not scanned;
 *   - for entries with `inSource: true`, also every non-test `.ts/.tsx/.mjs` file under `src/`,
 *     `server/` and `scripts/` (comments included; `scripts/archive/**` is frozen history).
 * A word that is legitimate in a few files (the German "immer" in the attendee app's strings, the
 * `team_glow` schema key kept so stored pages still parse) is allowed per FILE in `allow`, with
 * the reason, never by dropping the whole term from the source scan.
 *
 * History stays possible, narrowly: a SENTENCE that says `removed in #NNN`, where #NNN is the PR
 * that removed THIS term (`removedIn`), may name it. Another PR number, or the marker in a
 * neighbouring sentence of the same line, does not exempt it.
 *
 * To extend: when a PR removes a feature, add one entry per removed identifier (an exact,
 * unambiguous name — not a common word) and per prose phrase people used for it, with the PR
 * number in `removedIn`. Set `inSource` unless the word only matters in prose. Then run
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
  /** Also forbidden in non-test source under `src/`, `server/` and `scripts/`. */
  inSource: boolean;
  /**
   * Files where the word is legitimate today (a repo path, or a directory prefix ending in `/`),
   * each with the reason. Keep it to the files that really need it.
   */
  allow?: Readonly<Record<string, string>>;
}

const GERMAN_UI_STRINGS = "the German UI word for \"always\" in the attendee app's strings";

export const REMOVED_VOCABULARY: readonly RemovedTerm[] = [
  // #668 — the flag-off Immer + zundo editor store and the VITE_YJS_EDITOR build flag.
  { term: "VITE_YJS_EDITOR", pattern: /\bVITE_YJS_EDITOR\b/, removedIn: "#668", inSource: true },
  { term: "isCollabEditor", pattern: /\bisCollabEditor\b/, removedIn: "#668", inSource: true },
  { term: "getCollabStore", pattern: /\bgetCollabStore\b/, removedIn: "#668", inSource: true },
  { term: "createLocalEditorStore", pattern: /\bcreateLocalEditorStore\b/, removedIn: "#668", inSource: true },
  { term: "flag-off / flag-on", pattern: /\bflag-(?:off|on)\b/i, removedIn: "#668", inSource: true },
  { term: "editor flag", pattern: /\beditor flag\b/i, removedIn: "#668", inSource: true },
  { term: "zundo", pattern: /\bzundo\b/i, removedIn: "#668", inSource: true },
  {
    term: "Immer",
    pattern: /\bimmer\b/i,
    removedIn: "#668",
    inSource: true,
    allow: { "src/lib/public/ui-strings.ts": GERMAN_UI_STRINGS },
  },
  // #673 — the explicit Save button, save-status strip, local backup and recovery dialog.
  { term: "saveStatus", pattern: /\bsaveStatus\b/, removedIn: "#673", inSource: true },
  { term: "savePage", pattern: /\bsavePage\b/, removedIn: "#673", inSource: true },
  { term: "hasUnsavedChanges", pattern: /\bhasUnsavedChanges\b/, removedIn: "#673", inSource: true },
  { term: "markSaved", pattern: /\bmarkSaved\b/, removedIn: "#673", inSource: true },
  { term: "persistedPage", pattern: /\bpersistedPage\b/, removedIn: "#673", inSource: true },
  { term: "explicit save", pattern: /\bexplicit[- ]save\b/i, removedIn: "#673", inSource: true },
  { term: "save-status strip", pattern: /\bsave[- ]status\b/i, removedIn: "#673", inSource: true },
  { term: "EditorRecovery", pattern: /\bEditorRecovery\b/, removedIn: "#673", inSource: true },
  { term: "recovery dialog", pattern: /\brecovery dialog\b/i, removedIn: "#673", inSource: true },
  { term: "backup recovery", pattern: /\bbackup[- ]recovery\b/i, removedIn: "#673", inSource: true },
  { term: "local draft backup", pattern: /\b(?:local|browser|draft) (?:draft )?backups?\b/i, removedIn: "#673", inSource: true },
  { term: "BackupRecovery*", pattern: /\b(?:use)?BackupRecovery\w*|use-backup-recovery/, removedIn: "#673", inSource: true },
  { term: "auto backup", pattern: /use-auto-backup|\buseAutoBackup\b|\bBackupIndicator\b|\blib\/backup\b/, removedIn: "#673", inSource: true },
  // #674 — the admin Instagram export (day posters) and its layout config.
  { term: "poster layout", pattern: /\bposter[- ]layout\b|\bschedule-poster\b|\bInstagramExport\w*/i, removedIn: "#674", inSource: true },
  { term: "export_layout / export_background / export_logo", pattern: /\bexport_(?:layout|background|logo)\b|\bexportLogo\b/, removedIn: "#674", inSource: true },
  { term: "posterTitle", pattern: /\bposterTitle\b/, removedIn: "#674", inSource: true },
  // #675 — the "Team glow effects" switch (glow is always on; the stored key is ignored).
  { term: "teamGlow", pattern: /\bteamGlow\b/, removedIn: "#675", inSource: true },
  {
    term: "team_glow",
    pattern: /\bteam_glow\b/,
    removedIn: "#675",
    inSource: true,
    allow: { "src/schemas/section-content.ts": "the schema keeps the ignored key so stored pages still parse" },
  },
  // #691 — groupRows' options bag: the row stagger is built in (ROW_STAGGER_MAX_MINUTES), not an option.
  { term: "staggerMinutes", pattern: /\bstaggerMinutes\b/, removedIn: "#691", inSource: true },
  { term: "GroupRowsOptions", pattern: /\bGroupRowsOptions\b/, removedIn: "#691", inSource: true },
];

/** `removed in #668`, `removed in #668 and #673`, `removed in #673/#674`. */
const HISTORY_MARKER = /\bremoved in (?=#\d)/gi;
/** The PR list right after the marker: PR numbers joined by `,` `/` `&` `and` and spaces. */
const PR_LIST = /^[#\d\s,/&and]*/;

/** The sentence of `line` around `[start, end)`: bounded by `.`/`!`/`?` + whitespace, or the line ends. */
export function sentenceAt(line: string, start: number, end: number): string {
  let from = 0;
  for (const m of line.slice(0, start).matchAll(/[.!?]\s/g)) from = m.index + m[0].length;
  const after = /[.!?](?:\s|$)/.exec(line.slice(end));
  const to = after ? end + after.index + 1 : line.length;
  return line.slice(from, to);
}

/** True when `sentence` says `removed in #NNN` and #NNN is `removedIn`. */
export function isHistoryOf(sentence: string, removedIn: string): boolean {
  for (const m of sentence.matchAll(HISTORY_MARKER)) {
    const list = PR_LIST.exec(sentence.slice(m.index + m[0].length))?.[0] ?? "";
    if (list.match(/#\d+/g)?.includes(removedIn)) return true;
  }
  return false;
}

export function isAllowed(term: RemovedTerm, file: string): boolean {
  return Object.keys(term.allow ?? {}).some((p) => (p.endsWith("/") ? file.startsWith(p) : file === p));
}

export interface RemovedVocabularyHit {
  file: string;
  line: number;
  term: string;
  removedIn: string;
  text: string;
}

/**
 * Hits of `terms` in one file's text (1-based line numbers, at most one per term and line).
 * A match passes when its own sentence carries the term's history marker, or `file` is allowed.
 */
export function findRemovedVocabulary(
  file: string,
  text: string,
  terms: readonly RemovedTerm[] = REMOVED_VOCABULARY,
): RemovedVocabularyHit[] {
  const active = terms.filter((t) => !isAllowed(t, file));
  const hits: RemovedVocabularyHit[] = [];
  for (const [i, line] of text.split("\n").entries()) {
    for (const t of active) {
      // eslint-disable-next-line security/detect-non-literal-regexp -- a global copy of one of this file's own literal patterns
      const global = new RegExp(t.pattern.source, t.pattern.flags.includes("g") ? t.pattern.flags : `${t.pattern.flags}g`);
      for (const m of line.matchAll(global)) {
        if (isHistoryOf(sentenceAt(line, m.index, m.index + m[0].length), t.removedIn)) continue;
        hits.push({ file, line: i + 1, term: t.term, removedIn: t.removedIn, text: line.trim().slice(0, 160) });
        break;
      }
    }
  }
  return hits;
}

/** Prose files the guards read: current docs, not logs. */
const PROSE_ROOT_FILES = ["README.md", "AGENTS.md", "supabase/README.md", "supabase-app/README.md"];
const PROSE_DIRS = ["docs", ".claude/skills"];
const PROSE_SKIP = ["docs/history/", "docs/size-budget-history.md"];
const SOURCE_DIRS = ["src", "server", "scripts"];
/** Frozen one-off scripts, and this file (the list has to name every term). */
const SOURCE_SKIP = ["scripts/archive/", "scripts/graphlib/removed-vocabulary.ts"];

export function walk(root: string, dir: string, keep: (rel: string) => boolean): string[] {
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

export function isTestSource(rel: string): boolean {
  return rel.includes("/__tests__/") || /\.test\.[cm]?[jt]sx?$/.test(rel);
}

/**
 * Current-architecture prose: `docs/**` minus the logs, the root guides, the backend READMEs, and
 * the repo's skills (minus a skill's vendored upstream `reference/` copy, which describes no repo).
 */
export function proseFiles(root: string): string[] {
  return [
    ...PROSE_ROOT_FILES.filter((f) => existsSync(path.join(root, f))),
    ...PROSE_DIRS.flatMap((dir) =>
      walk(
        root,
        dir,
        (rel) =>
          rel.endsWith(".md") &&
          !rel.includes("/reference/") &&
          !PROSE_SKIP.some((s) => (s.endsWith("/") ? rel.startsWith(s) : rel === s)),
      ),
    ),
  ];
}

/** Non-test TypeScript / ESM source (comments included). */
export function sourceFiles(root: string): string[] {
  return SOURCE_DIRS.flatMap((dir) =>
    walk(
      root,
      dir,
      (rel) => /\.(?:ts|tsx|mjs)$/.test(rel) && !isTestSource(rel) && !SOURCE_SKIP.some((s) => rel.startsWith(s)),
    ),
  );
}

/** Scan the repository at `root`; an empty array means the removed vocabulary is gone. */
export function scanRemovedVocabulary(root: string, terms: readonly RemovedTerm[] = REMOVED_VOCABULARY): RemovedVocabularyHit[] {
  const sourceTerms = terms.filter((t) => t.inSource);
  return [
    ...proseFiles(root).flatMap((f) => findRemovedVocabulary(f, readFileSync(path.join(root, f), "utf8"), terms)),
    ...sourceFiles(root).flatMap((f) => findRemovedVocabulary(f, readFileSync(path.join(root, f), "utf8"), sourceTerms)),
  ];
}

export function formatRemovedVocabularyHit(h: RemovedVocabularyHit): string {
  return `${h.file}:${String(h.line)}: "${h.term}" was removed in ${h.removedIn}; rewrite from the current source, or say "removed in ${h.removedIn}" in the same sentence — ${h.text}`;
}
