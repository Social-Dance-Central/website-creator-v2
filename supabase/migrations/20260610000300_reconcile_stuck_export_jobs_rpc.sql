-- ─────────────────────────────────────────────────────────────────────────────
-- Stuck export-job reconciler
--
-- Even with atomic claims (1.1), re-throw/retries (1.2) and hardened status
-- writes (1.3), a job can still strand non-terminal if the worker dies between
-- the claim and any terminal write, or if pg-boss loses a job. Those rows would
-- spin "publishing" forever.
--
-- reconcile_stuck_export_jobs fails any row that has made no progress
-- (updated_at older than p_timeout_minutes) and is in a non-terminal state:
--   - queued / generating / pushing — claimed or waiting, but gone quiet;
--   - generated WITH a target_repo — generation succeeded but the push-to-github
--     hand-off never completed (the "generated + target-repo + no push" wedge).
--     (generated WITHOUT a target_repo is a terminal success and is left alone.)
--
-- Intended to run on a schedule (pg-boss). SECURITY DEFINER + service-role only.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.reconcile_stuck_export_jobs(
  p_timeout_minutes integer DEFAULT 15
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  affected integer;
BEGIN
  WITH stuck AS (
    UPDATE export_jobs
    SET status        = 'failed',
        -- `status` on the RHS is the OLD value (what the job was stuck in).
        error_message = COALESCE(
          error_message,
          format('Job stuck in "%s" with no progress for over %s minute(s)', status, p_timeout_minutes)
        ),
        completed_at  = now(),
        updated_at    = now()
    WHERE updated_at < now() - make_interval(mins => p_timeout_minutes)
      AND (
        status IN ('queued', 'generating', 'pushing')
        OR (status = 'generated' AND target_repo IS NOT NULL)
      )
    RETURNING 1
  )
  SELECT count(*) INTO affected FROM stuck;

  RETURN affected;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_stuck_export_jobs(integer) FROM anon, authenticated;
