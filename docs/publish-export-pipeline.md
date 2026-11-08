# Publish / Export Pipeline

How the **Publish** button turns a page into a standalone website and pushes it to GitHub — plus the operational gotchas that bite (most of which caused real production incidents). Read this before touching the export worker, the GitHub integration, or the Railway deploy config.

## Overview

Editing is collaboration-only. The editor holds a Yjs document that the **collab** service (Hocuspocus, `server/collab`) persists to `page_ydoc` and projects into the normalized tables (`pages_v2`, `sections`, translations, settings) through the service-role RPC `save_full_page_service`. There is no separate save step. Publish therefore starts with a barrier that makes sure the database matches what the editor shows, and only then asks the web service for an export.

```
Browser (editor)
  │  click "Publish Changes"  (EditorLayout → useEditorPublish → useExport)
  │  1. sync barrier: socket connected, no unacknowledged local edits, server persistence healthy
  │  2. POST <collab>/api/flush?pageId=…&authorityEpoch=…   [COLLAB service]
  │       persists the live Y.Doc and projects it into the tables, then answers 2xx
  ▼
POST /api/v1/exports                         [WEB service]
  │  1. authorize page editing and the protected repository destination
  │  2. insert export_jobs row, then enqueue generate-export
  ▼
┌──────────────────────────────────────────────┐
│  POSTGRES (Supabase)  ← the ONLY link between │
│  • pgboss.* queue tables    web and worker    │
│  • export_jobs (status)                       │
└──────────────────────────────────────────────┘
  ▲                                   │
  │ status updates                    │ pgboss.work() claims the job
  │                                   ▼
generate-export                          [WORKER service]
  │  read the full page (get_full_page_service) and the blog posts,
  │  generate the export project (scaffold + collected sources + data files)
  │  no target repo → status "generated" (terminal)
  │  target repo → push in the same job (pushing → done)
  ▼
GitHub App token → one commit to <owner>/<repo>@main
  ▼
Browser polls GET /api/v1/exports/:id  →  "Published successfully" toast
```

Status lifecycle: `queued → generating → generated → pushing → done` (or `failed`). If the page has **no** target repo, `generated` is the terminal success state. A failed attempt that pg-boss will retry goes back to `queued`; only a permanent error, or exhausted retries (the dead-letter handler), writes `failed`.

## The publish barrier (browser and collab)

`useEditorPublish` (`src/hooks/editor/use-editor-publish.ts`) runs these steps in order and stops at the first one that fails. A toast says why; nothing is exported from stale data.

1. **Sync gate.** `isCollabPublishReady` (`src/store/editor-store.shared.ts`) must hold: the collab status is `synced`, the websocket is `connected`, there are no unacknowledged local changes, the server reports its persistence as healthy, and the document's authority epoch is the one captured when Publish was clicked. Otherwise the toast is "Still syncing — try again in a moment".
2. **Repository setting.** The page's GitHub repository is flushed and read back with two small RPCs under a 15 s budget (`COLLAB_REPOSITORY_TIMEOUT_MS`). The value read back is only forwarded to the web service as a hint; the web service resolves the target itself (see below).
3. **Flush.** `POST /api/flush` on the collab service (`FLUSH_PATH` in `server/collab/collab-server.ts`; the base URL comes from `resolveCollabHttpUrl`) with the Supabase access token, `pageId` and `authorityEpoch`. The editor gives it its own 60 s budget (`COLLAB_FLUSH_TIMEOUT_MS`): the server runs the persist and the projection under separate 30 s operation deadlines (`COLLAB_OPERATION_TIMEOUT_MS`), and the repository RPCs above must not eat into that time on large pages.
   - The server authorizes the caller with the same gate as the websocket (`user_can_edit_page`), checks that the epoch is still current (`409 stale-generation` otherwise), queues behind any store already running for the page, persists the live document, projects it synchronously and only then answers `2xx`.
   - Failures are `401 unauthorized`, `409` (stale generation or an aborted projection), `429 rate-limited`, `500` (no document, unexpected error) and `502` (projection failed). The editor maps a missing token, a timeout, a network error and a server rejection to different descriptions under the toast "Couldn't sync before publishing".
4. **Re-check.** After the flush the sync gate is evaluated again; an edit or a reconnect that raced the flush stops the publish.
5. **Export request.** `useExport.startExport` posts `{ pageId, targetRepo }` to `/api/v1/exports` (15 s timeout) and then polls `GET /api/v1/exports/:id` (every 2 s, slowing down gradually to at most every 15 s; polling pauses after 10 minutes with a "check again" action). A blank repository setting gives a generate-only job that ends at `generated`.

## Authorization and consistency boundaries

- The web route (`server/web/routes/exports.ts`) and the generation worker both authorize the caller's page-edit access (`user_can_edit_page`) and compare a requested bare repository name against **`pages_v2.github_repo_name`**. The route stores that protected column's value as the job's target (`hasTargetRepo` in the response says whether a push follows); the worker repeats the check because queued job rows are client-writable. Writable settings JSONB and the adapted page are not repository authorization sources. Administrators must approve and populate the protected column for legacy JSONB-only configurations.
- A job row that is still `queued` five minutes after creation (the web process died between the insert and the enqueue) is marked `failed` by the status endpoint.
- Publishing shallow-clones the target branch via the `git` CLI, replaces the working tree
  with the generated files, and pushes a single commit as one packfile (`server/worker/services/github-push.ts`) —
  not a sequence of per-file REST Git-Data-API calls. Clone failures (bad credentials, missing
  repo, missing branch) and push failures (e.g. a concurrent push moving the branch) fail the
  job before any commit is made; a no-op diff (generated output already matches the branch) is
  detected and skips the commit/push entirely.
- Immediately before each push the worker checks that the repository is private, because the push also carries `full-page.json`, a recovery file that includes unpublished blog drafts. A public or missing repository fails the job.
- The push runs inside the `generate-export` job (`handlePushToGitHub` in `server/worker/jobs/push-to-github.ts`), so the generated files stay in memory and never round-trip through R2. The worker still consumes the `push-to-github` queue, but only to drain jobs an older worker version left behind; nothing enqueues it now.
- Fallback media embedding enforces its 10 MiB limit during streaming and applies 30-second
  deadlines separately to HEAD and GET/body operations. Failed temporary files are removed;
  other batch members may still succeed. R2-configured generation bypasses this embedding
  path (the exported site keeps pointing at the media URLs). These bounds do not implement a destination/redirect egress policy.
