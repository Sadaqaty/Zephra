-- LAAS 008 — DIAGNOSTIC FUNCTION (dropped by 009)
-- Captures timings/plans BEFORE an ANALYZE, runs ANALYZE, then captures again,
-- so we can see whether stale statistics are the cause. Returns everything as
-- jsonb so it can be read back over PostgREST. Aggregate counts/plans ONLY —
-- no PII — and it is dropped by 009.
CREATE OR REPLACE FUNCTION public.laas_diag()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '120s'
AS $$
DECLARE
  out    jsonb := '{}'::jsonb;
  before jsonb := '{}'::jsonb;
  after  jsonb := '{}'::jsonb;
  t      timestamptz;
  ts     timestamptz;
  plan   text;
  r      record;
BEGIN
  ---------------------------------------------------------------- helpers
  -- Runs the four measurements and stores them under `label`.
  ----------------------------------------------------------------
  -- (inlined below for clarity)

  ---------------------------------------------------------------- BEFORE
  before := jsonb_build_object(
    'reltuples', (SELECT reltuples::bigint FROM pg_class WHERE oid = 'public.leads'::regclass),
    'relpages',  (SELECT relpages::bigint     FROM pg_class WHERE oid = 'public.leads'::regclass),
    'n_live_tup',(SELECT n_live_tup FROM pg_stat_user_tables WHERE relname = 'leads'),
    'n_dead_tup',(SELECT n_dead_tup FROM pg_stat_user_tables WHERE relname = 'leads'),
    'seq_scan',  (SELECT seq_scan  FROM pg_stat_user_tables WHERE relname = 'leads'),
    'idx_scan',  (SELECT idx_scan  FROM pg_stat_user_tables WHERE relname = 'leads'),
    'last_analyze',     (SELECT last_analyze     FROM pg_stat_user_tables WHERE relname = 'leads'),
    'last_autoanalyze', (SELECT last_autoanalyze FROM pg_stat_user_tables WHERE relname = 'leads')
  );

  t := clock_timestamp();
  PERFORM count(*) FROM public.leads;
  before := before || jsonb_build_object('t_count_all', round(extract(epoch FROM clock_timestamp()-t)*1000));

  t := clock_timestamp();
  PERFORM max(enriched_at) FROM public.leads;
  before := before || jsonb_build_object('t_max_enriched', round(extract(epoch FROM clock_timestamp()-t)*1000));

  t := clock_timestamp();
  PERFORM count(*) FROM public.leads WHERE geom IS NOT NULL;
  before := before || jsonb_build_object('t_count_geom_notnull', round(extract(epoch FROM clock_timestamp()-t)*1000));

  t := clock_timestamp();
  PERFORM count(*) FROM public.leads l
   WHERE l.geom IS NOT NULL AND l.geom && ST_MakeEnvelope(60, 20, 80, 40, 4326);
  before := before || jsonb_build_object('t_count_big_bbox', round(extract(epoch FROM clock_timestamp()-t)*1000));

  t := clock_timestamp();
  PERFORM count(*) FROM public.leads l
   WHERE l.geom IS NOT NULL AND l.geom && ST_MakeEnvelope(28.9, 41.0, 29.0, 41.1, 4326);
  before := before || jsonb_build_object('t_count_tiny_bbox', round(extract(epoch FROM clock_timestamp()-t)*1000));

  plan := '';
  FOR r IN EXECUTE $q$EXPLAIN (ANALYZE, BUFFERS) SELECT count(*) FROM public.leads WHERE geom IS NOT NULL$q$ LOOP
    plan := plan || r."QUERY PLAN" || E'\n';
  END LOOP;
  before := before || jsonb_build_object('plan_geom_notnull', plan);

  plan := '';
  FOR r IN EXECUTE $q$EXPLAIN (ANALYZE, BUFFERS) SELECT max(enriched_at) FROM public.leads$q$ LOOP
    plan := plan || r."QUERY PLAN" || E'\n';
  END LOOP;
  before := before || jsonb_build_object('plan_max_enriched', plan);

  ---------------------------------------------------------------- FIX
  ANALYZE public.leads;
  CREATE INDEX IF NOT EXISTS idx_leads_enriched_at ON public.leads (enriched_at DESC);

  ---------------------------------------------------------------- AFTER
  t := clock_timestamp();
  PERFORM count(*) FROM public.leads;
  after := after || jsonb_build_object('t_count_all', round(extract(epoch FROM clock_timestamp()-t)*1000));

  t := clock_timestamp();
  PERFORM max(enriched_at) FROM public.leads;
  after := after || jsonb_build_object('t_max_enriched', round(extract(epoch FROM clock_timestamp()-t)*1000));

  t := clock_timestamp();
  PERFORM count(*) FROM public.leads WHERE geom IS NOT NULL;
  after := after || jsonb_build_object('t_count_geom_notnull', round(extract(epoch FROM clock_timestamp()-t)*1000));

  t := clock_timestamp();
  PERFORM count(*) FROM public.leads l
   WHERE l.geom IS NOT NULL AND l.geom && ST_MakeEnvelope(60, 20, 80, 40, 4326);
  after := after || jsonb_build_object('t_count_big_bbox', round(extract(epoch FROM clock_timestamp()-t)*1000));

  t := clock_timestamp();
  PERFORM count(*) FROM public.leads l
   WHERE l.geom IS NOT NULL AND l.geom && ST_MakeEnvelope(28.9, 41.0, 29.0, 41.1, 4326);
  after := after || jsonb_build_object('t_count_tiny_bbox', round(extract(epoch FROM clock_timestamp()-t)*1000));

  plan := '';
  FOR r IN EXECUTE $q$EXPLAIN (ANALYZE, BUFFERS) SELECT count(*) FROM public.leads WHERE geom IS NOT NULL$q$ LOOP
    plan := plan || r."QUERY PLAN" || E'\n';
  END LOOP;
  after := after || jsonb_build_object('plan_geom_notnull', plan);

  plan := '';
  FOR r IN EXECUTE $q$EXPLAIN (ANALYZE, BUFFERS) SELECT count(*) FROM public.leads l WHERE l.geom IS NOT NULL AND l.geom && ST_MakeEnvelope(60, 20, 80, 40, 4326)$q$ LOOP
    plan := plan || r."QUERY PLAN" || E'\n';
  END LOOP;
  after := after || jsonb_build_object('plan_big_bbox', plan);

  plan := '';
  FOR r IN EXECUTE $q$EXPLAIN (ANALYZE, BUFFERS) SELECT max(enriched_at) FROM public.leads$q$ LOOP
    plan := plan || r."QUERY PLAN" || E'\n';
  END LOOP;
  after := after || jsonb_build_object('plan_max_enriched', plan);

  RETURN jsonb_build_object('before', before, 'after', after);
END;
$$;

REVOKE ALL ON FUNCTION public.laas_diag() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.laas_diag() TO anon, authenticated;
