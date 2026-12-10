# Repository guide for coding agents

This is the canonical contributor guide for every coding agent. Agent-specific files such as
`CLAUDE.md` must point here instead of duplicating these instructions.

See [`docs/GLOSSARY.md`](docs/GLOSSARY.md) for terms used throughout this guide (chrome vs site
tokens, Surface A/B, panels, sections, and more).

## Ship rules (read first; they matter most when going fast)

These come from a review of a 50-PR sprint (#791–#840). Each rule names the failure it prevents.

- **Run `npm run verify` before opening a PR, and again on the final commit before merging.** Use
  `npm run verify -- --full` when the change touches `server/`, the export, dependencies or bundle
  budgets. It runs the gates CI only runs after merge (eslint, knip, knip:prod, tests). Without it, a
  test-only export from #782 kept main red for weeks.
- **Never merge through a red check** (`checks`, `audit`, `database-security`), **and never merge on top
  of a red main.** Fix main first, or ask the owner. "It was already red" is not a reason.
- **Settle the behaviour with the owner before writing SQL or UI.** This covers who can answer,
  sign-in, what is shown or hidden, and how points are counted. The owner trying a deployed feature
  is not the test pass. Each feedback round became a fix PR plus a schema bump (#828, #838).
- **Never try a change first on a customer's live page.** Check it in the dev harness ("Verify a UI
  change visually"). #839 fixed a hero layout already live on a customer site.
- **A fix PR adds a regression test that fails without the fix.** If it can't (camera, device-only),
  the PR states the measured cause and the device it was checked on. Don't ship a guess; diagnose
  first. The scanner took 5 PRs (#821→#840) and the highlight gap took 2 (#818→#835).
- **One concern per PR.** Split anything over about 800 changed lines, not counting generated graph,
  snapshots or `setup.sql`: SQL/backend first, then UI, then dev harness. #836 was 106 files.
- **Search for an existing helper before writing one.** Copies drift: of three `csvCell` copies, only
  `manage-ui.ts` neutralises spreadsheet formulas.

## Continuous integration policy

**`lint`, `test`, and `coverage` run on `main`/`prod` pushes only — never on pull requests.**
This is a deliberate, owner-approved cost decision (2026-09-10): CI minutes for the sharded test
matrix, the coverage merge, and lint are spent post-merge, not on every PR push. Pull requests are
still gated by the lightweight `checks` job, plus the independent `audit` and `database-security`
jobs. In order, `checks` runs: typecheck, `graph:check`, the `supabase-app/setup.sql` freshness check
(`scripts/build-app-setup-sql.mjs --check`), the **drift guards** (a fixed list of pure source-reading
parity tests in one `vitest run`, about 3 s: export allow-list vs `EXPORT_MANIFEST`, SQL parity of
section types, admin-only fields, wristband ids and routes, route tables, escapers, app identity and
plugins, plus the export import-resolution guard), `npm run i18n:check` (editor catalogs extracted and
complete), then the build + size-limit of the editor bundle and of the exported customer site (`npm run size:export`, about 10 s). The `lint` job (lint + knip + knip:prod) is
push-only. Only cheap, deterministic, DB-free guards belong in the PR job; add a parity test to the
drift-guard list in `ci.yml` when you write one, and never the full suite.

`concurrency` cancels superseded runs of a **pull request** only (`cancel-in-progress` is true for
`pull_request`); pushes to `main`/`prod` are never cancelled, because the post-merge
lint/test/coverage run is the only validation those commits get.

Rules for agents:

- **Do not re-enable `lint`, `test`, or `coverage` on `pull_request`.** The owner accepted the
  trade-off that PRs don't run these; run the full suite locally before handoff instead.
- The gating is job-level `if: github.event_name == 'push'` in `.github/workflows/ci.yml`, chosen
  on purpose: a job skipped by a job-level `if:` still reports a check run that branch protection
  treats as success, so PRs stay mergeable. Do not convert this to `on:`/`paths` filtering, which
  would leave required checks pending and block merges.
- `docs/history/2026-09-production-readiness-audit.md` finding **A-7** and `docs/improvement-plan.md`'s PR-CI note
  describe this as **Accepted / won't-fix**, not an open finding. Do not "fix" them by adding
  PR-time testing.
- If a task genuinely appears to require PR-time testing, surface it to the owner for sign-off
  rather than silently reverting this policy.
- Third-party actions in `ci.yml` are pinned by commit SHA with the version in a trailing comment
  (`uses: actions/checkout@<sha> # v7.0.1`); `.github/dependabot.yml` (actions only) opens the bump
  PRs. Pin a new action the same way, never by a movable tag.

## Running the app locally

The editor runs against a local Supabase stack (Postgres, Auth, Storage, Studio, and Mailpit):

```bash
npm run setup:local   # idempotent: starts Supabase, writes .env, seeds demo data
npm run dev:collab:local  # collaboration server on :1234; start it BEFORE the web server
npm run dev:local     # Express + Vite on http://localhost:8080
```

The Y.Doc collaboration server is the editor's only write path: without `dev:collab:local` the editor loads
but cannot save.

- Prerequisites: Node 24, Docker, and the Supabase CLI (`brew install supabase/tap/supabase`). The CLI
  is **global**, not an npm dependency: `npm run db:types` (which regenerates
  `src/types/database.generated.ts` with `supabase gen types typescript --local`) and the local
  stack scripts need it on your `PATH` and the local stack running.
- Check an existing stack with `supabase status`; rerun `npm run setup:local` after a database reset.
- For headless readiness checks, poll `http://localhost:8080/api/v1/health`.
- Local sign-in links are captured by Mailpit at `http://127.0.0.1:54324`; headless clients can
  fetch the newest message from `GET http://127.0.0.1:54324/api/v1/messages`.
- See `docs/LOCAL_DEVELOPMENT.md` for the full workflow and optional export worker.

## Navigate with the committed codebase graph

Treat the graph as a map, not as source. Confirm behavioral claims against the real code.

1. Read `docs/codebase-graph/knowledge/HANDOFF.md` for queries and the refactor protocol.
2. Use `docs/codebase-graph/knowledge/graph.index.json` to select a graph shard.
3. Before editing a source file, read its matching prompt under
   `docs/codebase-graph/knowledge/file-prompts/`.
4. For structural navigation (a file's symbols and endpoints, its importers, routes) grep the shards:
   `grep '"id": "<repo-path>' docs/codebase-graph/knowledge/graph.part-*.json` and
   `grep '"target": "<repo-path>' …` (HANDOFF.md query cookbook #1-#5).
5. Open only the source and tests needed to confirm the graph's claims.

After changing source behavior, update the prompt's editable META/SEMANTIC regions and run:

```bash
npm run graph:build -- --stamp <changed-source-paths...>
npm run graph:check
```

`graph:check` also runs the wording guards (`scripts/graphlib/wording-guards.ts`) over current prose
(`docs/**` minus `docs/history/**` and the size-budget log, README/AGENTS, the backend READMEs, the
skills) and over `src/`, `server/` and `scripts/`: names and phrases of removed features
(`removed-vocabulary.ts`; a sentence saying `removed in #N` with that term's own PR may name it, and
a legitimate reuse is allowed per file with a reason), repo paths, source file names and `@file`
headers that do not exist (`path-references.ts`), and audit finding IDs outside history
(`audit-ids.ts`: write the reason; IDs belong in the commit and PR text).

Never edit generated AUTO spans. The maintenance contract is in
`.claude/skills/codebase-knowledge-graph/SKILL.md` (`.agents/skills` is a symlink alias to
`.claude/skills`).

## Reuse the editor-chrome kit

Before adding editor sidebar or panel UI, read `docs/editor-chrome-design-system.md`. Reuse the
components in `src/components/editor/shared/` instead of hand-rolling equivalent controls. The
detailed interaction and accessibility contracts are in `docs/editor-chrome-panel-system.md` and
`docs/editor-chrome-control-set.md`. Deep-import components; there is intentionally no barrel.

## Add a section type

Run the generator, then implement the generated TODOs:

```bash
npm run new:section -- <type> "<Label>" --icon <LucideIcon> --category <category>
```

The generator writes architecture-compatible renderer, editor, and test files and updates the
section constants, defaults, schemas, typed renderer/editor registries, and exhaustive layout
matrix. It refuses existing types/files and validates every insertion point before writing, so a
validation failure leaves the repository unchanged.

The generator does **not** touch the database or the server mirror. Do these by hand:

- **SQL enum.** Add `supabase/migrations/<timestamp>_add_<type>_section_type.sql` with
  `ALTER TYPE section_type_v2 ADD VALUE IF NOT EXISTS '<type>';` (see "Adding an enum value" below).
  Without it, saving a page that holds the new type fails with `22P02`.
- **Server mirror.** Add the value to `SECTION_TYPE_VALUES` in `server/shared/section-enums.ts`
  (the collab projection cannot import client code, so it keeps its own copy of the zod enum).
- **App-only or plugin-owned types.** Set `appModeOnly` and/or `plugin: "<id>"` on the type's entry in
  `src/constants/section-types.ts`; `sectionTypeRenders()` reads both, so a type hidden from regular
  sites or from a plugin that is off is not rendered there.
- **Parity tests.** `src/schemas/__tests__/section-type-sql-parity.test.ts` (zod ⊆ SQL enum, replays
  the migrations as text) and `src/schemas/__tests__/section-enum-shared-parity.test.ts` (zod ==
  `section-enums.ts`) must pass. The generator's printed `vitest` command includes both.

After filling in the section's content fields and UI, run the targeted commands printed by the
generator, followed by the full validation suite. New editor UI must use the shared chrome kit.

**Sections backed by the festival backend** (poll, survey, or any section whose content holds a
backend id) also need the following:

- **Classify every content field as public or private.** Anything an attendee must not see (answer
  keys, weights, admin data) is stripped before `pageData` is baked (`stripPollAnswerKeys` in
  `webapp-generator.ts`), and a test proves it is absent. #827 fixed a leaked quiz answer key.
- **A backend id in section content must stay unique.** Regenerate it when a section is duplicated,
  imported or cloned, and make the Publish-time sync refuse two sections with the same id.
- **Publish side effects run once per publish job and use the published snapshot,** not the live
  editor state. Don't hang them on a dependency that changes on sign-in or token refresh.
- **Attendee-facing strings go through `t()`** (`src/lib/public/ui-strings*.ts`), like the sibling
  public sections.
- **A CSV export of attendee input uses the formula-safe cell helper.**

## Add a color or theme token

Start at `server/shared/color-tokens.ts`; `COLOR_TOKENS` drives the page schema, effective-color
type, database adapters, and public color-resolution hook. Then:

1. Add the token's default to `SDC_DEFAULTS.colors` in
   `src/lib/public/branding-defaults.ts` (compiler-enforced).
2. If it needs a CSS variable, add it to `buildThemeVars` in
   `src/lib/public/theme-vars.ts`.
3. Consume that variable in the appropriate renderer or stylesheet.

The last two steps are manual: a token can save, load, and typecheck without painting anything.
Keep `server/shared/color-tokens.ts` dependency-free and browser-safe because editor, server, and
static-export code all consume it.

## Verify a UI change visually

Use the dev-only harness instead of standing up the full local stack. Every URL parameter is in
[`docs/dev-harness.md`](docs/dev-harness.md).

```bash
npm run dev   # Express + Vite on http://localhost:8080; no Supabase/.env needed for /dev/*
```

Screenshot the page you changed, before and after, with the chrome-devtools tools:

- `/dev/editor`, e.g. `?tab=design&chrome-theme=dark`, for editor chrome;
- `/dev/app` for the published attendee app;
- `/dev/manage` (`?role=door|score`) for the staff app.

To check against real content, use `page_url=/.context/<export>.json`. Before merging any UI PR,
check these:

- **A new option keeps every existing element.** Turn it on over a real page and confirm the logo,
  title, buttons and menus are still there (#837 dropped them from the hero).
- **Touch and keyboard, not just the mouse.** A tap fires `mouseenter` with no `mouseleave`, so
  hover behaviour (pause on hover) filters on `pointerType === "mouse"`, and focus behaviour uses
  `:focus-visible`.
- **App images use the CDN variants** (`cdnImage`, `scheduleImage`), never the original upload. #833
  shipped a 1.4 MB original.

The sample page is intentionally Forest-green themed but keeps a stale blue `color_glow`, so any
accidental fallback to a default/blue token is immediately visible as a color that doesn't belong.
The route only exists when `import.meta.env.DEV` is true and is never reachable in production.

## Change the database

Migrations are plain SQL under `supabase/migrations/`, named
`YYYYMMDDHHMMSS_snake_case_description.sql`. They are applied in filename order, so the timestamp is
the only thing that establishes ordering — always use a timestamp later than every existing file.
[`supabase/README.md`](supabase/README.md) is the generated index of which migration currently owns
each function, policy, and enum.

**Festival app backends are a different database.** The schema for a festival's own Supabase
project (attendees, push subscriptions, announcements, organizers) lives in `supabase-app/`. An
admin runs it by hand in each festival's project, never in the editor's. Never put it in
`supabase/migrations/`. See [`supabase-app/README.md`](supabase-app/README.md).

**Migrations auto-apply on deploy.** There is no manual `supabase db push` step in the pipeline — a
merged migration runs against the environment automatically. (Some older migration file headers still
say "APPLY MANUALLY"; that is stale — ignore it.) So a broken or skipped migration is a silent
production bug, not something a human catches while applying it by hand.

**The runner keys on the 14-digit numeric version, and a duplicate version is _silently skipped_,
not errored.** If two files share the same `YYYYMMDDHHMMSS` prefix (easy to do when two branches each
pick "latest + 1" independently), whichever applied first wins and the second never runs — no error,
no log you'll notice. This actually shipped: `20260911030000_add_collaborator_allow_admin` collided
with `20260911030000_navigation_trigger_perf` (merged from a sibling branch); the collaborator one was
skipped, so the RPC kept its old owner-only gate and admins hit `42501`. Fixed by renumbering to
`20260911040000`. To avoid it:

- Pick your version above the max on **latest `origin/main`**, not your branch — `git fetch origin main`
  first, because a sibling branch may have taken the next slot since you branched.
- Before committing, check the prefix is unique:
  ```bash
  git ls-tree --name-only origin/main supabase/migrations/ \
    | sed -E 's#.*/##; s/_.*//' | sort | uniq -d   # empty output = no duplicate versions
  ```
- Symptom triage for a "function behaves like the old version" bug: the migration was likely skipped
  on a version collision — confirm with the command above and the deployed project's applied-migrations
  list (Studio → Database → Migrations) before assuming the SQL is wrong.

**Functions are redefined by `CREATE OR REPLACE` across many migrations.** `save_full_page` has seven
definitions, `get_full_page` three. Never read the oldest one and assume it is live. Find the
current definition first:

```bash
rg -l 'save_full_page' supabase/migrations | sort | tail -1
```

**Collaboration (Y.docs) is the sole write path; the server-side collab projection writes the
normalized rows via the service-role `save_full_page_service` with explicit deletion tombstones.**
The legacy authenticated writer (`save_full_page_v2`) has been removed — the editor client never
writes page rows; it edits the page's Y.Doc through the collaboration provider. The Y.Doc-backed
store (`src/store/editor-store.yjs.ts`) is the only editor store, so a local editor saves only while
`npm run dev:collab:local` runs. Edit authorization now lives entirely at the
collab connection boundary (`onAuthenticate` → `user_can_edit_page`). Missing sections/translations
are preserved and cross-page section IDs abort the transaction; the Y.Doc is authoritative
(last-projection-wins, no expected-revision lock). The legacy `save_full_page` returns a
reload-required error and `import_full_page` has been removed. Settings still overwrite their row
wholesale, so save the complete loaded settings snapshot. See `docs/recovery-and-release.md` for
rollout compatibility.

**Admin-only page settings are enforced at two layers.** App mode, the app-mode plugin switches,
the festival app backend (`app_backend_url`, `app_backend_anon_key`, `app_push_public_key`) and the
published app's address (`app_published_url`, the only origin the editor sends the organizer's
festival access token to; never `canonical_url`) and the staff app's address (`app_manage_url`, where
server.js sends `/manage`) may only be changed by an SDC admin. Editor edits are guarded on the collab server
(`server/collab/admin-only-fields.ts`, `ADMIN_ONLY_PAGE_FIELDS`, which reverts non-admin changes),
and direct PostgREST writes to `page_settings` by the `protect_page_settings_admin_fields` trigger
(`42501` for a signed-in non-admin; the service role and admins pass). The trigger does not cover
DELETE, so `anon`/`authenticated` have no DELETE or TRUNCATE on `page_settings`
(`20261101150500_page_settings_revoke_client_delete.sql`): otherwise a non-admin could delete the row
and re-insert it empty. Deleting the page still removes the row through the FK cascade; never add a
client code path that deletes `page_settings` directly. The two key lists must stay
identical: `server/collab/__tests__/admin-only-fields-sql-parity.test.ts` fails when they differ, so
adding an admin-only key means changing both (a new migration re-declaring the trigger function).

### Adding a column that the editor must read and write

Column changes are not finished when the migration lands — a column can save, load, and typecheck
while never reaching the UI. Follow the whole chain:

1. Add the column in a new migration (or add the key to the `hero_content` / `page_settings.settings`
   jsonb, which needs no migration at all).
2. Register the flat `Page` field in `server/shared/page-adapter.ts` — `HERO_CONTENT_FIELDS` for
   `pages_v2.hero_content`, `SETTINGS_JSONB_FIELDS` for `page_settings.settings`. These two arrays
   are the single source of truth: the read side (`rpcResponseToAppPage`) and the write side
   (`appPageToDbWrites`) both loop over them, so they cannot drift.
3. Add the field to `src/schemas/page.ts` so it validates and gets a type.
4. Confirm the write path in `src/lib/supabase/adapters.ts` picks it up (it should, via the
   registry loop — check rather than assume for anything that is not a plain scalar).
5. Extend `src/lib/supabase/__tests__/adapters.roundtrip.test.ts`, which is the guard that a field
   survives write → read unchanged.

### Adding an enum value

Both halves are required, and neither one alone fails loudly at the right time:

- the zod enum (`src/schemas/section.ts` for section types and layouts, `src/schemas/page.ts` for
  hero layouts), **and**
- an `ALTER TYPE <enum> ADD VALUE IF NOT EXISTS '<value>';` migration.

`save_full_page` casts incoming JSON straight to the SQL enum, so a value the editor can emit but
Postgres does not know aborts the entire save with `22P02 invalid input value for enum`. That is
exactly how the `empty` section type shipped broken.
`src/schemas/__tests__/section-type-sql-parity.test.ts` now enforces zod ⊆ SQL by replaying the
migration DDL as text — it needs no database.

### Verifying

```bash
npm run test:db:security   # applies every migration to a disposable database and asserts authorization
npm run db:types           # regenerate Supabase types from the local stack (needs `supabase start`)
```

`db:types` writes `src/types/database.generated.ts`. Nothing imports that file yet: the repo has no
generated `Database` type in use, and the Supabase clients are untyped. Generate it to check a
schema claim; wiring it into the client types is a separate change.

## Managing page routes

Page slugs, parent-child relationships, and nesting depth are validated identically by the editor
and the database trigger `validate_page_navigation()`. If validation rules change, both sides must
update together or a page save will fail at the database even if the editor accepted it. See
[`docs/page-routing-rules.md`](docs/page-routing-rules.md) for the complete rule set, rationale,
and change protocol.

## Add a page setting honored on exported sites

An editor toggle only reaches a published customer site if all six links exist. Skipping any one of
them produces a setting that saves and reloads in the editor and does nothing on the live site.

1. **Schema** — add the field to `src/schemas/page.ts`.
2. **Persistence** — add the key to `SETTINGS_JSONB_FIELDS` in `server/shared/page-adapter.ts` so it
   packs into and unpacks from `page_settings.settings`.
3. **Editor control** — add the control to the panel group that owns the setting: Advanced/Admin
   groups live in `src/components/editor/panels/advanced/*-group(s).tsx` (assembled by
   `AdvancedPanel.tsx`), the Settings → App groups in
   `src/components/editor/panels/settings/app-settings-groups.tsx`, the app tabs in
   `panels/schedule/` and `panels/notifications/`. Use the shared chrome kit in
   `src/components/editor/shared/` (see `docs/editor-chrome-design-system.md`). Do not hand-roll
   an equivalent control.
4. **Consumption** — read the setting in `src/lib/public/` or in the public component that renders
   it. This is the step that is silently skippable, so verify it renders before moving on.
5. **Export inclusion** — if step 4 added a *new* module under `src/lib/`, add it to
   `EXPORT_MANIFEST.rootLibFiles` in `server/worker/config/export-manifest.ts`; if public code now
   imports a `server/shared` module (`@shared/*`), add that file — and every `server/shared` file it
   imports — to `EXPORT_MANIFEST.sharedRegistryFiles`, and allow it in the `@shared/*` allow-list
   in `eslint.config.js`. The export file-collector only walks fixed directories; an unlisted
   module is simply absent from the generated site and the build fails there, not here.
   The exported `pageData` carries only allow-listed fields: add the key to `PUBLIC_PAGE_FIELDS`
   (`server/worker/services/public-page-fields.ts`), or to `NON_PUBLIC_PAGE_FIELDS` with the reason
   when the site never reads it (`public-page-fields.parity.test.ts` fails until it is classified).
   Colour tokens and app-plugin switches are public through their registries.
6. **Round-trip test** — extend `src/lib/supabase/__tests__/adapters.roundtrip.test.ts`.

Keep the consuming code in `src/lib/public/` free of editor and server dependencies: the same module
is compiled into every exported customer site.

## Add an app plugin

App-mode plugins (Admin → App mode → Plugins) have one contract: `server/shared/app-plugins.ts`.
Every gate reads `resolveAppPlugins(page, { backendOk, pushKeyOk })` — `switch` (the stored flag,
unset = `defaultOn`; what the Admin toggle shows), `enabled` (`switch` + app mode) and `ready`
(`enabled` + the plugin's needs met) — or `isPluginEnabled` / `enabledPlugins` (the `enabled`
level). Never read the raw `app_<plugin>` field. `backendOk` / `pushKeyOk` always come from the one
validator pair in `server/shared/app-backend.ts` (`resolveAppBackendConfig`, `isVapidPublicKey`),
in the editor, the published app's client and the export alike; a feature that goes live in the
published app (server.js, sw.js, the reminder plan, the client) gates on `ready`.

1. **Registry entry** — add `{ id, field: "app_<id>", defaultOn, needsBackend?, needsPushKey? }` to
   `PLUGIN_DEFS` in `server/shared/app-plugins.ts`.
2. **Derived fields (automatic, verify)** — `AppPluginId` / `AppPluginField`, the switch in
   `SETTINGS_JSONB_FIELDS` (`server/shared/page-adapter.ts`), in `ADMIN_ONLY_PAGE_FIELDS`
   (`server/collab/admin-only-fields.ts`) and the `pageSchema` boolean (`src/schemas/page.ts`) all
   come from the registry. `server/shared/__tests__/app-plugins.test.ts` and
   `src/lib/public/__tests__/app-plugins.test.ts` check them.
3. **Editor copy** — add the label and help text to `PLUGIN_COPY` in
   `src/components/editor/panels/advanced/plugins-group.tsx` (a `Record<AppPluginId, …>`: a missing
   entry is a type error) and the strings to the editor locales.
4. **Resolver usage** — gate the feature on the right level: the editor on `switch` (toggles) and
   `ready` (unlocking the plugin's tools); the client through `resolveAppConfig` (add a flag that
   reads `ready`); the export in `server/worker/services/webapp-generator.ts` through its single
   `resolveAppPlugins` call. A section type the plugin owns declares `plugin: "<id>"` in
   `src/constants/section-types.ts`.
5. **Published-app UI** — chrome the plugin draws around the page (buttons, banners, sheets) goes
   in `src/components/public/AppPluginChrome.tsx`, the one lazy boundary `PageChrome` loads only in
   app mode, so plain websites and the editor's startup bundle never download it. Read the
   settings with `useAppConfig(page)` (`AppConfigContext.tsx`: built once per page by `PageChrome`)
   instead of calling `resolveAppConfig` per render. Stack floating UI on the `APP_Z` layers in
   `src/components/public/app-layers.ts` (never a literal `z-*`), and build a modal on
   `AppDialog.tsx` (focus trap, inert page, two app dialogs never stack). A plugin that puts a
   round button in the compact footer's slot adds its `resolveAppConfig` flag to
   `FOOTER_SLOT_PLUGINS` (`app-footer-slot.tsx`, which decides whether the footer links fold;
   `AppFooter.chrome.test.tsx` checks it against AppPluginChrome). Optional lazy chrome goes
   behind `OptionalChromeBoundary` so a chunk that cannot load never blanks the app.
6. **Admin-only SQL trigger** — the `protect_page_settings_admin_fields` key list cannot be derived:
   add a migration re-declaring the trigger function with the new `app_<id>` key, or
   `server/collab/__tests__/admin-only-fields-sql-parity.test.ts` fails.
7. **Tests** — extend the characterization matrices
   (`server/worker/services/__tests__/app-plugins-export.characterization.test.ts`,
   `src/lib/public/__tests__/app-config.characterization.test.ts`) with the new plugin and
   re-record them once (`-u`), reviewing that only the new plugin's combinations changed.

## Mirror contracts

Some facts must be written twice because the two copies cannot import each other (SQL and TypeScript,
or the editor and the exported `server.js`). Each has a parity test that reads the real files, so a
one-sided edit fails the tests instead of failing in production. Change both halves in the same PR.
A new mirror gets a row here and a test named `*.parity.test.ts` on the PR `Drift guards` list
(`scripts/__tests__/ci-drift-list.test.ts` fails otherwise).

| Contract | Copies | Parity test |
|---|---|---|
| Section type / layout / background enums | zod (`src/schemas/section.ts`) and `server/shared/section-enums.ts` and the SQL enums in `supabase/migrations/` | `section-enum-shared-parity.test.ts`, `section-type-sql-parity.test.ts` (`src/schemas/__tests__/`) |
| App plugin switches | `APP_PLUGINS` (`server/shared/app-plugins.ts`), `SETTINGS_JSONB_FIELDS` (`server/shared/page-adapter.ts`, where the switch is stored), the Page schema (`src/schemas/page.ts`) and `ADMIN_ONLY_PAGE_FIELDS` (`server/collab/admin-only-fields.ts`) | `src/lib/public/__tests__/app-plugins.test.ts` |
| App plugin admin-only fields | plugin registry (`server/shared/app-plugins.ts`) and the `protect_page_settings_admin_fields` SQL trigger key list | `server/collab/__tests__/admin-only-fields-sql-parity.test.ts` |
| Wristband id alphabet and check character | `src/lib/public/wristband-id.ts`, the SQL `CHECK` constraints in `supabase-app/`, and `server/worker/templates/server/wristband-profile.mjs` | `src/lib/public/__tests__/wristband-id.sql-parity.test.ts` (also evaluates the server.js `normalizeWristbandId`) |
| `setup.sql` | `supabase-app/migrations/*.sql` and the generated `supabase-app/setup.sql` | CI `node scripts/build-app-setup-sql.mjs --check`, `scripts/__tests__/app-setup-sql.test.ts` |
| Exported `server.js` | typed template modules in `server/worker/templates/server/*.mjs`, joined by `assembleServerTemplate()` | `server-js-snapshot.test.ts`, `express-server.runtime.test.ts` |
| Schedule reading rules: positional item ids, where a session happens, the stock all-rooms label | One implementation in `server/shared/session-reminders.ts` (`scheduleItemIds`, `sessionPlaceOf`, `DEFAULT_ALL_ROOMS_LABELS`) used by the app model (`src/lib/public/schedule.ts`, `ui-strings-app.ts`) and the reminder plan (`server/shared/reminder-plan.ts`, baked by the export and rebuilt by the app's in-app reminder fallback). Reminder keys must equal the bookmark keys the app stores | `src/lib/public/__tests__/reminder-plan.parity.test.ts` (both sides over the festival fixture, every language) |
| Web Push endpoint allowlist (`PUSH_ENDPOINT_RE`) | `src/lib/public/attendee-api.ts`, `server/worker/templates/server/push.mjs` and the latest `supabase-app/migrations/` CHECK on `push_subscriptions.endpoint` | `src/lib/public/__tests__/push-endpoint.parity.test.ts` (also `scripts/__tests__/app-setup-sql.test.ts`) |
| Announcement types (`info` default, `schedule`, `urgent`) | `ANNOUNCEMENT_KINDS` / labels in `server/shared/announcement-kinds.ts` (composer, inbox, popup, the sw.js title prefix), the `announcements_kind_check` CHECK in `supabase-app/migrations/0010_announcement_kinds.sql`, and the ui-strings `notifyKind*` (which are the shared label tables) | `src/lib/public/__tests__/announcement-kinds.parity.test.ts` |
| Attendee sign-in link in the Supabase email template (`{{ .SiteURL }}`, never `{{ .RedirectTo }}`) | `SIGN_IN_LINK` (`src/lib/editor/app-backend-email.ts`, built from `LOGIN_LINK_PARAM`), the template text typed by hand into every festival project and quoted in `supabase-app/README.md`, and `readLoginLinkToken` / `TOKEN_HASH_RE` in `src/lib/public/attendee-account.ts` | `src/lib/public/__tests__/sign-in-link.parity.test.ts` |
| Live-score bounds (team id 1–80, points ±1e9, ≤ 200 teams per publish) | `LIVE_SCORE_*` in `src/lib/public/organizer-api.ts`, `publish_live_scores()` in `supabase-app/migrations/0013_publish_live_scores.sql` and the schema-1 CHECKs, and the media-CDN route `server/web/routes/live-scores.ts` | `src/lib/public/__tests__/live-scores-bounds.parity.test.ts` |
| Blog listing order (`published_at` DESC NULLS LAST, then `created_at` DESC) | `src/lib/public/blog-posts.ts` and `server/shared/blog-order.ts` | `src/lib/public/__tests__/blog-order.parity.test.ts` |
| `normalizeSiteBaseUrl` | `src/lib/public/normalize-site-base-url.ts` and the server copy `server/shared/site-base-url.ts` (which also re-serializes through `URL`; used by the export scaffold and the Claude connector) | `src/lib/public/__tests__/normalize-site-base-url.parity.test.ts` |
| Current app schema version | highest `insert into app_schema_version` in `supabase-app/migrations/` and `EXPECTED_APP_SCHEMA_VERSION` in `server/shared/app-backend.ts` (tests import the constant, never a literal) | `scripts/__tests__/app-setup-sql.test.ts` |
| Service worker <-> page messages (`PUSH_RECEIVED`, `NOTIFICATION_CLICK`, `PUSH_SUBSCRIPTION_CHANGED`) and the worker's `keyBytes()` | `server/shared/sw-messages.ts` (the worker template in `server/worker/services/pwa-assets.ts` interpolates it; `NotificationPopup` and `use-push-notifications` compare with it); `keyBytes()` in the template mirrors `applicationServerKey()` / `isVapidPublicKey()` | `src/lib/public/__tests__/sw-messages.parity.test.ts` (evaluates the generated worker) |
| Install-banner rule and icon | `installBannerOn` in `server/worker/templates/scaffold.ts` and `resolveAppConfig().installBanner`; the banner's default `iconUrl` and `PWA_ICON_PATHS.icon192` | `src/lib/public/__tests__/install-banner.parity.test.ts` |
| `clone_page` strip list (admin-only app backend keys) | `settings - ARRAY[...]` in the latest `clone_page` migration and `ADMIN_ONLY_PAGE_FIELDS` (`server/collab/admin-only-fields.ts`) | `server/collab/__tests__/clone-page-strip-sql-parity.test.ts` |
| Page slug rule (`PAGE_SLUG_PATTERN`, reserved slugs, depth cap) | `src/lib/slug.ts`, the `validate_page_navigation()` trigger in the newest defining `supabase/migrations/` file, and `PAGE_SLUG_RE` in `server/shared/reminder-plan.ts` (decides whether a reminder deep-links to a page) | `src/lib/__tests__/page-route-sql-parity.test.ts` |
| Bookmark key and per-attendee cap (`BOOKMARK_KEY_RE`, `BOOKMARK_SYNC_MAX` = 1000) | `server/shared/session-reminders.ts`, the `bookmarks_session_key` CHECK (`supabase-app/migrations/0007_session_reminders.sql`), `REMINDER_KEY_RE` in `server/worker/templates/server/reminders.mjs`, and the `app_enforce_row_caps()` trigger (`when 'bookmarks' then 1000`) | `server/shared/__tests__/session-reminders.test.ts` |
| Reminder user id (`UUID_RE`) | `server/shared/uuid.ts` and `REMINDER_USER_ID_RE` in `server/worker/templates/server/reminders.mjs` | `server/shared/__tests__/uuid.test.ts` |
| HTML escaper | `server/shared/html-escape.ts` and the inline `escapeHtml` in `server/worker/templates/server/forms.mjs` | `server/shared/__tests__/html-escape.test.ts` |
| Required-field rule (`isMissingValue`) | `server/web/routes/forms.ts` and the copy in `server/worker/templates/server/forms.mjs` | `server/web/routes/__tests__/forms-missing-value.parity.test.ts` |
| Per-IP rate-limit bucket (`limiterKey`, IPv6 /64) | `server/shared/limiter-key.ts` and the copy in `server/worker/templates/server/core.mjs` | `server/shared/__tests__/limiter-key.parity.test.ts` |
| Client address behind every per-IP limit (`CF-Connecting-IP` only with the origin secret, else Railway's `X-Real-IP` only when the Railway marker is set, else the socket peer) | `server/shared/client-ip.ts` (web `rate-limit.ts` / `cloudflare-origin.ts` and the collab server's pre-auth key) and `clientIp` in `server/worker/templates/server/core.mjs` (the Railway/peer half: published sites have no origin secret). On collab, a Railway `X-Real-IP` is the shared Cloudflare edge and gets no pre-auth bucket; `/api/session` and `/api/flush` are also limited per authenticated user | `server/shared/__tests__/client-ip.parity.test.ts` |
| Fixed-window limiter policy (window per key, sweep expired, evict the oldest when full) | `createFixedWindowRateLimiter` in `server/collab/collab-server.ts` and `makeWindowLimiter` in `server/worker/templates/server/core.mjs`; the contact-form limit (5 per 15 min): `formLimiter` in `server/web/middleware/rate-limit.ts` and `formLimited` in `server/worker/templates/server/forms.mjs` | `server/collab/__tests__/window-limiter.parity.test.ts` |
| Stale-chunk reload guard (one sessionStorage key, 10 s cooldown, no reload when storage is unreadable) | `reloadForFreshChunks` in `src/lib/lazy-with-reload.ts` and `STALE_CHUNK_RECOVERY` in `server/worker/templates/scaffold.ts` (exported `main.tsx` / `App.tsx`) | `src/lib/__tests__/stale-chunk-guard.parity.test.ts` |
| Doc → `save_full_page_service` payload | `buildSaveFullPagePayload` / `appPageToDbWrites` in `server/shared/save-full-page-payload.ts` and the editor's typed wrapper in `src/lib/supabase/adapters.ts` | `src/lib/supabase/__tests__/save-full-page-payload.parity.test.ts` |
| Upload file types | `ALLOWED_FILE_TYPES` (`src/lib/media-upload.ts`) and `ALLOWED_CONTENT_TYPES` (`server/web/routes/media.ts`) | `src/lib/__tests__/upload-allowlist-parity.test.ts` |
| Exported route table | `src/App.tsx` public routes and `generateAppTsx` in `server/worker/templates/scaffold.ts` | `server/worker/templates/__tests__/export-route-parity.test.ts` |
| `/manage` prerender gate | the exported `entry-server.tsx` condition and `resolveAppPlugins(...).wristbands.ready` in the generator | `server/worker/services/__tests__/manage-route-parity.test.ts` |
| `/podium` prerender gate | the exported `entry-server.tsx` condition and `resolveAppPlugins(...).teams.ready` in the generator | `server/worker/services/__tests__/podium-route-parity.test.ts` |
| JSON-LD fields and business types | `buildSchemaOrgSchemas` / `BUSINESS_TYPE_TO_SCHEMA` / `EVENT_BUSINESS_TYPES` (`src/lib/public/schema-org.ts`) and `generateJsonLdSchemas` in `server/worker/templates/scaffold.ts` | `json-ld-field-parity.test.ts`, `business-type-parity.test.ts` (`server/worker/templates/__tests__/`) |
| App identity (name, short name, colours) | `resolveAppIdentity` (`server/shared/app-identity.ts`) read by the app config, the manifest, the exported `index.html` head, the wristband profile page and the reminder fallback title | `src/lib/public/__tests__/app-identity-parity.test.ts` |
| Bottom / floating / hero CTA props | `buildBottomCtaProps` / `buildFloatingCtaProps` used by every public shell, and the hero's target resolution | `cta-parity.test.tsx`, `cta-hero-parity.test.tsx` (`src/components/public/__tests__/`; jsdom renders, so full suite only) |
| Published head of the home page and sub-pages (title, description, indexability, JSON-LD types, FAQ count) | `buildRouteHead` (`src/lib/public/route-head.ts`, what the export prerender bakes) and `publishedHead` in `src/lib/editor/seo/site-facts.ts` (the editor's Search & AI visibility panel, which cannot import `route-head.ts` without loading the staff app's strings into the editor bundle) | `src/lib/editor/seo/__tests__/site-facts.parity.test.ts` |
| The PR drift-guard list | `Drift guards` step in `.github/workflows/ci.yml` and every `*parity*` test file, every test that reads the exported `server.js`, and this table (every test a row names is listed, every listed test has a row) | `scripts/__tests__/ci-drift-list.test.ts` (a new parity test, or a non-mirror server.js test with a reason in its exemption list) |
| Shared modules shipped in exports | `EXPORT_SHARED_MODULES` in `eslint.config.js` and `EXPORT_MANIFEST.sharedRegistryFiles` | `server/worker/config/__tests__/export-shared-allowlist.test.ts` |
| Page fields baked into the exported client bundle (`src/data/pageData.ts`) | the allowlist `PUBLIC_PAGE_FIELDS` / `NON_PUBLIC_PAGE_FIELDS` (`server/worker/services/public-page-fields.ts`), the Page schema (`src/schemas/page.ts`) and every page field the exported code reads. A new Page field must be classified; a field the site reads must be public | `server/worker/services/__tests__/public-page-fields.parity.test.ts` |
| Blog post fields baked into the exported client bundle (`src/data/blogData.ts`) | the allowlist `PUBLIC_BLOG_FIELDS` / `NON_PUBLIC_BLOG_FIELDS` (`server/worker/services/public-blog-fields.ts`), `blogPostSchema` (`src/schemas/blog.ts`) and every `blog_posts` column in `supabase/migrations/`. A new column must be classified; a private one must not be read by exported code | `server/worker/services/__tests__/public-blog-fields.parity.test.ts` |
| Node base image | `FROM` in the root `Dockerfile` and in `server/worker/export-package/Dockerfile` (read by scaffold.ts as `EXPORT_DOCKERFILE`); Dependabot's grouped `docker` entry bumps both in one PR | `server/worker/templates/__tests__/docker-base-image.parity.test.ts` |
| Export package pins | `server/worker/export-package/package.json` and the root `package.json` (equal pins for every shared package, except the listed Express 4 differences) | `server/worker/services/__tests__/export-package-pins.parity.test.ts` |

**Bumping the festival app backend (`supabase-app/`) schema** is a fixed sequence. Skip a step and the
published app reports `outdated`, or `setup.sql` silently differs from what the tests ran:

1. Add `supabase-app/migrations/000N_<name>.sql` (idempotent, grants every new table to every role
   including `service_role`, inserts `app_schema_version` N).
2. Rebuild the generated file: `node scripts/build-app-setup-sql.mjs` (CI runs it with `--check`).
3. Bump `EXPECTED_APP_SCHEMA_VERSION` in `server/shared/app-backend.ts` (and `APP_BACKEND_TABLES` for a
   new table).
4. Extend `supabase-app/tests/rls.sql` for the new rights, and add an `upgrade-from-<N-1>` fixture and
   test when the migration changes existing rows or behaviour; run `npm run test:db:security`.
5. Update the table in `supabase-app/README.md` (`scripts/__tests__/app-setup-sql.test.ts` fails when a
   migration has no row).

Unlike `supabase/migrations/`, festival SQL does **not** apply itself. The owner runs `setup.sql` by
hand on every festival project, then republishes, so every bump is manual work for the owner. Rules
for `supabase-app/` (schemas 29→40 shipped in 6 days):

- **One bump per feature, not one per feedback round.** Keep follow-ups to an unmerged or unapplied
  schema in the same migration. 35→38 was one quiz and 39→40 one survey.
- **Take the number from `origin/main` at merge time.** Run
  `git fetch origin main && git ls-tree --name-only origin/main supabase-app/migrations/`. Renumber if
  a sibling PR took it, and keep the PR title's schema number correct (#813 said 32 but was 33).
- **`create or replace` copies the whole body forward.** Start from the newest definition
  (`rg -l 'function public.<name>' supabase-app/migrations | sort | tail -1`) and re-review the entire
  body, not just the branch you added. A race in `answer_poll` was copied through 0035→0038.
- **An `ON CONFLICT … DO NOTHING` that guards an award or a lock is followed by `if not found then`.**
  Without it, parallel calls each act on their own input (see `submit_survey`, 0040, for the
  pattern).
- **Point amounts, scan windows and identities come from server-side tables, never from RPC
  parameters.** Staff clients are not trusted either: publish the values with a `save_*` RPC, as
  poll options do.
- **Relaxing auth on a write RPC** (anonymous allowed) **adds caps, validates the payload against
  the stored definition, and bounds every read RPC** that returns the rows.
- **Dropping and re-adding a CHECK constraint in a migration needs a version guard,** or a later
  widening breaks `setup.sql` re-runs (#807).
- **Test every new RPC branch, including the race.** Pre-insert the lock row, then call.

## Dead code, dependencies and budgets

- `npm run knip` reports unused files, exports and dependencies (config: `knip.json`). It runs on
  `main`/`prod` pushes in the `lint` job, not on pull requests. Fix findings by deleting the code. If a
  symbol is deliberately kept (documented API surface), tag its JSDoc `@public`; an unavoidable false
  positive (a package used only by a config file) goes in `ignoreDependencies`.
  Exemptions in `knip.json`: the generated `server/worker/templates/server/**` modules (copied verbatim
  into exports), the vendored `src/components/ui/**` and the frozen `scripts/archive/**` are exempt from
  unused-file checks; every file under `scripts/**` is an entry, so an unused script is never flagged
  (remove dead scripts by hand); `src/pages/Dev*.tsx` are entries. Unused exports, types included,
  are reported everywhere except in those entry files: knip treats an entry's exports as used, so a
  dead export in `scripts/**` (e.g. `scripts/graphlib/`) is only found with
  `npx knip --include-entry-exports` — delete what it reports there by hand.
- Test files count as consumers in `npm run knip`, so test-only exports pass it. `npm run knip:prod`
  (`knip --production`, config `knip.prod.json`: the real runtime entries plus every `@/...` module the
  export scaffold imports) ignores tests and lists code only tests use. It runs on pushes in the `lint`
  job too: delete what only a test uses (with the test), or, for a real test seam (`clear*Cache`,
  `reset*`, a fixture list a test iterates), tag its JSDoc `@internal <why>` (`knip --production`
  skips `@internal` exports by itself; no `tags` option is needed). Keep the scaffold-entry list in `knip.prod.json` in step with the
  `@/...` imports in `server/worker/templates/scaffold.ts`.
- Dependencies are pinned exactly. Do not import a package that is only present transitively; add it to
  `package.json` (that is how `esbuild` and `@hocuspocus/common` were fixed).
- Two declared dependencies are never imported on purpose: they are **peer pins**. `y-protocols` is a
  peer of `@hocuspocus/provider` and `@hocuspocus/server`, and `@tiptap/pm` (ProseMirror) is a peer of
  `@tiptap/core` and the extensions. Declaring them pins the one copy both sides share (two copies of
  Yjs protocol or ProseMirror state break collaboration and the editor at runtime). knip passes because
  they are peers; do not remove them as unused, and bump them together with the packages that need them.
- `.github/dependabot.yml` covers GitHub Actions and the Docker base image of both the root
  `Dockerfile` and the exported site's `server/worker/export-package/Dockerfile` (a real file that
  `scaffold.ts` reads as `EXPORT_DOCKERFILE`), grouped into one bump PR;
  `docker-base-image.parity.test.ts` (PR drift guards) still fails a hand edit of only one of them.
- One-off scripts (data migrations, incident recoveries) move to `scripts/archive/<yyyy-mm>-<name>/` in
  the PR that applies them; see `scripts/archive/README.md`. Delete them 90 days after they were applied (the README table lists the date).
- `npm run size` (the editor bundle) checks a startup (entry + static imports) budget, a total JS
  budget and CSS; `npm run size:export` builds a plain and an app-mode exported site and budgets
  their startup and total JS (`.size-limit.export.cjs`). When one must be raised, keep real headroom and log
  the reason in `docs/size-budget-history.md`, not in the size-limit files.

## General conventions

- Preserve user changes in a dirty worktree and avoid unrelated edits.
- Prefer narrow domain imports over adding more dependencies on broad barrel files.
- Keep public/export code free of editor/server-only dependencies.
- **Author scripts never execute in the editor; they run only on published sites.** The editor
  preview is a same-origin iframe and the editor app also hosts `/p/:slug`, `/:slug` and `/blog`,
  so page-author code there would run with the viewer's session and stored organizer tokens.
  Script and Shortcode blocks therefore read `useAuthorScriptsPolicy()`
  (`src/components/public/AuthorScriptsContext.tsx`), which fails closed: without a provider they
  render an inert placeholder (with an optional `sandbox="allow-scripts"` frame, never
  `allow-same-origin`). Only the exported site's generated `App.tsx` opts in with
  `RUN_AUTHOR_SCRIPTS`. Any new component that runs or injects author HTML/JS must do the same;
  HTML blocks go through `sanitizeEmbed` everywhere.
- Module boundaries are lint-enforced: `src/` may import from `server/shared` only the
  browser-safe modules allow-listed in `eslint.config.js` (`EDITOR_SHARED_MODULES`: today
  `announcement-kinds`, `app-backend`, `app-identity`, `app-plugins`, `base64url`, `bueno-classes`, `color-tokens`, `css-color`, `draft-fields`, `html-escape`,
  `image-variants`, `localized`, `page-adapter`, `page-normalization`, `page-visibility`, `page-ydoc`, `plain-text`, `record`,
  `reminder-plan`, `save-full-page-payload`, `search-setup`, `section-enums`, `seo-score`, `session-reminders`, `store-catalog`, `sw-messages`, `ticket-store`, `uuid`, `visibility-report`, `visibility-steps` and `website-url`); public/export-safe
  directories (`src/components/public`, `src/lib/public`, `src/hooks/public`,
  `src/components/shared`) may not import the store, editor code, Supabase, zustand, or tanstack
  (the full list is `PUBLIC_BOUNDARY_PATTERNS` in `eslint.config.js`).
- `npm run test:changed` runs only the tests affected versus `origin/main`. A mistyped path now
  fails instead of silently passing (`passWithNoTests` is off for this script).

- **`server/shared/` is compiled twice.** `tsconfig.server.json` builds it as NodeNext, so every
  relative import inside `server/` needs an explicit `.js` suffix; `tsconfig.app.json` also
  typechecks it through the `@shared/*` alias, so it must stay DOM-free and browser-safe (no
  `window`, no `document`, no Node-only globals in anything the editor imports).
- **Verify `server/` edits with `npm run build`, not just `npm test`.** Vitest resolves a missing
  `.js` suffix happily and `tsconfig.server.json` adds `noUncheckedIndexedAccess`, so a change can
  pass the whole test suite and still fail the Railway deploy build. `npm run typecheck` covers both app and server without emitting JavaScript;
  `npm run build` also validates the production bundles and server output.
- **The exported site's `server.js` is written as typed template modules.** One module per subsystem
  lives in `server/worker/templates/server/*.mjs` (core, forms, live-scores, app-backend-health,
  push, reminders, wristband-profile). Each file has `// @ts-check` and JSDoc, with shared types in
  `types.d.ts`, and `tsconfig.server-template.json` checks them in `npm run typecheck`.
  `assembleServerTemplate()` (`scaffold.ts`) joins them into ONE standalone program, in
  `SERVER_TEMPLATE_PARTS` order, so all the modules share one top-level scope. The assembler drops
  three kinds of line: module headers (sibling imports, `@import`), the `export ` keyword at the start
  of a line, and type-only lines (a one-line `/** @type … */` / `/** @param … */` comment or a
  `// @ts-expect-error <why>`). Always put a type on a line of its own. The full contract is in the
  header of `core.mjs`. `server-js-snapshot.test.ts` pins the program byte for byte. If you mean to
  change what customer sites run, re-record it with `-u` and review the diff.
  `express-server.runtime.test.ts` covers behaviour. So do the block tests (`app-backend-health`,
  `app-push`, `wristband-profile`), which cut their `// ---<NAME>_START---` … `_END---` block out of
  the assembled program (`EXPRESS_SERVER_TEMPLATE`).
- Add or update tests with behavioral changes.
- **Async work inside a lifecycle** (effects, camera/worker start, decoder swaps) re-checks "stopped"
  after every `await` and disposes what it created. Test fakes of lifecycle methods (`terminate`,
  `stop`) are spies whose calls the test asserts, not empty functions.
- Animations step with a clamped delta time, never a fixed per-frame step, so they don't run twice as
  fast on 120 Hz phones.
- No test hooks in the public API of production modules. A real test seam is tagged `@internal`
  (see "Dead code, dependencies and budgets").
- Keep current architecture documentation separate from completed implementation history.

## Before you push

```bash
npx vitest run <changed-test-files>   # while iterating
npm run verify                        # before opening the PR and before merging (stops at the first failure)
npm run verify -- --full              # server/, export, dependency or budget changes
```

`npm run verify` (`scripts/verify.mjs`) runs, in order: typecheck, eslint, knip, knip:prod,
graph:check, the `setup.sql` freshness check, the CI drift guards (read from `ci.yml`), i18n:check and
the tests affected vs `origin/main`. `--full` swaps in the whole suite and adds the build, both size
budgets and `audit:security`. Say in the PR which one ran.

The `pre-push` git hook (`npx simple-git-hooks`, run once after cloning) runs `graph:check`,
`typecheck`, and `eslint` on changed files automatically.