- Metadata JSON-LD escapes `<` before entering an HTML script element, including in the
  initial shell before per-route head replacement. Intentional script sections remain a
  separate author capability: author scripts run only on the published site's own origin (the exported `App.tsx` opts in with `RUN_AUTHOR_SCRIPTS` from `src/components/public/AuthorScriptsContext.tsx`) and stay inert in the editor.

### What the exported bundle may carry (allowlists)

The export job reads whole rows, but the client bundle is shaped by explicit allowlists, so a column or schema field added later stays private until someone decides otherwise:

- **Page data** (`src/data/pageData.ts` in the exported project): `PUBLIC_PAGE_FIELDS` in `server/worker/services/public-page-fields.ts`. Colour tokens and app-plugin switches join the list through their registries. Fields that deliberately never ship are listed in `NON_PUBLIC_PAGE_FIELDS` (owner id, GitHub repository, row version and status, view counter, SEO helper inputs, organizer-only wristband and app URLs). `child_pages` shrinks to what the routes and the 404 gate read.
- **Blog posts** (`src/data/blogData.ts` in the exported project): `PUBLIC_BLOG_FIELDS` / `NON_PUBLIC_BLOG_FIELDS` in `server/worker/services/public-blog-fields.ts`.
- Only these two data files are shaped. The server-side generators (`index.html`, sitemap, robots, `llms.txt`, `server.js` configuration) and the `full-page.json` recovery file in the GitHub repository still see the full rows.
- Each list is pinned by a parity test: `server/worker/services/__tests__/public-page-fields.parity.test.ts` and `server/worker/services/__tests__/public-blog-fields.parity.test.ts`. Every page schema field, and every `blog_posts` column from the schema and the migrations, must be classified exactly once (public or non-public), and the tests also fail when code that ships in the export reads a field the allowlist leaves out. When you add a page or blog field, add it to the right list in the same change.

## Deployment topology (Railway, three services, same repo)

Defined in code in `.railway/railway.ts` (Railway Infrastructure-as-Code; the old `railway*.toml` files no longer exist). All three services build from the same repo `Dockerfile` (Node 24); the per-service `start` command and healthcheck are set in `.railway/railway.ts`.

| Service | Start command (`.railway/railway.ts`) | Healthcheck | Purpose |
|---|---|---|---|
| **web** | `npm run start:web` | `/api/v1/health` | Editor + API; enqueues jobs |
| **worker** | `npm run start:worker` | `/api/v1/health` | Processes the pg-boss queues (export generation and push, video transcodes, image variants) |
| **collab** | `npm run start:collab` | `/health/ready` | Hocuspocus real-time collaboration (single replica) |

- Verify after a deploy that the worker service's `/api/v1/health` reports `"service":"worker"`. If it reports `"service":"web"`, the service's `start` command is wrong and no jobs are being processed (jobs sit at `queued` forever).
- All three services build from the root `Dockerfile` (Node 24, `npm ci`); there is no Railpack or Nixpacks config. `railway config plan` previews and `railway config apply` applies `.railway/railway.ts` (see `.railway/README.md`).
- A single-container fallback exists (`npm run start:all` → `server/start-all.mjs`, which runs web and worker in one process group and keeps web up even if the worker dies). It does not start the collab service, so it cannot serve editing or publishing; the deployed layout is the three services above.
- Replicas in `.railway/railway.ts`: web 1, worker 2, collab 1. Collab must stay at exactly one replica because documents are held in process memory.
- The worker has **no business HTTP surface**, so it runs a tiny readiness server (`server/worker/index.ts`) on `/api/v1/health`; `.railway/railway.ts` points the worker's healthcheck there. It returns `200` **only once pg-boss is connected and every job handler is registered**; until then — and in "stub mode" when required env is incomplete — it returns `503` with the missing keys in the body. This is deliberate: a worker that can't drain the queue fails its healthcheck (deploy marked unhealthy, recycled ~every 5 min) instead of sitting green while the export queue silently stalls.

## Required environment variables

Railway does **not** share env vars across services — set them on each.

| Variable | web | worker | collab | Notes |
|---|:--:|:--:|:--:|---|
| `VITE_SUPABASE_URL` | ✅ | ✅ | ✅ (or `SUPABASE_URL`) | |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | ✅ | ✅ | – | anon key; baked into exported sites |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ (required at boot) | ✅ (required at boot) | ✅ (required at boot) | **never** `VITE_`-prefixed (Vite would inline it into the public bundle) |
| `DATABASE_URL` | ✅ | ✅ (required) | – | **must be identical on web and worker** — see below. Without it the web service answers "Publishing is temporarily unavailable" |
| `GITHUB_APP_ID` / `GITHUB_APP_PRIVATE_KEY` / `GITHUB_APP_INSTALLATION_ID` | optional (repo-exists check) | ✅ (push) | – | validated when a push runs, so the worker boots and generates without them |
| `R2_ENDPOINT` / `R2_ACCESS_KEY` / `R2_SECRET_KEY` | ✅ (media uploads) | ✅ (media, variants, transcodes) | – | without R2 the generator embeds media into the export instead of linking it |
| `R2_EXPORTS_BUCKET` | – | optional | – | default `sdc-exports`; only read for the old artifact hand-off that drains leftover `push-to-github` jobs |
| `CLOUDFLARE_ORIGIN_SECRET` | optional | – | optional | the same 32+ character value on both; enables the Cloudflare visitor address for per-IP limits (see "Client IP for per-IP limits") |
| `COLLAB_ALLOWED_ORIGINS` | – | – | ✅ | comma-separated editor origin(s) allowed to call `/api/session` and `/api/flush` (CORS); must contain the canonical editor origin |
| `COLLAB_OPERATION_TIMEOUT_MS` | – | – | optional | per persist/project/auth operation, default 30000; the publish flush budget in the editor (60 s) assumes this default |
| `RESEND_API_KEY` | optional (contact forms) | – | – | **not used by the worker**; exported sites read their own copy at runtime |

