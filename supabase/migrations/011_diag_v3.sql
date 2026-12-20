-- LAAS 011 — DIAGNOSTIC v3 (function is dropped by 012)
-- Why does count_leads_in_bounds time out on large viewports?
-- Captures plans/timings for the world + big bbox, with and without the
-- category predicate, plus the candidate fixes. Aggregate counts/plans ONLY.
CREATE OR REPLACE FUNCTION public.laas_diag()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '120s'
AS $$
DECLARE
  out   jsonb := '{}'::jsonb;
  t     timestamptz;
  plan  text;
  r     record;

  -- world + regional envelopes (lng/lat order for ST_MakeEnvelope)
  world constant text := 'ST_MakeEnvelope(-180, -85, 180, 85, 4326)';
  big   constant text := 'ST_MakeEnvelope(60, 20, 80, 40, 4326)';
BEGIN
  ---------------------------------------------------------------- helpers
  -- time + plan a query string
  ----------------------------------------------------------------

  ---------------------------------------------------------------- 1. plain bbox counts
  t := clock_timestamp();
  PERFORM count(*) FROM public.leads l
   WHERE l.geom IS NOT NULL AND l.geom && ST_MakeEnvelope(-180, -85, 180, 85, 4326);
  out := out || jsonb_build_object('t_world_bbox_only', round(extract(epoch FROM clock_timestamp()-t)*1000));

  t := clock_timestamp();
  PERFORM count(*) FROM public.leads l
   WHERE l.geom IS NOT NULL AND l.geom && ST_MakeEnvelope(60, 20, 80, 40, 4326);
  out := out || jsonb_build_object('t_big_bbox_only', round(extract(epoch FROM clock_timestamp()-t)*1000));

  ---------------------------------------------------------------- 2. with category predicate (as the RPC writes it)
  t := clock_timestamp();
  PERFORM count(*) FROM public.leads l
   WHERE l.geom IS NOT NULL
     AND l.geom && ST_MakeEnvelope(-180, -85, 180, 85, 4326)
     AND (btrim('All Categories') = ''
          OR btrim('All Categories') = 'All Categories'
          OR l.standard_category = 'All Categories'
          OR l.main_category     = 'All Categories');
  out := out || jsonb_build_object('t_world_bbox_category', round(extract(epoch FROM clock_timestamp()-t)*1000));

  t := clock_timestamp();
  PERFORM count(*) FROM public.leads l
   WHERE l.geom IS NOT NULL
     AND l.geom && ST_MakeEnvelope(60, 20, 80, 40, 4326)
     AND (btrim('All Categories') = ''
          OR btrim('All Categories') = 'All Categories'
          OR l.standard_category = 'All Categories'
          OR l.main_category     = 'All Categories');
  out := out || jsonb_build_object('t_big_bbox_category', round(extract(epoch FROM clock_timestamp()-t)*1000));

  ---------------------------------------------------------------- 3. with a REAL category (index path)
  t := clock_timestamp();
  PERFORM count(*) FROM public.leads l
   WHERE l.geom IS NOT NULL
     AND l.geom && ST_MakeEnvelope(60, 20, 80, 40, 4326)
     AND (l.standard_category = 'Dentist' OR l.main_category = 'Dentist');
  out := out || jsonb_build_object('t_big_bbox_dentist', round(extract(epoch FROM clock_timestamp()-t)*1000));

  ---------------------------------------------------------------- 4. candidate: bbox only, no IS NOT NULL
  t := clock_timestamp();
  PERFORM count(*) FROM public.leads l WHERE l.geom && ST_MakeEnvelope(-180, -85, 180, 85, 4326);
  out := out || jsonb_build_object('t_world_no_isnotnull', round(extract(epoch FROM clock_timestamp()-t)*1000));

  ---------------------------------------------------------------- 5. candidate: estimate via reltuples
  out := out || jsonb_build_object(
    'reltuples', (SELECT reltuples::bigint FROM pg_class WHERE oid = 'public.leads'::regclass),
    'geom_notnull_est', (SELECT pg_stats.n_distinct FROM pg_stats
                          WHERE schemaname='public' AND tablename='leads' AND attname='geom')
  );

  ---------------------------------------------------------------- 6. plans
  plan := '';
  FOR r IN EXECUTE 'EXPLAIN (ANALYZE, BUFFERS) SELECT count(*) FROM public.leads l WHERE l.geom IS NOT NULL AND l.geom && ' || world LOOP
    plan := plan || r."QUERY PLAN" || E'\n';
  END LOOP;
  out := out || jsonb_build_object('plan_world_bbox_only', plan);

  plan := '';
  FOR r IN EXECUTE 'EXPLAIN (ANALYZE, BUFFERS) SELECT count(*) FROM public.leads l WHERE l.geom IS NOT NULL AND l.geom && ' || world
       || $q$ AND (btrim('All Categories') = '' OR btrim('All Categories') = 'All Categories' OR l.standard_category = 'All Categories' OR l.main_category = 'All Categories')$q$ LOOP
    plan := plan || r."QUERY PLAN" || E'\n';
  END LOOP;
  out := out || jsonb_build_object('plan_world_bbox_category', plan);

  plan := '';
  FOR r IN EXECUTE 'EXPLAIN (ANALYZE, BUFFERS) SELECT count(*) FROM public.leads l WHERE l.geom IS NOT NULL AND l.geom && ' || big LOOP
    plan := plan || r."QUERY PLAN" || E'\n';
  END LOOP;
  out := out || jsonb_build_object('plan_big_bbox_only', plan);

  plan := '';
  FOR r IN EXECUTE 'EXPLAIN (ANALYZE, BUFFERS) SELECT count(*) FROM public.leads l WHERE l.geom IS NOT NULL AND l.geom && ' || big
       || $q$ AND (btrim('All Categories') = '' OR btrim('All Categories') = 'All Categories' OR l.standard_category = 'All Categories' OR l.main_category = 'All Categories')$q$ LOOP
    plan := plan || r."QUERY PLAN" || E'\n';
  END LOOP;
  out := out || jsonb_build_object('plan_big_bbox_category', plan);

  ---------------------------------------------------------------- 7. table shape
  out := out || jsonb_build_object(
    'relpages', (SELECT relpages FROM pg_class WHERE oid = 'public.leads'::regclass),
    'avg_row_bytes', (SELECT pg_total_relation_size('public.leads') / NULLIF(reltuples,0)::bigint
                        FROM pg_class WHERE oid = 'public.leads'::regclass)
  );

  RETURN out;
END;
$$;

REVOKE ALL ON FUNCTION public.laas_diag() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.laas_diag() TO anon, authenticated;
