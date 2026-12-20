-- ==============================================================================
-- LAAS 005 (OPTIONAL) — SAFETY-NET CRON FOR TERRITORY ALERTS
--
-- `ingest-leads` already emails alerts immediately after a batch lands. This
-- schedule is a backstop so an alert can never get stuck 'pending' if a send
-- fails or leads are inserted some other way.
--
-- ⚠️ STEP 1: Run this once to store your secrets (SQL Editor works fine):
--
--     SELECT set_config('laas.ingest_secret', 'YOUR_INGEST_SECRET', false);
--     SELECT set_config('laas.service_role_key', 'YOUR_SERVICE_ROLE_KEY', false);
--
--     (Use `false` for is_local so the values persist for the session only —
--      never write the service_role key into a table or a migration file.)
--
-- ⚠️ STEP 2: Run the rest of this file.
--
-- Everything is wrapped in exception handlers so it will never break your
-- database if pg_cron / pg_net are unavailable.
-- ==============================================================================

DO $$
DECLARE
  v_url     text := 'https://dgaceqexrazvnmcmazio.supabase.co';
  v_secret  text := current_setting('laas.ingest_secret', true);
  v_service text := current_setting('laas.service_role_key', true);
  v_sql     text;
BEGIN
  BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron unavailable: %', SQLERRM;
  END;

  BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_net;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_net unavailable: %', SQLERRM;
  END;

  IF v_secret IS NULL OR v_secret = '' OR v_service IS NULL OR v_service = '' THEN
    RAISE NOTICE 'SKIPPED: run STEP 1 first (set laas.ingest_secret and laas.service_role_key).';
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    RAISE NOTICE 'SKIPPED: pg_cron and pg_net are required for scheduled alerts.';
    RETURN;
  END IF;

  -- Remove any previous version of this job.
  FOR v_sql IN
    SELECT format('SELECT cron.unschedule(%L);', jobid::text)
    FROM cron.job
    WHERE jobname = 'laas-territory-alerts'
  LOOP
    EXECUTE v_sql;
  END LOOP;

  PERFORM cron.schedule(
    'laas-territory-alerts',
    '*/5 * * * *',
    format(
      'SELECT net.http_post(url := %L, headers := %L::jsonb, body := %L::jsonb);',
      v_url || '/functions/v1/send-territory-alerts',
      jsonb_build_object(
        'Content-Type',    'application/json',
        'Authorization',   'Bearer ' || v_service,
        'x-ingest-secret', v_secret
      )::text,
      jsonb_build_object('source', 'cron')::text
    )
  );

  RAISE NOTICE 'Scheduled laas-territory-alerts every 5 minutes.';
END $$;

-- Check it worked:
--   SELECT jobid, jobname, schedule FROM cron.job WHERE jobname = 'laas-territory-alerts';
