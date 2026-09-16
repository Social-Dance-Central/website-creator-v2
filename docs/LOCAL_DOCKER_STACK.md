# Local Docker stack — full pipeline in containers

Run the **whole pipeline** — web editor + collaboration service + export/publish worker + local Supabase —
on your machine with one command, so save/publish can be tested end-to-end. The
new **Yjs (CRDT) editor store is ON** in this stack.

Unlike `npm run dev:local` (which runs the Node servers on the host), this stack
builds the production image from the root `Dockerfile` and runs the web + collab + worker
as containers wired to the Supabase CLI stack. Publish/export runs **offline**:
generated sites are written to `./.local-exports` instead of Cloudflare R2 / GitHub.

## Prerequisites

- **Docker Desktop** running.
- **Supabase CLI** (`brew install supabase/tap/supabase`).
- Node + npm (to run the wrapper scripts).

## Bring it up

```bash
npm run stack:up            # or: npm run stack:up -- you@example.com  (admin email)
```

This is idempotent and non-interactive. It:

1. Brings up local Supabase and seeds an **admin user + kitchen-sink demo page**
   (`npm run setup:local`).
2. Reads the live local keys from `supabase status`.
3. Builds the image (`sdc-app:local`) and starts `web` + `collab` + `worker`
   (`docker compose up --build -d`). The worker and collab service **reuse** the web image.
4. Waits for the web container to become healthy; Compose separately health-checks collaboration.

When it finishes:

- **Editor:** http://localhost:8095/dev/editor
- **Collaboration websocket:** ws://localhost:1234
- **Sign in:** http://localhost:8095/sign-in
- **Exports:** `./.local-exports` (publish output lands here)

## Log in (magic-link via Mailpit)

Local Supabase does not send real email — it captures it in **Mailpit/Inbucket**
(usually http://127.0.0.1:54324; `stack:up` prints the exact URL from
`supabase status`).

1. Go to http://localhost:8095/sign-in and request a magic link for the admin email.
2. Open Mailpit, open the newest message, click the magic link.
3. Supabase must allow the redirect back to `http://localhost:8095` — this is
   pre-added to `supabase/config.toml` → `[auth].additional_redirect_urls`. If you
   change that file, restart Supabase (`supabase stop && supabase start`).

## The Yjs editor flag

`VITE_YJS_EDITOR=true` and `VITE_COLLAB_URL=ws://localhost:1234` are passed as
**build ARGs** in `docker-compose.yml`, so they
is baked into the client bundle (`src/lib/editor/yjs/flag.ts` reads
`import.meta.env.VITE_YJS_EDITOR`). The editor store therefore uses the Y.Doc-backed
path in this stack.

**To turn it OFF:** edit the `web.build.args.VITE_YJS_EDITOR` value in
`docker-compose.yml` (set to `"false"` or remove it) and re-run `npm run stack:up`.
A normal production build leaves the ARG empty, so the flag defaults OFF there.

## The networking gotcha (why two URLs)

`VITE_SUPABASE_URL` is used in two places with **different** reachability needs:

- The **browser bundle** (baked at build) must hit the host loopback →
  build ARG `http://127.0.0.1:54321`.
- The **Node server** (reads `process.env` at runtime inside the container) must
  hit the host → runtime env `http://host.docker.internal:54321`.

`docker-compose.yml` sets both: the ARG for the build, the env for the runtime.
`DATABASE_URL` likewise targets `host.docker.internal:54322`, and all services
declare `extra_hosts: host.docker.internal:host-gateway`.

## Tear down

```bash
npm run stack:down          # stops web + collab + worker; leaves Supabase running
npm run stack:down -- --all # also stops the Supabase stack
```

## Troubleshooting

- **Web unhealthy / can't reach Supabase:** confirm Supabase is up
  (`supabase status`) and that `docker compose logs web` doesn't show a connection
  error to `host.docker.internal`. On Docker Desktop for Mac the `host-gateway`
  mapping is automatic.
- **Server env error on boot:** `SUPABASE_SERVICE_ROLE_KEY` is required. `stack:up`
  exports it from `supabase status`; re-run after Supabase is healthy.
- **Editor remains on Loading:** inspect `docker compose logs collab`; the client now
  times out with a Retry surface instead of waiting indefinitely.
- **Stale keys:** local Supabase keys are stable across restarts, but if you
  `supabase stop`/`start`, just re-run `npm run stack:up`.

## Gotcha: one local Supabase is shared across all worktrees

`supabase start` runs a SINGLE local stack per host (project_id `supabase`), so every
worktree that connects to it shares the same Postgres and the same pg-boss job queue.
If another worktree is running a worker (`npm run dev:worker` / its own container), it
can grab THIS stack's publish/export jobs — the generated site then lands in that
worktree's `local-exports/`, not here. When testing publish through this stack, make
sure no other worktree's worker is running (check: `ps aux | grep dev:worker`).

## Auth note

`supabase/config.toml` sets `[auth] site_url = "http://localhost:8095"` so magic links
redirect to this stack. If you change auth config, run `npm run stack:restart-supabase`
and request a fresh link. Local emails never leave the machine — read them in Mailpit.
