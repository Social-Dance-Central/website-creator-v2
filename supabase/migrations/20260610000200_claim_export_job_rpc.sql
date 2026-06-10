-- ─────────────────────────────────────────────────────────────────────────────
-- Atomic export-job claim
--
-- The worker handlers (generate-export, push-to-github) previously set the job
-- status unconditionally at the top of the handler. With pg-boss at-least-once
-- delivery and (once retries fire) re-runs, that allowed a job to be processed
-- twice — and the started_at / completed_at columns were never written at all.
--
-- claim_export_job performs the transition atomically: it flips status to p_to
-- only if the row is currently in one of p_from, stamping started_at on the
-- first claim. The single UPDATE … WHERE status = ANY(...) is row-locked, so
-- concurrent deliveries serialize: exactly one caller sees a matching row and
-- claims it; the rest get FALSE and skip (idempotent).
--
-- SECURITY DEFINER + service-role-only: export_jobs has no RLS policy granting
-- write to anon/authenticated, and the worker calls this with the service-role
-- key. Revoke from anon/authenticated so it can't be invoked from the client.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.claim_export_job(
  p_job_id uuid,
  p_from export_status[],
  p_to export_status
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  claimed boolean;
BEGIN
  UPDATE export_jobs
  SET status     = p_to,
      started_at = COALESCE(started_at, now()),
      updated_at = now()
  WHERE id = p_job_id
    AND status = ANY(p_from)
  RETURNING true INTO claimed;

  RETURN COALESCE(claimed, false);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_export_job(uuid, export_status[], export_status) FROM anon, authenticated;
