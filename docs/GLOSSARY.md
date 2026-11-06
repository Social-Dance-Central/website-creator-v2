# Glossary

One-line definitions for terms used across the docs and codebase. Alphabetical. See the linked
file for the authoritative detail.

- **`/dev/editor`** — dev-only route (`src/pages/DevEditorPreview.tsx`, gated behind
  `import.meta.env.DEV`) that mounts the editor against an in-memory sample page with no Supabase
  or auth, for local UI inspection.
- **`/dev/manage`** — dev-only route (`src/pages/DevManagePreview.tsx`) that mounts the published
  app's management screen (`ManageApp`) against an in-memory fake of a festival backend; any emailed
  code is accepted and the wristband code can be typed instead of scanned. See AGENTS.md "Dev harness".
- **App mode** — a page setting (`app_mode`) that publishes the site as an installable festival app
  (home menu, schedule, optional plugins) instead of a regular website. App-only features are gated
  by app mode (`appModeOnly` section types, the `app_*` page fields) and stay out of regular sites.
  Contract: `server/shared/app-plugins.ts`, `docs/publish-export-pipeline.md`.
- **Chrome / chrome tokens** — the editor app's own UI skin (toolbar, sidebar, panels), styled with
  `--chrome-*` CSS variables defined in `src/chrome.css` and scoped to `[data-editor]`. Editor-only;
  never shipped to an exported customer site. Contrast with site tokens.
- **Collab / Y.Doc / Hocuspocus** — real-time collaborative editing. Each open page is a Yjs `Y.Doc`
  (client: `src/lib/editor/yjs/`, store `src/store/editor-store.yjs.ts`) synced over a websocket to the
  self-hosted Hocuspocus service (`server/collab/`, Railway service `collab`, one replica). The collab
  server persists the document to the `page_ydoc` table and projects it back into the normalized
  `pages_v2` / `sections` rows (`server/collab/projection.ts`); admin-only fields are protected
  server-side (`server/collab/admin-only-fields.ts`).
- **Effective colors** — the resolved per-page color values (including defaults and gradients)
  computed by `useEffectiveColors` (`src/hooks/public/use-effective-colors.ts`) from a page's raw
  `color_*` fields; consumed by public renderers and `buildThemeVars`.
- **Export** — the one-shot worker job that turns a page into a standalone Vite/React project with its
  own Express `server.js` (`server/worker/services/webapp-generator.ts` +
  `server/worker/templates/scaffold.ts`) and, when the page has a target repository, pushes it to that
  GitHub repository as one commit. The result is built and served as prerendered HTML. Triggered by
  Publish; see `docs/publish-export-pipeline.md`.
- **Export-safe** — see Public / export-safe.
- **Festival app backend** — a festival's own Supabase project (not the editor's) holding attendee
  data: anonymous identities and, with the Accounts plugin, optional email-code accounts; push
  subscriptions, bookmarks, announcements (typed `info` / `schedule` / `urgent`) and their delivery
  logs, live team scores, attendees and wristband codes, organizers. Its schema lives in
  `supabase-app/` and an SDC admin runs it by hand; the editor stores only the public half of the
  connection on the page. See `supabase-app/README.md`.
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
- **Live scores** — Teams & scores "Publish scores" updates the team points without a republish, by one of
  two paths fixed by the app's build. With a valid festival app backend (`APP_BACKEND.liveScores`, baked
  at export) the editor writes `live_scores` + `live_scores_meta` straight to the festival project with
  the organizer's session, and the exported `server.js` reads them with the public anon key. Otherwise
  (no backend, or an app published before it was connected) `POST /api/v1/live-scores`
  (`server/web/routes/live-scores.ts`) writes `pages/{pageId}/live/scores.json` on R2 and `server.js`
  reads that copy from the media CDN; with a backend, "Publish scores" writes the CDN copy too (once the project accepted the points) while the
  editor has media storage. Either way `server.js` serves `/api/live-scores`, and an installed app
  prefers it over the points baked into its bundle when it is newer than the build.
- **Magic link** — the editor's only auth method (Supabase email OTP link, no passwords); see
  `docs/LOCAL_DEVELOPMENT.md` for the local Mailpit-based sign-in flow.
- **ObjectRow** — the list-row primitive (`src/components/editor/shared/ObjectRow.tsx`) used for
  master/detail lists (pages, sections, blog posts) in the editor sidebar.
- **Page** — a persisted `pages_v2` row and its `Section[]` tree (`Page` type in `src/types`); the
  unit that gets edited (live, over collab), published, and exported.
- **Page menu** — an app-mode-only section type (`page_menu`, `PageMenuSection.tsx`): one full-width button
  per sub-page of a page (the page it sits on, the top-level pages, or a chosen page), built from the same
  navigation tree as the navbar (`buildPageMenuItems`). Used to build nested app menus.
- **Page node** — a structural, non-rendering section (`type: "metadata"`) that carries the
  navigation fields (slug, nav mode, parent) for a page/subpage/submenu/hidden entry. Managed in
  the Pages tab, not the Sections tab, and deliberately excluded from the section-type picker.