Build-time (web image only, Docker `ARG`s, public values): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SENTRY_DSN`, `VITE_EDITOR_CANONICAL_ORIGIN`, `VITE_COLLAB_URL` (the browser-reachable `wss://<collab-host>`). Vite values set only at runtime do not change the browser bundle.

## Gotchas (the expensive ones)

### All deps are pinned exactly (the Docker build installs with `npm ci`)
The web, worker and collab services (and every exported site) build from a `Dockerfile` that copies `package.json` **and** `package-lock.json` and runs `npm ci`, so the deployed tree is the committed lockfile, the same tree CI validates and audits. History: an earlier Railpack build ran a lockfile-less `npm install` (the lockfile did not reach its build context), and a caret range floated to the newest published version at build time. This bit us when `"vite": "^8.0.4"` floated to a newer 8.x on Railway whose Rolldown alias resolution differed from the locally-pinned build. The Dockerfile build removed that failure mode; the exact-pin policy stays because it keeps `package.json` and the lockfile unambiguous.

**Standing policy: every dependency in the root `package.json` is pinned to an exact version (no `^`/`~`).** `.npmrc` sets `save-exact=true` so `npm install <pkg>` cannot silently reintroduce a caret. When adding or bumping a dep, keep the version exact and commit the regenerated `package-lock.json` in the same change (`npm ci`, in CI and in the Docker build, fails if `package.json` and the lockfile disagree). Transitive deps follow the lockfile, so they do not float. The **exported** sites work the same way: their dependencies come from the committed `server/worker/export-package/package.json` + `package-lock.json`, and `EXPORT_DOCKERFILE` runs `npm ci` against that lockfile. Keep the export's `vite` (and other build-critical) pins exact — and the lockfile regenerated in the same change — in `server/worker/export-package/`.

### `DATABASE_URL` must be the Supabase **session pooler**, and identical on both services
- Use `postgresql://postgres.<ref>:<password>@aws-<n>-<region>.pooler.supabase.com:5432/postgres` (**session** mode, port 5432 on the pooler host).
- **Not** the direct connection (`db.<ref>.supabase.co:5432`) — it's IPv6-only and times out from Railway with `connect ETIMEDOUT …:5432` (Cloudflare IPs).
- **Not** the transaction pooler (port 6543) — pg-boss needs session features.
- Both services must use the **same** value. The pg-boss queue tables live in this database — it is the only channel between web and worker. If they differ, the web enqueues to one DB and the worker polls another → jobs never process.

### Connection budget: the session pooler has ~15 client slots, and deploys double-count
The session pooler rejects the 16th client with `(EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: 15`. pg-boss is the **only** raw-Postgres consumer (supabase-js is HTTP), one `PgBoss` instance = one `pg.Pool`, and the caps are code constants: `WORKER_DB_POOL_MAX = 2` (`server/worker/index.ts`), `WEB_DB_POOL_MAX = 2` (`server/web/services/job-queue.ts`), `max: 1` in the one-shot scripts (`scripts/export-local.ts`, `scripts/backfill-image-variants.ts`, `scripts/migrate-media-prefixes.ts`).

- **Deploy overlap counts twice.** Railway keeps the old replicas running — and still polling, so their sockets never idle out — until the new ones pass `/api/v1/health`, which only turns 200 after pg-boss is connected and every queue is wired. Both generations therefore hold pools at once. The budget is
  `2 × (WORKER_DB_POOL_MAX × worker numReplicas + WEB_DB_POOL_MAX × web numReplicas) + headroom ≤ pool_size` → currently `2 × (2×2 + 2×1) = 12 ≤ 15`, leaving 3 slots for a `psql` session or **one** ad-hoc script. Two scripts during a deploy do not fit. The old `4×2 + 3 = 11` budget ignored overlap and exhausted the pooler on every worker deploy (Sentry: worker-startup `EMAXCONNSESSION` at `createQueue`).
- **Startup retries transient pooler errors in-process.** `server/shared/pg-boss-lifecycle.ts` retries capacity/connection/lock-conflict errors (matched by message + SQLSTATE) with jittered backoff for ≤ 8 attempts / ≤ 75 s of backoff plus one final attempt (~90 s worst case) — under the worker's `healthcheckTimeout = 120` — building a **fresh** `PgBoss` per attempt and closing the previous pool with a bounded release (a failed `start()` leaves pg-boss permanently "starting" and makes its `stop()` a no-op, so the pool must be closed directly). Meanwhile the healthcheck reports `503 {status:"connecting", attempt:n, retryInMs}`. Non-transient errors (bad password, syntax) still exit on the first attempt. The web side releases its orphaned pool the same way when its lazy `start()` fails, and refuses to build a new one once shutdown has begun.
- **`VARIANT_WORKER_CONCURRENCY` shares the worker's 2-client pool.** Each unit adds one poller (checkouts queue for milliseconds, so the budget is unaffected), but at high values (≥ 8) many pollers can wait on two clients during the 120 s maintenance sweep and trip the 10 s checkout timeout. Raise `WORKER_DB_POOL_MAX` (and re-run the sum) before going that high. Worker queries are also bounded at 60 s (`query_timeout`/`statement_timeout`) so a black-holed socket cannot permanently wedge a client.
- **`schedule: false` / `supervise: false` where nothing needs them.** pg-boss defaults `schedule: true`, which adds an internal `__pgboss__send-it` poller + cron/clock-skew intervals to every instance; nothing here schedules cron jobs. Only the worker supervises (expire/archive/drop) — the web instance and scripts just `send()`.
- **Ops escape hatch (no code change):** Supabase Dashboard → Project Settings → Database → Connection pooling → **Pool Size**. Raising it consumes real Postgres backends of the compute tier; do that (and re-run the sum) *before* raising either service's `numReplicas` or the pool caps. Inspect live usage with `SELECT application_name, count(*) FROM pg_stat_activity GROUP BY 1` through the pooler — sessions are tagged `pgboss-worker` / `pgboss-web`.

