-- Pin a server-side statement_timeout on the full-page assembly functions so the
-- DB and the export worker's client-side AbortSignal budget are aligned.
--
-- Background (Sentry 150140134): publishing a large media-heavy / bilingual site
-- (page b5edcff1-b3f8-401e-b0fa-6936481da50f, repo sdc-danceforcharityfestival.com)
-- had get_full_page_service (→ _build_full_page) exceed the worker's 30s client
-- abort. supabase-js surfaced the abort as a plain (retryable) Error, so pg-boss
-- burned all 3 retries and dead-lettered the job ("Background job exhausted
-- retries", Sentry 147754974). The worker's assembly-call budget is being raised
-- to 120s (server/worker/jobs/generate-export.ts → PAGE_ASSEMBLY_TIMEOUT_MS).
--
-- Pin the DB a few seconds UNDER that client budget so a genuinely runaway
-- assembly returns a clean statement-timeout error (SQLSTATE 57014) instead of the
-- client hanging to its own deadline, and so it can never hold a session-pooler
-- connection open indefinitely. Function-scoped (proconfig) so only these reads
-- are affected, not the service_role globally. All three delegate to
-- _build_full_page; keep them consistent regardless of entry point.
--
-- NOTE: applied manually to prod (repo convention for RPC / function changes).

ALTER FUNCTION public._build_full_page(uuid)      SET statement_timeout = '110s';
ALTER FUNCTION public.get_full_page_service(uuid) SET statement_timeout = '110s';
ALTER FUNCTION public.get_full_page(uuid)         SET statement_timeout = '110s';
