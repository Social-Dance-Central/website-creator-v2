-- Activate collaboration inside an uncommitted transaction, then hold the
-- pages_v2 row lock until the legacy writer is observed waiting on it. This
-- exercises the actual transition race rather than relying on a timed guess.
SET application_name = 'sdc-collab-activation-writer';
SET statement_timeout = '15s';
CREATE TABLE test_support.collab_activation_observed (
  page_version bigint NOT NULL,
  reader_waited boolean NOT NULL DEFAULT false
);
GRANT USAGE ON SCHEMA test_support TO authenticated, service_role;
GRANT SELECT ON test_support.collab_activation_observed TO authenticated, service_role;
INSERT INTO test_support.collab_activation_observed(page_version)
SELECT version FROM public.pages_v2
WHERE id = '20000000-0000-4000-8000-000000000001';

BEGIN;
SET LOCAL ROLE service_role;
SELECT public.activate_page_collaboration(
  '20000000-0000-4000-8000-000000000001',
  decode('010203', 'hex'),
  (SELECT page_version FROM test_support.collab_activation_observed),
  2,
  6
);
RESET ROLE;
DO $$
DECLARE deadline timestamptz := clock_timestamp() + interval '10 seconds';
BEGIN
  LOOP
    PERFORM pg_stat_clear_snapshot();
    IF EXISTS (
      SELECT 1 FROM pg_stat_activity
      WHERE application_name = 'sdc-collab-activation-reader'
        AND wait_event_type = 'Lock'
    ) THEN
      UPDATE test_support.collab_activation_observed SET reader_waited = true;
      EXIT;
    END IF;
    IF clock_timestamp() > deadline THEN
      RAISE EXCEPTION 'Legacy save never waited on collaboration activation';
    END IF;
    PERFORM pg_sleep(0.02);
  END LOOP;
END;
$$;
COMMIT;
