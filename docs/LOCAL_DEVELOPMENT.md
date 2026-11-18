# Local Development (with a local Supabase)

Run the whole editor on your machine — no remote Supabase project required.
The app boots against a **local Supabase stack** (Postgres + Auth + Storage in
Docker), seeded with an admin user and a demo page so you can test end-to-end.

## Quick start (one command)

```bash
npm install
npm run setup:local     # starts Supabase, writes .env, seeds admin user + demo page
npm run dev:local       # boots the app on http://localhost:8080
```

Then sign in via magic link captured in Mailpit (see [step 6](#6-sign-in-magic-link)).

`npm run setup:local` is idempotent — safe to re-run. It runs
`scripts/setup-local.sh`, which does steps 2–4 below (start stack → write `.env`
→ seed) automatically, checking that Docker and the Supabase CLI are present
first. Pass a custom seed email as `npm run setup:local -- you@example.com`.

The step-by-step below explains what `setup:local` does for you, and how to run
each piece manually.

## Prerequisites

- **Docker** (running) — Supabase local runs in containers.
- **Supabase CLI** — `brew install supabase/tap/supabase` (or see the
  [docs](https://supabase.com/docs/guides/local-development)). It is a global tool, not an npm
  dependency: `npm run db:types` (regenerates `src/types/database.generated.ts` from the local
  database with `supabase gen types typescript --local`) fails with "command not found" without it.
- **Node** (version per `.nvmrc`/`package.json`).

## 1. Install dependencies

```bash
npm install
```

## 2. Start the local Supabase stack

```bash
supabase start
```

This boots Postgres, Auth (GoTrue), Storage, Studio, and **Mailpit** (captures
outbound emails), and applies every migration in `supabase/migrations/`. When it
finishes it prints your local URLs and keys:

- API URL: `http://127.0.0.1:54321`
- Studio (DB browser): `http://127.0.0.1:54323`
- Mailpit (email inbox): `http://127.0.0.1:54324`

You can reprint these any time with `supabase status`.

## 3. Configure environment

```bash
cp .env.local.example .env
```

The example uses the Supabase CLI's standard local default keys. If
`supabase status` shows different `PUBLISHABLE_KEY` / `SERVICE_ROLE_KEY` values,
copy those into `.env` (`VITE_SUPABASE_PUBLISHABLE_KEY` and
`SUPABASE_SERVICE_ROLE_KEY` respectively).

> The web server reads `process.env` directly (env is injected by the platform
> in production), so `.env` must be loaded into the shell. The `dev:local`
> script below does this for you.

`.env.local.example` covers everything the editor needs. A few more variables
matter locally once you go past editor/auth/page work — all optional, all
unset by default:

| Variable | When you need it locally |
|---|---|
| `DATABASE_URL` | The worker and the export enqueue path. `setup:local` already writes it. |
| `EXPORT_LOCAL_DIR` | Mock R2 + GitHub on the filesystem (see the export section below). |
| `LOG_LEVEL` | Quieten or widen the pino output. Defaults to `debug` in development. |
| `APP_ORIGIN` | Only for cross-origin testing — dev is same-origin, so leave it unset. |
| `CLOUDFLARE_ORIGIN_SECRET` | Leave **unset** locally. Setting it 403s every request except `GET /api/v1/health` unless you also send a matching `X-SDC-Origin-Verify` *and* a valid `CF-Connecting-IP`. |
| `GITHUB_APP_*`, `R2_*` | Real GitHub pushes and real R2 media. Not needed with `EXPORT_LOCAL_DIR`. |

The full annotated list, including the variables only the *exported customer
sites* read, is in [`.env.example`](../.env.example).

## 4. Seed an admin user + demo page

```bash
./scripts/seed-local.sh            # defaults to rodrigo@rodrigomompo.com
# ./scripts/seed-local.sh you@example.com   # or pass your own email
```

This creates a confirmed auth user and a **demo landing page with 4 sections**.
The email is one of the app's bootstrap-admin addresses, so creating its first
page auto-grants the `admin` role (see
`supabase/migrations/20260602000000_admin_role_layer.sql`). The script is
idempotent — re-running it is safe.

> Using a non-bootstrap email? You'll sign in fine but won't be an admin. Grant
> it manually in Studio: `insert into user_roles (user_id, role) values
> ('<auth-user-id>', 'admin');`

## 5. Run the app

The editor persists through the real-time collaboration server (the Y.Doc store is the only
editor store), so start it first, in its own terminal:

```bash
npm run dev:collab:local   # loads .env; port 1234, allows the origin http://localhost:8080
```

Then the web server, in a second terminal:

```bash
npm run dev:local
```

Open **http://localhost:8080**. Without `dev:collab:local` the editor loads but "unsaved changes"
never clear and nothing is written. Override `COLLAB_PORT` / `COLLAB_ALLOWED_ORIGINS` in the shell if you
serve the app from another port.

## 6. Sign in (magic link)

The app uses magic-link auth. Locally, emails aren't sent — they're captured by
Mailpit.

1. Go to **http://localhost:8080/signin** and enter your seeded email.
2. Open **Mailpit at http://127.0.0.1:54324** and click the magic link in the
   newest message.
3. You land in the editor on the seeded demo page.

## Optional: publish/export worker

The editor, auth, and page save/load all work with just the web server above.
The **publish/export pipeline** runs in a separate worker process (pg-boss queue
over Postgres). To exercise it locally, open a second terminal:

```bash
npm run dev:worker
```

It needs `DATABASE_URL`, which `setup:local` already wrote into `.env` (local
default `postgresql://postgres:postgres@127.0.0.1:54322/postgres`). The actual
GitHub push and Cloudflare R2 media steps need extra secrets (`GITHUB_APP_*`,
`R2_*`) and are **not** required for editor/auth/page work — see
[publish-export-pipeline.md](publish-export-pipeline.md).

### End-to-end publish with a local mock of R2 + GitHub

To exercise the **whole** pipeline (web → `export_jobs` → pg-boss → worker →
generate-export → push-to-github) without any cloud credentials, set
`EXPORT_LOCAL_DIR`. When set, the worker **mocks both sinks on the filesystem**:
the generated site is written to `<dir>/<jobId>/site/` (instead of R2) and the
"GitHub push" is written to `<dir>/<jobId>/github/<repo>/` (instead of the GitHub
API). Convenience script:

```bash
npm run dev:worker:local     # loads .env, defaults EXPORT_LOCAL_DIR=./local-exports
```

Then trigger an export for a page you own. The **Publish** button saves first, so
if local save is unavailable, POST directly (the seeded demo page works). For a
mock GitHub push, first set `local-mock-repo` as that page's repository in the
admin Advanced panel. Omit `targetRepo` to generate the site without a push:

```bash
# From the browser console while signed in (uses your session):
await fetch("/api/v1/exports", {
  method: "POST",
  headers: { "Content-Type": "application/json",
             Authorization: `Bearer ${(await window.supabase?.auth.getSession()).data.session.access_token}` },
  body: JSON.stringify({ pageId: "<PAGE_ID>", targetRepo: "local-mock-repo" }),
}).then(r => r.json())
```

Inspect the result under `./local-exports/<jobId>/` (`site/index.html`,
`site/public/sitemap.xml`, and `github/local-mock-repo/…`). The repository name
must match the admin-protected `pages_v2.github_repo_name` column even in local
mode; legacy settings JSONB is not an authorization source. No real repo is
touched when the local sink is enabled. `local-exports/` is git-ignored.

## Database security regression tests

Run `npm run test:db:security` to apply every migration and exercise SQL role
permissions, whole-save rollback, and a real concurrent cross-page section
conflict. The runner creates a disposable PostgreSQL cluster using installed
server binaries, or an isolated `postgres:17` Docker container when those binaries
are unavailable. Start Docker first when using that fallback. It ignores
`DATABASE_URL`, publishes no TCP ports, and removes its own test cluster afterward;
it never resets the local Supabase stack. The fixture supplies only Supabase's
platform roles, explicit default grants, `auth.users`, and `auth.uid()`; application
tables, policies, triggers, and RPCs all come from the actual migrations.

## API authorization during local testing

- Hosted form submissions require UUID `pageId` and `sectionId` identifying a
  visible form on a published page. Recipient, subject, title, and field labels
  come from the **base stored form configuration**. Submitted metadata is ignored;
  translated content remains display content in this hosted path. Exported sites
  keep their separate build-time recipient allowlist, including translated recipients.
- Media deletion requires an admin session. Upload signing mints a new UUID-prefixed
  key, so requesting an existing filename cannot obtain a PUT for that object.
  The signed URL can still be reused for its own new key until it expires; this
  change does not establish ownership for foreign-prefix uploads or encoder jobs.
- Export creation and worker execution both check the protected repository column.
  Administrators must approve any legacy repository that exists only in settings
  JSONB before it can be used as an export destination.

## Useful commands

| Command | Purpose |
| --- | --- |
| `npm run setup:local` | One-command bootstrap: start stack + write `.env` + seed (idempotent) |
| `supabase status` | Print local URLs + keys |
| `supabase stop` | Stop the stack (data volumes persist) |
| `supabase db reset` | Wipe + re-run all migrations — then re-seed with `npm run setup:local` |
| `./scripts/seed-local.sh` | (Re)seed the admin user + demo page |
| `npm run dev:collab:local` | Run the collaboration server (editor write path) with `.env` loaded |
| `npm run dev:local` | Run the web server with `.env` loaded |
| `npm run dev:stats:local` | Run the visitor statistics service (published sites' page-view beacon) on :8090 with `.env` loaded; point the worker's `VISIT_STATS_URL` at `http://localhost:8090/hit` |
| `npm run dev:worker` | Run the export/publish worker (needs `DATABASE_URL`) |

## Notes

- `.env` is git-ignored; never commit real keys.
- Migration filenames must have **unique** timestamp prefixes — two files
  sharing a timestamp make `supabase start` fail with a duplicate-key error.
