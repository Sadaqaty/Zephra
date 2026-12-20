-- LAAS 016 — EXPLAIN count(*) SO THE PLAN HAS A PREDICTABLE ROOT
--
-- 015's fallback mis-read the plan. `EXPLAIN SELECT 1 FROM ...` has NO
-- aggregate, so for a wide viewport the whole plan is:
--
--   Seq Scan on leads l  (cost=... rows=210729 width=4)
--     Filter: ((geom IS NOT NULL) AND (geom && '...'))
--
-- ...one line with `rows=` and one without. No line contains `->`, so the
-- fallback took `v_n` from the LAST line (the Filter, which has no rows=) and
-- got 0. 0 <= 1000 meant "small viewport, count it exactly" -> full 343 MB
-- scan -> timeout.
--
-- Wrapping the query in count(*) guarantees a two-level plan:
--
--   Aggregate                       rows=1     <- useless
--     ->  <scan>                    rows=N     <- ALWAYS the filtered estimate
--           ->  Bitmap Index Scan   rows=M     <- index cond only, do NOT use
--
-- The Aggregate's single child is the only node whose rows figure already
-- includes every filter, so "first line containing `->`" is now correct for
-- every plan shape (Seq Scan, Bitmap Heap Scan, Bitmap Or, ...).
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.laas_diag_bounds(
  p_min_lat double precision, p_min_lng double precision,
  p_max_lat double precision, p_max_lng double precision,
  p_category text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '300s'
AS $$
DECLARE
  v_cat    text   := NULLIF(btrim(COALESCE(p_category, '')), '');
  v_where  text;
  v_line   text;
  v_plan   text   := '';
  v_first  bigint := 0;
  v_child  bigint := 0;
  v_max    bigint := 0;
  v_n      bigint := 0;
  v_seen   boolean := false;
  v_got    boolean := false;
  v_true   bigint := 0;
BEGIN
  IF v_cat IS NOT NULL AND v_cat = 'All Categories' THEN
    v_cat := NULL;
  END IF;

  v_where := format(
    'l.geom IS NOT NULL AND l.geom && ST_MakeEnvelope(%L::double precision, %L::double precision, %L::double precision, %L::double precision, 4326)',
    p_min_lng, p_min_lat, p_max_lng, p_max_lat);
  IF v_cat IS NOT NULL THEN
    v_where := v_where || format(
      ' AND (l.standard_category = %L OR l.main_category = %L)', v_cat, v_cat);
  END IF;

  FOR v_line IN EXECUTE 'EXPLAIN SELECT count(*) FROM public.leads l WHERE ' || v_where LOOP
    v_plan := v_plan || v_line || E'\n';
    v_n    := COALESCE(substring(v_line FROM 'rows=(\d+)')::bigint, 0);

    IF (NOT v_seen) AND v_n > 0 THEN
      v_first := v_n;   -- the Aggregate root (rows=1 for count(*)) is skipped
      v_seen  := true;
    END IF;
    -- first line containing `->` = the Aggregate's child = filtered estimate
    IF (NOT v_got) AND position('->' in v_line) > 0 THEN
      v_child := v_n;
      v_got   := true;
    END IF;
    IF v_n > v_max THEN
      v_max := v_n;
    END IF;
  END LOOP;

  -- Ground truth (slow on a wide viewport; this is a diagnostic only).
  EXECUTE 'SELECT count(*) FROM public.leads l WHERE ' || v_where INTO v_true;

  RETURN jsonb_build_object(
    'where',       v_where,
    'first_rows',  v_first,
    'first_child', v_child,
    'max_rows',    v_max,
    'true_count',  v_true,
    'plan',        v_plan
  );
END;
$$;

REVOKE ALL ON FUNCTION public.laas_diag_bounds(double precision, double precision, double precision, double precision, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.laas_diag_bounds(double precision, double precision, double precision, double precision, text) TO anon, authenticated;

-- ------------------------------------------------------------------
-- The actual fix.
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.count_leads_in_bounds(
  min_lat    double precision,
  min_lng    double precision,
  max_lat    double precision,
  max_lng    double precision,
  p_category text DEFAULT NULL
)
RETURNS bigint
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cat   text   := NULLIF(btrim(COALESCE(p_category, '')), '');
  v_where text;
  v_line  text;
  v_rows  bigint := 0;
  v_n     bigint := 0;
  v_got   boolean := false;
  v_exact bigint := 0;
BEGIN
  IF v_cat IS NOT NULL AND v_cat = 'All Categories' THEN
    v_cat := NULL;
  END IF;

  v_where := format(
    'l.geom IS NOT NULL AND l.geom && ST_MakeEnvelope(%L::double precision, %L::double precision, %L::double precision, %L::double precision, 4326)',
    min_lng, min_lat, max_lng, max_lat);

  IF v_cat IS NOT NULL THEN
    v_where := v_where || format(
      ' AND (l.standard_category = %L OR l.main_category = %L)', v_cat, v_cat);
  END IF;

  -- 1. The planner's row estimate. Planning only, no rows fetched (~9 ms).
  --    count(*) gives a two-level plan; the Aggregate's single child is the
  --    only node whose `rows=` already includes every filter.
  FOR v_line IN EXECUTE 'EXPLAIN SELECT count(*) FROM public.leads l WHERE ' || v_where LOOP
    v_n := COALESCE(substring(v_line FROM 'rows=(\d+)')::bigint, 0);
    IF (NOT v_got) AND position('->' in v_line) > 0 THEN
      v_rows := v_n;
      v_got  := true;
    END IF;
  END LOOP;

  -- No child (should not happen with count(*)) -> assume the worst and
  -- return 0 rather than accidentally triggering an exact full-table count.
  IF NOT v_got THEN
    RETURN 0;
  END IF;

  -- 2. Small viewport -> count exactly (index-driven, ~0.4 s at this size).
  --    Large viewport -> counting would read most of a 343 MB table
  --    (measured 9.5-21 s against a 3 s timeout), so return the estimate.
  IF v_rows <= 1000 THEN
    EXECUTE 'SELECT count(*) FROM public.leads l WHERE ' || v_where INTO v_exact;
    RETURN v_exact;
  END IF;

  RETURN v_rows;
END;
$$;

GRANT EXECUTE ON FUNCTION public.count_leads_in_bounds(double precision, double precision, double precision, double precision, text)
  TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
