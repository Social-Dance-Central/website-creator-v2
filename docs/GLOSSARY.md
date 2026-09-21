# Glossary

One-line definitions for terms used across the docs and codebase. Alphabetical. See the linked
file for the authoritative detail.

- **`/dev/editor`** — dev-only route (`src/pages/DevEditorPreview.tsx`, gated behind
  `import.meta.env.DEV`) that mounts the editor against an in-memory sample page with no Supabase
  or auth, for local UI inspection.
- **Chrome / chrome tokens** — the editor app's own UI skin (toolbar, sidebar, panels), styled with
  `--chrome-*` CSS variables defined in `src/chrome.css` and scoped to `[data-editor]`. Editor-only;
  never shipped to an exported customer site. Contrast with site tokens.
- **Effective colors** — the resolved per-page color values (including defaults and gradients)
  computed by `useEffectiveColors` (`src/hooks/public/use-effective-colors.ts`) from a page's raw
  `color_*` fields; consumed by public renderers and `buildThemeVars`.
- **Export** — the one-shot pipeline that turns a page into a static, standalone Vite/React project
  (`server/worker/services/webapp-generator.ts` + `templates/scaffold.ts`) and uploads it to R2.
  Triggered by Publish; see `docs/publish-export-pipeline.md`.
- **Export-safe** — see Public / export-safe.
- **File-collector** — `server/worker/services/file-collector.ts`, the convention-based collector
  that recursively copies public components/hooks/lib code into an export, guided by
  `server/worker/config/export-manifest.ts` for exceptions.
- **Group** — a single collapsible section inside a `PanelList`, rendered by `PanelGroup`. See
  `docs/editor-chrome-panel-system.md`.
- **Knowledge graph** — the committed graph under `docs/codebase-graph/knowledge/`: sharded v1
  nodes/edges (files, symbols, endpoints, imports/calls/shared-state), per-file `.prompt.md` context,
  `INSIGHTS.md`, `HANDOFF.md`. Maintained per
  `.claude/skills/codebase-knowledge-graph/SKILL.md`.
- **Layout matrix** — `src/lib/section-layout-matrix.ts`, the single source of truth for which
  `SectionLayout` values are valid for each `SectionType`; drives the editor's layout dropdown.
- **Magic link** — the editor's only auth method (Supabase email OTP link, no passwords); see
  `docs/LOCAL_DEVELOPMENT.md` for the local Mailpit-based sign-in flow.
- **ObjectRow** — the list-row primitive (`src/components/editor/shared/ObjectRow.tsx`) used for
  master/detail lists (pages, sections, blog posts) in the editor sidebar.
- **Page** — a persisted `pages_v2` row and its `Section[]` tree (`Page` type in `src/types`); the
  unit that gets edited, saved, published, and exported.
- **Page node** — a structural, non-rendering section (`type: "metadata"`) that carries the
  navigation fields (slug, nav mode, parent) for a page/subpage/submenu/hidden entry. Managed in
  the Pages tab, not the Sections tab, and deliberately excluded from the section-type picker.
- **Panel** — the umbrella UI unit for a disclosure section in the editor sidebar; built from
  `PanelList` + `PanelGroup` (+ `ObjectRow` for lists). See `docs/editor-chrome-panel-system.md`.
- **PanelGroup** — `src/components/editor/shared/PanelGroup.tsx`, the single-open collapsible
  primitive; may never nest another `PanelGroup`.
- **PanelList** — `src/components/editor/shared/PanelList.tsx`, the container that enforces
  "exactly one group open" for a set of `PanelGroup`s within a scope.
- **pg-boss job** — a queued unit of async work (e.g. `generate-export`, `push-to-github`) processed
  by the worker via the `pgboss.*` Postgres tables; see `docs/publish-export-pipeline.md`.
- **Prerender** — the SSR build step (`server/worker/templates/prerender.mjs`, driven during
  `npm run build`) that fills `#root` with real HTML for an exported site, ahead of hydration.
- **Prompt file** — a per-source-file `.prompt.md` under
  `docs/codebase-graph/knowledge/file-prompts/`, holding structural (AUTO) and agent-authored
  (META/SEMANTIC) context; read before editing the matching source file.
- **Public / export-safe** — code under `src/components/public`, `src/lib/public`,
  `src/hooks/public`, and `src/components/shared` that ships verbatim into every exported customer
  site; lint-enforced to stay free of the store, editor code, Supabase, and zustand/zundo/immer/
  tanstack.
- **Publish** — the editor action (`useEditorPublish`) that saves a page and then triggers an
  Export; see `docs/publish-export-pipeline.md` for the full status lifecycle.
- **R2** — Cloudflare R2, the object storage export artifacts and media are uploaded to
  (`server/shared/r2-media.ts`).
- **Ratchet** — a committed, non-increasing budget (`ratchet.json`) for known knowledge-graph
  defects (empty purposes, import cycles) that `graph:check` enforces never regresses.
- **Registry** — an exhaustive, typed lookup keyed by section type, e.g.
  `SectionEditorRegistry.tsx` (editor UI) and `section-loaders.ts` (public renderer chunks); a new
  section type fails typecheck until registered.
- **Section** — one content block in a page's `Section[]` tree, with a `type`, `layout`, and
  `content` payload; the unit `npm run new:section` scaffolds.
- **Section editor** — the editor-side UI component for a section type, registered in
  `SectionEditorRegistry.tsx`.
- **Section renderer** — the public-facing component for a section type, registered in
  `section-loaders.ts`; `SectionRenderer.tsx` owns content-to-prop adaptation and the
  unknown-section fallback.
- **Section type** — one of the string constants in `src/constants/section-types.ts`
  (`SECTION_TYPE`), e.g. `hero`, `about`, `enhanced_gallery`.
- **Site tokens** — the customer's own theme colors (`--primary`, `--secondary`, `--accent`,
  `shadow-card`), exported to customer sites. Contrast with chrome tokens.
- **Slug** — the URL segment for a page node (`page_slug`), used for internal links and routing. Rules (format, reserved words, uniqueness, depth cap): see [`docs/page-routing-rules.md`](page-routing-rules.md).
- **Stamp** — the `npm run graph:build -- --stamp <paths...>` step that records a prompt file's
  `reviewed_hash` (over the normalised source) after its source changes; required before
  `graph:check` passes. Test files are untracked and need no stamp.
- **Surface A** — the editor SaaS itself: the React SPA, Express `/api/v1` web service, and pg-boss
  worker, all deployed and controlled by this team. See "Read this first: the
  two production surfaces" in `docs/history/2026-09-production-readiness-audit.md`.
- **Surface B** — a generated customer site, produced by `server/worker/services/webapp-generator.ts`
  + `templates/scaffold.ts` and deployed as its own Railway service per customer, with none of
  Surface A's middleware protections. See "Read this first: the
  two production surfaces" in `docs/history/2026-09-production-readiness-audit.md`.
- **v1 (legacy editor)** — the retired predecessor of this editor. **Fully gone, not a concern:**
  no live page is stored in the v1 format, no v1 backups remain anywhere, and the app no longer
  imports v1 exports — the v1 importer (`isV1Export`/`convertV1Export`) was removed and the
  full-page / Sections importers accept **only** the current (v2-native) JSON shape. The read-time
  tolerances that once accepted v1-shaped values (button `"primary"`, action `"scroll"`, the gallery
  `content.images` key, testimonial `author`/`photo`, the card-grid line-background shim) are also
  removed. "Ported from v1" notes elsewhere are historical provenance only — nothing consumes v1
  data at runtime.