- **Panel** — the umbrella UI unit for a disclosure section in the editor sidebar; built from
  `PanelList` + `PanelGroup` (+ `ObjectRow` for lists). See `docs/editor-chrome-panel-system.md`.
- **PanelGroup** — `src/components/editor/shared/PanelGroup.tsx`, the single-open collapsible
  primitive; may never nest another `PanelGroup`.
- **PanelList** — `src/components/editor/shared/PanelList.tsx`, the container that enforces
  "exactly one group open" for a set of `PanelGroup`s within a scope.
- **pg-boss job** — a queued unit of async work (`generate-export`, `generate-image-variants`,
  `transcode-video`) processed by the worker via the `pgboss.*` Postgres tables. `generate-export` pushes
  to GitHub itself; the `push-to-github` queue is only drained of leftover jobs. Queue names live in
  `server/shared/queue-policy.ts`; see `docs/publish-export-pipeline.md`.
- **Plugin (app plugin)** — an admin-toggled feature of an app-mode site (`teams`, `my_schedule`,
  `notifications`, `wristbands`, `accounts`), declared once in `PLUGIN_DEFS` (`server/shared/app-plugins.ts`).
  Gates read `resolveAppPlugins`: `switch` (the stored flag), `enabled` (switch + app mode) and
  `ready` (enabled + backend/push key present). See AGENTS.md "Add an app plugin".
- **Prerender** — the SSR build step (`server/worker/templates/prerender.mjs`, driven during
  `npm run build`) that fills `#root` with real HTML for an exported site, ahead of hydration.
- **Prompt file** — a per-source-file `.prompt.md` under
  `docs/codebase-graph/knowledge/file-prompts/`, holding structural (AUTO) and agent-authored
  (META/SEMANTIC) context; read before editing the matching source file.
- **Public / export-safe** — code under `src/components/public`, `src/lib/public`,
  `src/hooks/public`, and `src/components/shared` that ships verbatim into every exported customer
  site; lint-enforced (`PUBLIC_BOUNDARY_PATTERNS` in `eslint.config.js`) to stay free of the editor
  store, editor code (`@/lib/editor`, `@/hooks/editor`, `@/components/editor`), Supabase, zustand and
  tanstack.
- **Publish** — the editor action (`useEditorPublish`) that waits until the collab connection is fully
  synced, asks the collab server to flush the page to the database (`POST /api/flush`), and then
  requests an Export; see `docs/publish-export-pipeline.md` for the barrier and the status lifecycle.
- **Published app address** — the https origin of the published festival app
  (`app_published_url`, Admin → App backend, admin-only). The Notifications tab sends the organizer's
  token only to this address, and Check setup calls its `/api/v1/app-backend/health`.
- **R2** — Cloudflare R2, the object storage that holds uploaded media and its image variants
  (`server/shared/r2-media.ts`) and the live-scores JSON; exported sites link to the media there.
- **Ratchet** — a committed, non-increasing budget (`ratchet.json`) for known knowledge-graph
  defects (empty purposes, import cycles) that `graph:check` enforces never regresses.
- **Registry** — an exhaustive, typed lookup keyed by section type, e.g.
  `SectionEditorRegistry.tsx` (editor UI) and `section-loaders.ts` (public renderer chunks); a new
  section type fails typecheck until registered.
- **Reminders (session reminders)** — a push sent 10 minutes before each session an attendee
  bookmarked, when the Notifications and My schedule plugins are on and the festival time zone
  (`app_timezone`) is set. The export bakes the plan into `server.js`; its minute timer claims each
  reminder once via `claim_session_reminders()` (schema 7). See `supabase-app/README.md`.
- **Schedule** — the app-mode `schedule` section (sessions per day, rooms/tracks, levels). One plan
  (`src/lib/public/schedule-plan.ts`) lays out staggered rows and overlapping blocks for the app grid;
  sessions feed My schedule bookmarks and reminders.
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
- **Surface A** — the editor SaaS itself: the React SPA, Express `/api/v1` web service, pg-boss
  worker and collab service, all deployed and controlled by this team. See "Read this first: the
  two production surfaces" in `docs/history/2026-09-production-readiness-audit.md`.
- **Surface B** — a generated customer site, produced by `server/worker/services/webapp-generator.ts`
  + `server/worker/templates/scaffold.ts` and deployed as its own Railway service per customer, with none of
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
- **VAPID** — the Web Push application-server key pair. Only the public half (`app_push_public_key`,
  validated by `isVapidPublicKey` in `server/shared/app-backend.ts`) is stored on the page; the private
  key lives in the exported site's environment, and `server.js` uses it to send pushes (announcements and
  session reminders).
- **Wristband** — the printed band an attendee wears. Its QR code is a link
  `HTTPS://<app host>/<wristband id>` (id: 8 Crockford base32 characters, the last a check character;
  `src/lib/public/wristband-id.ts`). A phone camera opens the public profile page; organizers scan it
  in `/manage`. Codes are generated and stored in `wristband_codes` (schema 4) by the Notifications
  tab; gated by the `wristbands` plugin.
