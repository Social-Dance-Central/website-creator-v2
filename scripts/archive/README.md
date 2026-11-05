# Archived one-off scripts

Scripts here have already done their job (typically a prod data migration or an incident
recovery). They are kept for reference and audit trail only.

## Policy

- **The PR that applies a one-off script moves it here** (`scripts/archive/<yyyy-mm>-<name>/`)
  instead of leaving it in `scripts/`. Rule of thumb: if it carries "run once" or "ORDERING"
  instructions, or targets a single page/customer, it is a one-off.
- Every archived file starts with a header comment: `applied <date>`, `PR #n`, and
  `safe to re-run: yes/no`.
- Archived code is **not maintained**: it is excluded from ESLint (`eslint.config.js`),
  knip (`knip.json`), `tsconfig.node.json` and the codebase graph, so it can rot. Treat it
  as a recipe, not a tool.
- **Delete an archive folder 90 days after the date it was applied** (the last date for folders with several), unless a note here says why it stays. The `Delete after` column below carries the concrete date; whoever touches this file after that date removes the folder (and its row) in the same PR. A new row must state its own date.
- Reusable tooling (the WordPress importer, `clone-pages-generic.mjs`, the legacy-content
  scanners `scan-legacy-content.mjs` / `list-legacy-occurrences.mjs`) stays in `scripts/`.

## Contents

| Folder | What | Applied | Delete after |
|---|---|---|---|
| `2026-09-legacy-content-migrations/` | Persisted read-time legacy tolerances: card-grid background, `github_repo_name` in settings, `content.images`, focal defaults, `scroll` token, `primary` button style. Dry-run by default. | 2026-09-22, #506 | 2026-12-21 |
| `2026-09-wordpress-import-recovery/` | Terra Livre seeding recovery: save-wedge diagnostic, apply a page JSON via the authoritative writer, in-place branding/media fixer. They import from `scripts/wordpress-import/`. | 2026-09-23/24, #520/#523/#524 | 2026-12-23 |
