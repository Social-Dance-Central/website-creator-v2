# ADR: Export Pipeline Architecture — Two-Service Split

## Status: Accepted

## Context

A single Node/Express service doing both web traffic and heavy export generation (static site bundling + GitHub push) has two failure modes:

1. **V8 memory bloat**: After generating a gallery-heavy export, V8 keeps reserved pages mapped (observed: heap 27 MB, RSS 2.5 GB). GC doesn't release them — only process restart does. Any "restart on high RSS" trick kills unrelated in-flight traffic.

2. **Instance affinity**: Two-step flows where step 1 returns an ID and step 2 needs the cached artifacts force sticky routing to one instance. Blocks horizontal scaling. If the cache lives on ephemeral disk (e.g. `/tmp`), crash recovery is illusory on platforms that wipe disk on restart.

## Decision

**Two services from day one:**

- **`web`** — user-facing API, auth, static serving, light endpoints (presigned upload URLs). Never runs heavy export work. Stays memory-flat. Form submission is handled by the exported page's own Express server, not the central web service.
- **`worker`** — pulls export jobs off a queue, runs generation + external push (GitHub, S3, etc.), updates job state. Horizontally scalable; one replica can restart without affecting other users.

**Three durable primitives:**

1. **Job queue** — `pg-boss` on Postgres (reuse the app DB). Gives retries, visibility timeouts, transactional claims, `SELECT FOR UPDATE SKIP LOCKED` for free. Avoids adding Redis.
2. **Job state table** — `export_jobs(id, user_id, status, input jsonb, result jsonb, error, timestamps)` with RLS by `user_id`. Status enum: `queued -> generating -> generated -> pushing -> done | failed`. This is the source of truth the client polls.
3. **Artifact cache** — S3-compatible object store (Cloudflare R2) under an `exports/{jobId}/` prefix with a **lifecycle rule** (expire after 1 day). No disk, no local manifest files. Works across worker replicas. Worker streams media to object store during generation; push step streams back out per-blob to keep peak RAM low.

## Client Flow

- `POST /api/v1/exports` -> creates job row, enqueues, returns `{ jobId }` immediately.
- `GET /api/v1/exports/:id` -> status + result. Browser polls every 2s, up to ~10 min.
- No long-lived HTTP requests, no request-level timeouts driving UX.

## Key Principles

- **Never run generation in the web process.** Even if the first version seems "small enough" — memory behavior on Linux/V8 makes this a ratchet.
- **Don't trust ephemeral disk as durable state.** If it must survive a restart, it goes to object storage or the DB.
- **Job ID = public handle for async work.** Every long operation gets a row in the jobs table with status transitions. The queue (pg-boss) is separate from the state; the queue tells workers *what to do next*, the table tells users *what's happening now*.
- **Stream, don't buffer.** Large artifacts (media, generated files) flow from source -> object store -> GitHub blobs one at a time. Never materialize a full export in RAM.
- **Lifecycle rules for caches.** Anything written to object storage as a cache gets a bucket lifecycle rule (1-7 days). No cleanup code, no leaked storage.
- **Service-role credentials on the worker only.** The web service uses user JWTs; the worker uses a privileged Supabase/DB key to read/write jobs across users. Do not share that key with web.

## What NOT to Do

- Don't use `process.exit()` as a memory-management strategy.
- Don't cache artifacts in an in-memory `Map` or on `/tmp` if horizontal scaling is even a remote possibility.
- Don't chain two synchronous HTTP steps where step 2 depends on step 1's server-side cache — that's the sticky-session trap.
- Don't reach for Redis or BullMQ if Postgres is already in the stack; pg-boss covers 99% of app-level queueing needs.

## Stack Summary

- **Queue**: pg-boss (Postgres-backed)
- **Job state**: Postgres table with RLS
- **Artifact cache**: S3-compatible (R2/S3/minio) with lifecycle rules
- **Web <-> Worker**: no direct link; they communicate only through Postgres (job table + pg-boss queue) and the object store
- **Deploy**: same repo, two services, different start commands

## Consequences

- Adds operational complexity (two Railway services instead of one)
- Requires `DATABASE_URL` for pg-boss (direct Postgres connection, not just Supabase client)
- Export UX changes from synchronous to polling-based (minor UX change, major reliability improvement)
- Worker can be scaled independently of web traffic
- Worker restarts are safe — no in-flight HTTP requests to lose