### Client IP for per-IP limits, and the collab per-user limits
Every per-IP limit on the editor host (the web service's limiters and the collab service's pre-auth buckets) takes the client address from one rule, `resolveClientIp` in `server/shared/client-ip.ts`:
1. `CF-Connecting-IP`, but only when the request also carries the Cloudflare origin secret in `X-SDC-Origin-Verify` (compared in constant time with `CLOUDFLARE_ORIGIN_SECRET`). Without the secret the header is client-supplied and ignored.
2. Otherwise Railway's `X-Real-IP`, only when Railway's marker `RAILWAY_ENVIRONMENT_ID` is set. Behind Cloudflare this is the shared Cloudflare edge address, not the visitor. `X-Forwarded-For` is never read.
3. Otherwise the socket peer.

The exported site's `server.js` cannot import that module, so `clientIp` in `server/worker/templates/server/core.mjs` carries steps 2 and 3 only (published sites have no origin secret and never trust Cloudflare's header). `server/shared/__tests__/client-ip.parity.test.ts` runs both over the same requests; change them together.

On collab, `POST /api/session` and `POST /api/flush` are limited per minute (60 and 12 requests) with two budgets: per visitor address before authentication, and per authenticated user after the token is validated. A request whose only address is the shared Cloudflare edge gets no pre-auth bucket, so one anonymous client cannot lock every editor behind that edge out of publishing; it is still limited per user. Setting `CLOUDFLARE_ORIGIN_SECRET` on collab (with a Cloudflare rule that writes the header on the collab host) makes the pre-auth bucket per real visitor; it is never used to reject a request, so a wrong or missing rule cannot lock editors out. The websocket itself is not keyed by IP: joins are limited per user and page, and unauthenticated websocket floods have to be rate-limited at the edge.

