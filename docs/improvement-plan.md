# Current improvement backlog

This file contains only active architecture and developer-experience work. Completed work belongs
in Git history and merged PRs, not in a second status ledger. Generated counts belong in
`docs/codebase-graph/knowledge/graph.index.json` and `STALENESS.md`.

## AI and contributor experience

- [x] **DX1 — Agent-neutral entrypoint:** `AGENTS.md` is canonical; `CLAUDE.md` points to it and
  `.agents/skills` exposes the same repository skills.
- [x] **DX2 — Reliable section generator:** generate compatible components/tests and validate every
  typed registration point before writing.
- [ ] **DX3 — Purpose enrichment:** reduce `max_empty_purpose` whenever substantive graph nodes are
  documented; the ratchet prevents new debt.
- [ ] **DX4 — Quiet test harness:** remove the repeated Node localStorage warning and install a
  JSDOM `scrollTo` test shim so successful runs contain no error-looking output.

## Type and extension safety

- [x] **T1 — Typed section chunk registry:** preserve concrete lazy component prop types and require
  a public loader for every renderable section type.
- [x] **T2 — Typed editor registry:** require a compatible editor for every editable section type.
- [x] **T3 — Exhaustive layout policy:** every section type explicitly chooses allowed layouts.
- [ ] **T4 — Typed section content adapters:** incrementally replace generic content-record access in
  `SectionRenderer` with discriminated schema content without losing malformed-data fallbacks.
- [ ] **T5 — Domain type imports:** split the broad `src/types/index.ts` dependency hub into page,
  section, style, and editor domains while retaining a temporary compatibility barrel.

## Cognitive load

- [x] **C1 — Separate section loader/scaffolder responsibilities:** public chunk warming and
  validation-first scaffold planning no longer live in their dispatch/CLI files.
- [x] **C2 — Central export manifest:** exceptional export classifications have one owner.
- [ ] **C3 — Split export templates:** divide `server/worker/templates/scaffold.ts` into project
  config, server/prerender, document metadata, and generated page-template modules.
- [ ] **C4 — Split editor panels:** separate list projection, sortable rows, detail groups, and
  commands in `SectionsPanel` and `PagesPanel` while preserving their public panel props.
- [ ] **C5 — Store selectors:** replace whole-store subscriptions in editor shell components with
  narrow Zustand selectors.

## Reuse and drift

- [ ] **R1 — CTA variants:** share configuration/style calculation between bottom and floating CTA
  implementations while keeping their distinct placement behavior.
- [ ] **R2 — Embed sections:** share the script/shortcode DOM injection implementation.
- [ ] **R3 — Background editors:** extract the common field model used by card and section
  background editors.
- [ ] **R4 — Public page shell:** continue consolidating the safe common subset of landing,
  preview, and section-page composition; do not force one shell across differing data lifecycles.

## Knowledge graph quality

- [x] **KG1 — Zero freshness debt:** stale and unreviewed allowances are zero.
- [x] **KG2 — Invalid semantic references fail:** orphaned symbols and unmatched overrides are hard
  graph errors.
- [x] **KG3 — Semantic-debt ratchets:** empty purposes and import cycles cannot increase unnoticed.
- [x] **KG4 — Remove navigation import cycle:** `NavItem` lives in a neutral types module.
- [ ] **KG5 — Generated fact blocks:** add generated, replaceable fact blocks if mutable metrics are
  ever needed in architecture prose; never hand-maintain counts.

## Intentional constraints

- Pull-request CI remains limited to conserve GitHub Actions budget; run the full validation suite
  locally before handoff.
- Small visual clone groups are not automatically extraction candidates. Prefer abstractions only
  when behavior is expected to evolve together.
