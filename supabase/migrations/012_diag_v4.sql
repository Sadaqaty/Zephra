-- LAAS 012 — DIAGNOSTIC v4 (dropped by 013)
-- EXPLAINs the two RPC bodies as PostgREST actually invokes them, and times
-- the candidate rewrites. Aggregate counts/plans ONLY — no PII.
CREATE OR REPLACE FUNCTION public.laas_diag()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '120s'
AS $$
DECLARE
  out    jsonb := '{}'::jsonb;
  t      timestamptz;
  plan   text;
  r      record;
  env_w  text := 'ST_MakeEnvelope(-180, -85, 180, 85, 4326)';
  env_e  text := 'ST_MakeEnvelope(-10, 35, 30, 60, 4326)';
  c1     text := '';
BEGIN
  ---------------------------------------------------------------- 1. plans as written
  plan := '';
  FOR r IN EXECUTE 'EXPLAIN (ANALYZE, BUFFERS) SELECT count(*) FROM public.leads l'
             || ' WHERE l.geom IS NOT NULL AND l.geom && ' || env_w LOOP
    plan := plan || r."QUERY PLAN" || E'\n';
  END LOOP;
  out := out || jsonb_build_object('plan_count_world', plan);

  plan := '';
  FOR r IN EXECUTE 'EXPLAIN (ANALYZE, BUFFERS) SELECT l.id FROM public.leads l'
             || ' WHERE l.geom IS NOT NULL AND l.geom && ' || env_w
             || ' AND (NULL::text IS NULL OR NULL::text = '''' OR l.standard_category = NULL::text OR l.main_category = NULL::text)'
             || ' ORDER BY l.id LIMIT 1500' LOOP
    plan := plan || r."QUERY PLAN" || E'\n';
  END LOOP;
  out := out || jsonb_build_object('plan_leads_world', plan);

  ---------------------------------------------------------------- 3. candidate A: count via EXPLAIN estimate
  t := clock_timestamp();
  FOR r IN EXECUTE 'EXPLAIN SELECT 1 FROM public.leads l WHERE l.geom IS NOT NULL AND l.geom && ' || env_w LOOP
    c1 := r."QUERY PLAN";
  END LOOP;
  out := out || jsonb_build_object('t_explain_estimate', round(extract(epoch FROM clock_timestamp()-t)*1000));

  ---------------------------------------------------------------- 4. candidate B: ordered fetch WITHOUT ORDER BY
  t := clock_timestamp();
  PERFORM count(*) FROM (
    SELECT l.id FROM public.leads l
     WHERE l.geom IS NOT NULL
       AND l.geom && ST_MakeEnvelope(-180, -85, 180, 85, 4326)
     LIMIT 1500
  ) x;
  out := out || jsonb_build_object('t_leads_no_orderby', round(extract(epoch FROM clock_timestamp()-t)*1000));

  ---------------------------------------------------------------- 4. candidate C: ordered fetch via id index, forced
  t := clock_timestamp();
  PERFORM count(*) FROM (
    SELECT id FROM public.leads
     WHERE geom IS NOT NULL AND geom && ST_MakeEnvelope(-180, -85, 180, 85, 4326)
     ORDER BY id LIMIT 1500
  ) x;
  out := out || jsonb_build_object('t_leads_orderby_subq', round(extract(epoch FROM clock_timestamp()-t)*1000));

  ---------------------------------------------------------------- 5. candidate D: count capped by LIMIT
  t := clock_timestamp();
  PERFORM count(*) FROM (
    SELECT 1 FROM public.leads l
     WHERE l.geom IS NOT NULL AND l.geom && ST_MakeEnvelope(-180, -85, 180, 85, 4326)
     LIMIT 3001
  ) x;
  out := out || jsonb_build_object('t_count_capped_3000', round(extract(epoch FROM clock_timestamp()-t)*1000));

  ---------------------------------------------------------------- 6. candidate E: europe count capped
  t := clock_timestamp();
  PERFORM count(*) FROM (
    SELECT 1 FROM public.leads l
     WHERE l.geom IS NOT NULL AND l.geom && ST_MakeEnvelope(-10, 35, 30, 60, 4326)
     LIMIT 3001
  ) x;
  out := out || jsonb_build_object('t_count_eu_capped_3000', round(extract(epoch FROM clock_timestamp()-t)*1000));

  ---------------------------------------------------------------- 7. plans for the candidates
  plan := '';
  FOR r IN EXECUTE 'EXPLAIN (ANALYZE, BUFFERS) SELECT count(*) FROM (SELECT 1 FROM public.leads l WHERE l.geom IS NOT NULL AND l.geom && ' || env_w || ' LIMIT 3001) x' LOOP
    plan := plan || r."QUERY PLAN" || E'\n';
  END LOOP;
  out := out || jsonb_build_object('plan_count_capped', plan);

  plan := '';
  FOR r IN EXECUTE 'EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM public.leads WHERE geom IS NOT NULL AND geom && ' || env_w || ' ORDER BY id LIMIT 1500' LOOP
    plan := plan || r."QUERY PLAN" || E'\n';
  END LOOP;
  out := out || jsonb_build_object('plan_leads_orderby', plan);

  ---------------------------------------------------------------- 8. visibility map / index-only viability
  out := out || jsonb_build_object(
    'relallvisible', (SELECT relallvisible FROM pg_class WHERE oid = 'public.leads'::regclass),
    'relpages',      (SELECT relpages      FROM pg_class WHERE oid = 'public.leads'::regclass),
    'explain_estimate_sample', c1
  );

  RETURN out;
END;
$$;

REVOKE ALL ON FUNCTION public.laas_diag() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.laas_diag() TO anon, authenticated;
