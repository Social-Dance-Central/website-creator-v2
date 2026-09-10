-- Hold an uncommitted section on page B until the page A save reaches its
-- conflicting INSERT. Observe PostgreSQL's actual lock wait, not a timed guess.
SET application_name = 'sdc-security-collision-writer';
SET statement_timeout = '15s';
CREATE TABLE test_support.collision_observed (observed boolean NOT NULL);
BEGIN;
INSERT INTO public.sections(id, page_id, type, label)
VALUES ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', 'about', 'Concurrent B original');
DO $$
DECLARE deadline timestamptz := clock_timestamp() + interval '10 seconds';
BEGIN
  LOOP
    PERFORM pg_stat_clear_snapshot();
    IF EXISTS (
      SELECT 1 FROM pg_stat_activity
      WHERE application_name = 'sdc-security-collision-reader'
        AND wait_event_type = 'Lock'
    ) THEN
      INSERT INTO test_support.collision_observed VALUES (true);
      EXIT;
    END IF;
    IF clock_timestamp() > deadline THEN
      RAISE EXCEPTION 'Conflicting save never waited on the foreign insert';
    END IF;
    PERFORM pg_sleep(0.02);
  END LOOP;
END;
$$;
COMMIT;