### pg-boss v10 does **not** auto-create queues
`work()`/`send()` against a queue that was never created with `createQueue()` **silently no-op** (no error). Symptom: `export_jobs` rows pile up at `queued`, worker logs `Listening for jobs` but processes nothing, `pgboss.job` is empty, `pgboss.queue` has only `__pgboss__send-it`. Every `work()`/`send()` site calls idempotent `boss.createQueue(name)` first (the worker at boot in `server/worker/index.ts`, the web service's `enqueue` in `server/web/services/job-queue.ts`, and the one-shot scripts). pg-boss v10 columns are snake_case (`pgboss.job.created_on`).

### `export_jobs` columns are `metadata` (jsonb) and `error_message` — not `result`/`error`
The API/worker map these to `result`/`error` in code. Don't reintroduce the mismatch (it 404s the status endpoint and silently fails worker status writes).

### The GitHub App cannot create repositories
"SDC-Landing Editor" has `Contents: Read & Write` + "All repositories" but **no `Administration`** permission. So:
- **Target repos must already exist** (create them in the org first), be **private** (a public repository fails the job), with an initialized `main` branch + at least one commit — the push shallow-clones `--branch <branch>`, so a brand-new repo with no branches (or a repo where the target branch doesn't exist yet) fails at that initial `git clone` step. Auto-creation was removed; a missing repo/branch fails the job with a clear message.
- The editor's **Advanced panel** shows a green ✓ / red ✗ repo-existence check (`POST /api/v1/check-repo`) so users target existing repos.
- The repo name is **trimmed** at every boundary — a pasted leading space once made the green tick pass (it trimmed) while the push 404'd (it didn't).
- The publish **toast is intentionally generic** (no commit URLs, repo names, or raw errors — repos are private). Real errors live in the worker logs and `export_jobs.error_message`.

### The export must assemble the FULL page (sections live in a separate table)
`pages_v2` only holds page-level columns (e.g. `hero_content`). A page's **sections** are rows in the `sections` table (+ `section_translations`); settings are in `page_settings`; `page_translations` separately. The editor loads all of this via the `get_full_page` RPC → `rpcResponseToAppPage()` (`src/lib/supabase/adapters.ts`). If the export fetches only the `pages_v2` row, the published site renders a hero but an **empty body** (this happened — sections were dropped).

The worker can't call `get_full_page` itself — it's `SECURITY DEFINER` and `RAISE`s `not authorized` unless `auth.uid()` is the owner/collaborator, and the worker's **service-role** client has no `auth.uid()`. So there's an **ungated, service-role-only** RPC: **`get_full_page_service(p_page_id)`** (migration `supabase/migrations/20260601120000_full_page_service_rpc.sql`). Both it and `get_full_page` delegate to a shared `_build_full_page(p_page_id)` (the assembly SQL lives once in the DB). `get_full_page_service` has `EXECUTE` revoked from `PUBLIC` and granted **only to `service_role`** — so only the worker's service-role key can call it (it grants no new access; service_role already bypasses RLS). `generate-export` calls `get_full_page_service` and runs the result through `rpcResponseToAppPage` — no hand-replicated table queries.

> **Single source of truth.** `rpcResponseToAppPage`/`dbSectionToApp` live in **one** place: `server/shared/page-adapter.ts` (worker imports directly; editor imports via the `@shared` alias + thin typed wrappers in `src/lib/supabase/adapters.ts`). The assembly **SQL** also lives once — `_build_full_page`, shared by `get_full_page` (editor) and `get_full_page_service` (worker). No hand-copy to keep in sync on either side.

### The static export generator must stay in sync with the app's structure
The generator (`server/worker/services/webapp-generator.ts`, `server/worker/services/file-collector.ts`, `server/worker/services/media-embedder.ts` and `server/worker/templates/scaffold.ts`) produces a standalone Vite/React app with its own Express `server.js`. Drift between it and the live app silently breaks the **exported** build (not the editor's):
- **Dependencies** come from a **committed manifest**, `server/worker/export-package/package.json` (+ its own `package-lock.json`), not a filtered view of the root `package.json`. `generatePackageJson()` in `server/worker/templates/scaffold.ts` reads that file verbatim; `EXPORT_DOCKERFILE` then `COPY`s both files and runs `npm ci` against the committed lockfile. A runtime dep the export needs must be added to `server/worker/export-package/package.json` **and** `package-lock.json` directly — adding it only to the root `package.json` does not flow through.
- **Collected files**: the file-collector only gathers specific trees — `src/components/public`, `src/components/ui`, `src/components/shared`, `src/lib/public` plus `EXPORT_MANIFEST.rootLibFiles`, `src/hooks/public`, `src/constants`, `src/types`, and the frontend-safe `server/shared/*` modules in `EXPORT_MANIFEST.sharedRegistryFiles`, emitted under `src/shared/` (see "`@shared/*` imports" below). A public component importing from anywhere else won't be bundled. **Every collected file must be export-safe.** ESLint enforces this on the public zones (`PUBLIC_BOUNDARY_PATTERNS` in `eslint.config.js`): no `@/store`, `@/lib/editor`, `@/hooks/editor`, `@/components/editor`, `@/lib/supabase`, `@supabase/*`, `zustand` or `@tanstack/*` imports. `applyImportTransforms` in `file-collector.ts` blanks Supabase client imports and rewrites the `@shared/` alias.
- The scaffold targets **Tailwind v4** (`@tailwindcss/vite` plugin; no `postcss.config`/`tailwind.config`), **react-router v7** (import from `react-router`, not `react-router-dom`), `Toaster` from `sonner`, and renders pages via the real `PublicLanding`/`SectionPagePreview` components.
- The exported build is client build, server-side render build, then prerender (`server/worker/export-package/package.json`): `vite build && vite build --ssr src/entry-server.tsx --outDir dist-ssr && node prerender.mjs`. There is no `tsc` step; the static site doesn't need type-checking. See "Keeping the static export in parity" below.
- The exported project's `src/main.tsx` and error boundary share one stale-chunk recovery snippet (`STALE_CHUNK_RECOVERY` in `server/worker/templates/scaffold.ts`; `src/lib/lazy-with-reload.ts` is the editor-side twin). After a republish, old hashed chunks are gone, so a cached entry bundle that fails to import a chunk reloads once. It fails closed: if `sessionStorage` cannot be read (private mode, storage disabled) it does not reload, so an unfetchable chunk cannot cause a reload loop. `src/lib/__tests__/stale-chunk-guard.parity.test.ts` runs both copies.
- JSON-LD is route-scoped: `buildSchemaOrgSchemas` (`src/lib/public/schema-org.ts`) builds the site, organization/business and event blocks, and a FAQ block only from the visible info sections of that route; `src/lib/public/route-head.ts` bakes the result into each prerendered route's `<head>`. Blog posts get their own block. There is no breadcrumb block.

#### Exported sites ship their own deploy config — Railway **IaC** (`.railway/railway.ts`), no `railway.toml`
The repo's own `.railway/railway.ts` configures **this** project's web/worker/collab services; it is **not** copied into exported sites. Each export is a self-contained Vite app whose deploy config is generated from `server/worker/templates/scaffold.ts`:
- **`Dockerfile`** (`server/worker/export-package/Dockerfile`, read as `EXPORT_DOCKERFILE`) — the actual builder for the exported repo: a two-stage Node 24 build (`COPY package.json package-lock.json ./` then `npm ci`, `npm run build`, `npm prune --omit=dev`) into a slim runtime image that copies `dist/` and `server.js` and runs `node server.js`. It is a real file, not a string in `scaffold.ts`: `scaffold.ts` reads it, and Dependabot's `docker` entry (`.github/dependabot.yml`) lists both `/` and `/server/worker/export-package`, so one PR bumps the Node base image of the editor's root `Dockerfile` and of this one together. `server/worker/templates/__tests__/docker-base-image.parity.test.ts` fails if only one of them is edited. **Railway auto-detects this root Dockerfile as the builder**, so the export builds correctly with no other config file present (its `CMD ["node", "server.js"]` is the start command).
- **`.railway/railway.ts`** (`EXPORT_RAILWAY_IAC`) — Railway **Infrastructure-as-Code** for the exported site, replacing the deprecated `railway.toml` / `railpack.json` **Config-as-Code** (Railway stops reading CaC at the **2026-12-01** cutoff). A static definition (no per-customer values): one `web` service with `healthcheck: "/"` and the operator-set env (`CANONICAL_HOST`, `CANONICAL_HOST_EXCLUDE`, the Resend form-mail keys and the festival-app secrets listed below) as `preserve()`. The GitHub **source** and any custom domains are left **dashboard-managed**, so `source` is omitted.
  - **Operator caveat:** unlike CaC (which Railway reads automatically from the repo on every push), IaC is **not** auto-applied — customer projects are connected **manually in the Railway dashboard**, and nothing in this pipeline runs `railway config apply`. So this file is **inert until applied**: build correctness comes from the Dockerfile auto-detection above, and the healthcheck/env it declares go live only once an operator runs, from the export repo root, `npm install railway && railway config apply` against that project. Dropping `railway.toml`/`railpack.json` therefore does **not** regress the build.
- **`package.json`** (`generatePackageJson`, sourced verbatim from `server/worker/export-package/package.json`) — `build` (client, SSR, prerender as above), `start: "node server.js"`, `preview: "vite preview"`. Note the export does **not** depend on the `railway` SDK: `.railway/railway.ts` is not imported by `vite build`, is outside `tsconfig`'s `include`, and is only resolved by the Railway CLI at apply time (it is also `.dockerignore`d out of the build context).
- `.dockerignore`, `vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `src/main.tsx`, `src/entry-server.tsx`, `prerender.mjs` (copied from `server/worker/templates/prerender.mjs`), `src/lib/site-config.ts` and `server.js`, all of them files of the exported project.
- **`server.js`** is assembled by `assembleServerTemplate` in `server/worker/templates/scaffold.ts` from the parts in `server/worker/templates/server/*.mjs` (core, forms, live scores, app-backend health, push, reminders and wristband profile), with the per-site values filled in by `generateServerJs`. `server/worker/templates/__tests__/server-js-snapshot.test.ts` pins the result byte for byte. The root `npm run build` copies `prerender.mjs` and the server parts next to the compiled scaffold; keep that step when changing how the worker is compiled.

So the exported site builds via the Dockerfile's `npm ci && npm run build` (client bundle, SSR bundle, prerender into `dist/`) and serves with `node server.js`. To change how exported pages build/deploy, edit those scaffold constants and templates — **not** the repo's own `.railway/railway.ts`.

#### Exported `server.js` canonicalises the host (apex ↔ www) with a 301
`generateServerJs(canonicalHost)` bakes a **canonical-host redirect** into every exported `server.js`. `canonicalHost` is derived at export time from the page's **Canonical URL** (editor SEO panel → `page.canonical_url`, same precedence as `index.html`: `siteConfig.canonicalUrl ?? pageData.canonical_url`), so a site whose Canonical URL is `https://www.example.com/` automatically 301-redirects `example.com/*` → `https://www.example.com/*`. This fixes the duplicate-URL SEO problem where both apex and `www` serve `200` (search engines/AI crawlers otherwise index two URLs for the same page). Override at runtime with the **`CANONICAL_HOST`** env var on the exported site's Railway service (e.g. `CANONICAL_HOST=www.example.com`); leave the Canonical URL blank **and** the env unset to disable the redirect. The middleware is deliberately narrow — it only 301s **GET/HEAD** requests to a **different** host, and **skips** `/api/*` (health check must stay `200`, form POSTs must not be rewritten) and Railway's own `*.railway.app` hosts (internal health checks + the default deploy domain). Note this is a same-origin **app-level** redirect: it does **not** require Cloudflare proxying, unlike a Cloudflare Redirect Rule.

#### Wristband profiles (`GET /<wristband id>`) and the management screen (`/manage`)
With the **QR code wristbands** plugin on (`app_wristbands`, Admin → App mode → Plugins; the switch is locked until the app backend is valid) and an app backend configured (same `APP_BACKEND` as below), `server.js` also answers `GET /<wristband id>` — the link printed in the QR code on a festival wristband (`src/lib/public/wristband-id.ts`) — with a **server-rendered public profile page**: it calls the festival project's `public_profile()` RPC with the public anon key and renders name, photo, bio and links in the site's colours (`PROFILE_PAGE`, from `profilePageConfig(pageData)`); unknown/private ids get a 404, a backend failure a 503, and a per-IP window limits lookups. Prerendered pages always win: a slug with a matching `dist/<slug>/index.html` (or one whose check character does not validate) falls through to the page routes. The block between the `WRISTBAND_PROFILE` markers is tested verbatim by `server/worker/templates/__tests__/wristband-profile.test.ts`.

The same sites (plugin on + backend) get a `/manage` route (`MANAGE_PAGE` → `src/components/public/manage/ManageApp.tsx`, also added to `getRoutes()` so it is prerendered as a neutral shell): organizers sign in with an emailed code and scan wristbands with the camera (`src/lib/public/qr-scanner.ts`: native `BarcodeDetector`, else a lazily loaded `jsqr` chunk — `jsqr` is therefore a dependency of `server/worker/export-package/package.json`). The codes themselves are generated in the editor's Notifications tab (`wristband_codes` registry, schema 4); the CSV/print-sheet module `src/lib/editor/wristband-print.ts` lazily loads `uqr`, which is an editor-only dependency (root `package.json` only; it is NOT in `server/worker/export-package/package.json`, because nothing under `src/lib/public/` or `src/components/public/` may import editor code). Attendee reads/writes go from the phone straight to the festival project with the organizer's JWT (`src/lib/public/organizer-api.ts`); the editor is never involved.

**Staff app address.** `/manage` installs as its own app (`manage.webmanifest`, id and scope `/manage`), but on the site's own host Android Chrome counts it as part of the installed attendee app (scope `/`) and says "already installed". An SDC admin can therefore set a second address in Admin → App backend → **Staff app address** (`app_manage_url`, admin-only, shown with the wristbands plugin on). Export bakes its host into `server.js` as `STAFF_HOST` (`staffHostFromUrl`, only with the organizer screen; the `STAFF_HOST` env var overrides it). On that host every page, `/` included, 302s to `/manage`; files, `/api/*` and `/manage` itself are served as usual, and the canonical-host redirect skips it. `/manage` on any other host 302s to `https://<staff host>/manage`. The second address is added to the same Railway service by hand (Settings → Networking). The service worker does not keep a redirected `/` as its offline page.

#### Festival app backend: `GET /api/v1/app-backend/health`
App-mode sites can have their own Supabase project, the "app backend". See `supabase-app/README.md`.

At export, `generateServerJs` bakes that backend's **public** settings into `APP_BACKEND` in `server.js`:
- the project URL
- the anon key
- the VAPID public key
- `notifications` (the Notifications plugin is on) and `liveScores` (Teams & scores is on: `server.js` then reads the scoreboard from the festival project instead of the media CDN, see "Live scores" in `docs/GLOSSARY.md`)
- the expected schema version and the list of tables

The Accounts plugin has **no export artefact**: it is client-only (the published app talks to the festival project directly), so the only trace of `app_accounts` is the flag in the baked page data (characterization test: `server/worker/services/__tests__/app-plugins-export.characterization.test.ts`).

Only values that pass `resolveAppBackendConfig` (`server/shared/app-backend.ts`) are baked: an `https://<ref>.supabase.co` URL and a publishable key. If they don't pass, `APP_BACKEND` is `{}`.

The secrets live only in the site's own Railway variables:
- `APP_SUPABASE_SERVICE_KEY` (secret)
- `VAPID_PRIVATE_KEY` (secret)
- `VAPID_SUBJECT` (optional, not secret)

All three are `preserve()`d in the exported `.railway/railway.ts`. `server.js` reads them with bracket notation (a leftover of the Railpack era, when dot-notation reads were treated as build secrets).

Push specifics the export bakes into the exported service worker `sw.js` (generated by `server/worker/services/pwa-assets.ts`), only when the Notifications plugin is `ready`:
- **Announcement-type title prefixes** (`pushKindPrefixes`, `server/shared/announcement-kinds.ts`) in the site's default language: a `schedule` or `urgent` push shows as "Urgent: Room 2 is closed"; an `info` push, or one without a known type, keeps its title.
- **`pushsubscriptionchange`**: when the browser replaces or drops the subscription, the worker re-subscribes with the site's validated VAPID key and posts `PUSH_SUBSCRIPTION_CHANGED` to every open window, whose push hook registers the new subscription at once (with no window open the app registers it on its next start).

The health route is what the editor's **Check setup** calls from the browser. It:
- returns ok/fail codes only, never secrets or upstream bodies;
- touches only the festival project, never the editor;
- sends `Access-Control-Allow-Origin: *` because it is read-only and holds no credentials;
- caches its result for 30s and allows 30 requests per IP every 15 minutes.

#### `@shared/*` imports: the export only knows `@` → `src/`
The **editor** resolves `@shared/*` to `server/shared/` via a Vite alias in the repo's `vite.config.ts`. The **export scaffold's** `vite.config.ts`/`tsconfig.json` define **only** `@` → `src/` — there is no `@shared` alias, and `server/shared/` is **not** a collected tree. So a collected `src/` file that imports `@shared/*` ships a dangling import and the exported `vite build` dies with:

```
[vite]: Rolldown failed to resolve import "@shared/color-tokens" from "src/hooks/public/use-effective-colors.ts".
```

This is an **export-only** failure — the editor builds fine because it has the alias. **It bit us with the colors** (PR #154 collapsed the color tokens into `server/shared/color-tokens.ts`; `src/hooks/public/use-effective-colors.ts` — which *is* collected — then imported the value `COLOR_TOKENS` from `@shared/color-tokens`, but the file was never collected → every published site failed to build). Note the inverse risk too: an editor-vs-export **color mismatch** if the export silently fell back to a stale/duplicated token list instead of the shared registry — keeping the single `server/shared/color-tokens.ts` as the source for both sides is what prevents that drift.

How the export handles it (`server/worker/services/file-collector.ts` + `server/worker/services/webapp-generator.ts`):
- **`applyImportTransforms` rewrites `@shared/` → `@/shared/`** so the import resolves through the `@` alias the export already ships (no scaffold change).
- **`collectSharedRegistryFiles`** copies an allowlist of **frontend-safe, dependency-free** `server/shared/*` modules — `EXPORT_MANIFEST.sharedRegistryFiles` (today `color-tokens`, `image-variants`, `session-reminders`, `app-plugins`, `app-identity`, `css-color`, `plain-text`, `app-backend`, `html-escape`, `uuid`, `announcement-kinds`, `reminder-plan`, `localized`, `sw-messages`, `record` and `base64url`; the list is the source of truth, kept equal to `EXPORT_SHARED_MODULES` in `eslint.config.js`, the lint allow-list for the public zones, by `server/worker/config/__tests__/export-shared-allowlist.test.ts`) — to `src/shared/*` in the exported project. **Never** add server-only modules (`env`, `r2-media`, `page-adapter`, `github-auth`, server-coupled `types`) to that allowlist — they'd drag server deps into the static bundle.
- A module is only addable if it's pure/browser-safe. `server/shared/color-tokens.ts` is intentionally **dependency-free** (it must not import `SDC_DEFAULTS` from `src/`), which is exactly why it can live in `server/shared/` and be shipped to both the editor and the export.

> **Rule of thumb:** anything the **public** renderers (`PublicLanding`, `SectionPagePreview`, collected hooks/components) import from `@shared/*` must be added to `EXPORT_MANIFEST.sharedRegistryFiles`. If it isn't export-safe, it doesn't belong in the public render path.

#### Validating export changes locally
**Automated guard (runs in CI):** `server/worker/services/__tests__/export-import-resolution.test.ts` runs the real `generateWebapp`, type-strips every exported `.ts/.tsx` with esbuild, and asserts (a) every runtime `@/...` import resolves to a file that is **also** collected, and (b) **no `@shared/...` specifier survives** into exported runtime code. This is the net that catches "collected file imports an uncollected module" — the failure mode behind both the `section-layout-matrix` and `@shared/color-tokens` incidents. Run it with `npx vitest run export-import-resolution`. If you add a `@shared/*` import to a public file, this test fails until you add the module to `EXPORT_MANIFEST.sharedRegistryFiles`.

**Full build check** (catches more than import resolution — Tailwind, dependency versions, prerender): generate a sample export and build it.
```js
// scratch harness (do not commit): run with `npx tsx`
import { generateWebapp } from "./server/worker/services/webapp-generator.ts";
// call with process.cwd() = repo root and R2_* env set (so it skips media download),
// write result.files to a tmp dir, then:  cd <tmp> && npm install && npm run build
```
A clean `dist/` (client build, SSR build and prerender all pass) means the export is structurally complete. The build does not run `tsc`.

### Keeping the static export in parity with the editor's live render (anti-drift)

Published sites are **statically prerendered** at build time (the export's `npm run build` runs `vite build` → `vite build --ssr src/entry-server.tsx` → `node prerender.mjs`, which renders each route's HTML into `#root` via react-dom/static `prerender()`; the client then hydrates). Parity with the editor rests on two single sources of truth: the export renders the **same** `PublicLanding`/`SectionPagePreview` components (collected verbatim, not re-implemented) fed by the **same** `rpcResponseToAppPage` adapter. The guards that keep future editor changes from silently diverging the export:

- **Automated (CI, `npx vitest run`):**
  - `src/components/public/__tests__/ssg-prerender.test.tsx` — renders **every** section type (from `sectionTypeSchema.options`, so new types are auto-covered) plus a full kitchen-sink page and a child page through the same `prerender()` API the export uses, under a **bare jsdom that does NOT polyfill `matchMedia`/IntersectionObserver** (matching the real export prerender env). Fails if a section can't render server-side — the net for the `window.matchMedia` and React #419 (lazy/Suspense) bugs. Includes a structural snapshot of the rendered section set (a section dropping out → reviewable diff).
  - `server/worker/templates/__tests__/export-route-parity.test.ts` — parses the route tables of `src/App.tsx` and `generateAppTsx()`; fails if a new **public** route is added to the editor but not mirrored into the export (or explicitly listed in `EDITOR_ONLY_ROUTES`).
  - `server/worker/templates/__tests__/scaffold.test.ts` → "Exported page wrappers delegate to shared renderers" — fails if a wrapper forks section-rendering logic instead of delegating to `PublicLanding`/`SectionPagePreview`.
  - `server/worker/services/__tests__/export-import-resolution.test.ts` — the collected-import net (above).
  - The committed **codebase-graph** staleness gate flags when a shared renderer or `server/worker/templates/scaffold.ts` changes without its prompt being re-reviewed (advisory backstop).
- **Generated-project build test**: `server/worker/templates/__tests__/generated-project.test.ts`
  builds client and SSR bundles and executes the native `server/worker/templates/prerender.mjs` against
  home, child, blog and 404 routes. It reuses installed dependencies without network access.
  The root `npm run build` copies this native asset beside the compiled scaffold; keep that
  packaging step whenever changing worker compilation.
- **Manual, before merging a change that touches the render path or scaffold** (highest-fidelity — real Rolldown build + real hydration): run the full-build harness above, then serve `dist/` (`node server.js`) and load `/`, a child page, and a blog post in a real browser. Confirm the browser console shows **zero** React hydration errors (`Hydration failed`, `Text content did not match`) and the error boundary is not tripped — a hydration mismatch is the definitive signal that the static render diverged from the dynamic one.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `Error: Supabase service client not configured` on publish | `SUPABASE_SERVICE_ROLE_KEY` (or the Supabase URL) missing on a service | set it on every service (web, worker and collab refuse to boot without the key) |
| `connect ETIMEDOUT …:5432` | `DATABASE_URL` is the direct connection | switch to the session pooler |
| Job stuck at `queued`, worker idle | worker not running, or web/worker `DATABASE_URL` differ, or queues not created | check worker service config + same pooler URL on both |
| `pgboss.queue` has only `__pgboss__send-it` | queues never created | ensure `createQueue` runs before `work`/`send` |
| Job stuck at `pushing`, no logs | push interrupted by a redeploy | pg-boss retries after expiry; let deploys settle |
| `Resource not accessible by integration` / "Repository … not found" | repo doesn't exist (App can't create it) | create the repo in the org first; check the green ✓ |
| Exported repo's build fails (`TS2307`, missing module) | export generator out of sync with app structure | see "static export generator" above; validate locally |
| Exported build: `Rolldown failed to resolve import "@shared/…"` | a collected public file imports `@shared/*`; the export has no `@shared` alias and the module wasn't collected | add it to `EXPORT_MANIFEST.sharedRegistryFiles` if export-safe; the `@shared/` → `@/shared/` rewrite + guard test handle the rest. See "`@shared/*` imports" above |
| Published site renders header/footer but an **empty body** (no hero/sections) | export fetched only the `pages_v2` row, not the sections table | the worker must assemble the full page — see "The export must assemble the FULL page" above |

## Public site serving: export-only (no live DB reads)

Published sites are served **from the exported project**: the repository the worker pushed to is built by Railway (the exported `Dockerfile`) into prerendered HTML plus hashed assets, and the project's own Express `server.js` serves them. A visitor's browser never reads page content from the editor's Supabase project; all page content, sections, translations and blog posts are baked into the generated files at publish time. The only runtime calls are the site's own endpoints (contact forms, and in app mode the festival project's backend and live scores).

This means the absence of anonymous `SELECT` RLS policies on `pages_v2`, `sections`, `blog_posts`, and related tables is **intentional**, not a security gap. Those tables have no public read path because none is needed. The only consumers of these tables at publish time are the collab service's projection and the worker's service-role client (both bypass RLS). Unauthenticated reads from the API or Supabase client will correctly return empty results.

## Code map

| Path | Role |
|---|---|
| `src/components/editor/EditorLayout.tsx` | Publish button |
| `src/hooks/editor/use-editor-publish.ts` | Publish barrier: sync gate, repository setting, collab flush, export request, result toasts |
| `src/hooks/editor/use-export.ts` | `POST /api/v1/exports` + status polling |
| `server/collab/collab-server.ts` (`makeFlushHandler`, `FLUSH_PATH`) | `POST /api/flush`: authorize, persist the live Y.Doc, project it into the tables |
| `server/web/routes/exports.ts` | `POST/GET /api/v1/exports` (create job, enqueue, status) |
| `server/web/routes/github.ts` | `POST /api/v1/check-repo` (green-tick check) |
| `server/shared/github-auth.ts` | GitHub App JWT + installation token (web + worker) |
| `server/worker/index.ts` | Worker entry, pg-boss setup, health server |
| `server/worker/jobs/generate-export.ts` | Assemble full page (sections) and blog posts, generate the site, then push in-process when a repo is targeted |
| `server/shared/page-adapter.ts` | **Single source of truth** for `rpcResponseToAppPage`/`dbSectionToApp` — shared by the worker (direct import) and the editor (`@shared` alias, typed wrappers in `src/lib/supabase/adapters.ts`) |
| `server/worker/jobs/push-to-github.ts`, `server/worker/services/github-push.ts` | Private-repo check, shallow clone, one-commit packfile push |
| `server/worker/services/webapp-generator.ts`, `server/worker/services/file-collector.ts`, `server/worker/services/media-embedder.ts`, `server/worker/templates/scaffold.ts` | The export generator |
| `server/worker/services/public-page-fields.ts`, `server/worker/services/public-blog-fields.ts` | Allowlists for the data baked into the exported bundle |
| `server/worker/templates/prerender.mjs`, `server/worker/templates/server/*.mjs` | Build-time prerender program and the parts of the exported `server.js` |
| `server/worker/export-package/` | The exported project's `package.json`, lockfile and `Dockerfile` |
| `server/shared/client-ip.ts` | The one client-address rule for per-IP limits |
| `server/shared/env.ts`, `server/web/config/env.ts` | Env schemas |
| `.railway/railway.ts` | This repo's Railway deploy config (IaC — web/worker/collab; replaced the old `railway*.toml` CaC) |
| `server/worker/templates/scaffold.ts` (`EXPORT_DOCKERFILE`, `EXPORT_RAILWAY_IAC`) | Each **exported** site's deploy config (its `Dockerfile` read from `server/worker/export-package/` + its own `.railway/railway.ts` IaC) |
