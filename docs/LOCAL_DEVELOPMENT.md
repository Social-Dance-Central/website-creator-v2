# Local Development (with a local Supabase)

Run the whole editor on your machine — no remote Supabase project required.
The app boots against a **local Supabase stack** (Postgres + Auth + Storage in
Docker), seeded with an admin user and a demo page so you can test end-to-end.

## Prerequisites

- **Docker** (running) — Supabase local runs in containers.
- **Supabase CLI** — `brew install supabase/tap/supabase` (or see the
  [docs](https://supabase.com/docs/guides/local-development)).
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

## 4. Seed an admin user + demo page

```bash
./scripts/seed-local.sh            # defaults to rodrigo@cside.dev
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

```bash
npm run dev:local
```

Open **http://localhost:8080**.

## 6. Sign in (magic link)

The app uses magic-link auth. Locally, emails aren't sent — they're captured by
Mailpit.

1. Go to **http://localhost:8080/signin** and enter your seeded email.
2. Open **Mailpit at http://127.0.0.1:54324** and click the magic link in the
   newest message.
3. You land in the editor on the seeded demo page.

## Useful commands

| Command | Purpose |
| --- | --- |
| `supabase status` | Print local URLs + keys |
| `supabase stop` | Stop the stack (data volumes persist) |
| `supabase db reset` | Wipe + re-run all migrations (then re-seed) |
| `./scripts/seed-local.sh` | (Re)seed the admin user + demo page |
| `npm run dev:local` | Run the web server with `.env` loaded |

## Notes

- `.env` is git-ignored; never commit real keys.
- Migration filenames must have **unique** timestamp prefixes — two files
  sharing a timestamp make `supabase start` fail with a duplicate-key error.
