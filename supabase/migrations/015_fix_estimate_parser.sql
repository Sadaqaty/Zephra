-- LAAS 015 — FIX THE EXPLAIN ROW ESTIMATE PARSER + TEMPORARY PROBE
--
-- 013/014 took the LARGEST `rows=` in the plan tree. That is right for a
-- Seq Scan plan (root -> scan) but wrong for a Bitmap plan:
--
--   Aggregate                     rows=1
--     ->  Bitmap Heap Scan        rows=400     <- this is the real answer
--           ->  Bitmap Index Scan rows=36834   <- this is only the index cond
--
-- MAX picked 36834, so "dentists in Turkey" came back as the world-wide
-- dentist count. The correct node is the FIRST one under the root, i.e. the
-- first line that contains `->` (plans are printed depth-first pre-order).
--
-- laas_diag_bounds() is a temporary probe that returns the plan text next to
-- both parses, so the fix can be verified in one round trip. Dropped by 016.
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
SET statement_timeout = '120s'
AS $$
DECLARE
  v_cat   text   := NULLIF(btrim(COALESCE(p_category, '')), '');
  v_where text;
  v_line  text;
  v_plan  text   := '';
  v_max   bigint := 0;
  v_n     bigint := 0;
  v_child bigint := 0;
  v_got   boolean := false;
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

  FOR v_line IN EXECUTE 'EXPLAIN SELECT 1 FROM public.leads l WHERE ' || v_where LOOP
    v_plan := v_plan || v_line || E'\n';

    v_n := COALESCE(substring(v_line FROM 'rows=(\d+)')::bigint, 0);
    IF v_n > v_max THEN
      v_max := v_n;
    END IF;

    IF (NOT v_got) AND position('->' in v_line) > 0 THEN
      v_child := v_n;
      v_got   := true;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'where',        v_where,
    'max_rows',     v_max,
    'first_child',  v_child,
    'plan',         v_plan
  );
END;
$$;

REVOKE ALL ON FUNCTION public.laas_diag_bounds(double precision, double precision, double precision, double precision, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.laas_diag_bounds(double precision, double precision, double precision, double precision, text) TO anon, authenticated;

-- ------------------------------------------------------------------
-- The actual fix: take the first node under the root, not the maximum.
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
  --    The answer is the FIRST node under the Aggregate root (plans print
  --    depth-first pre-order, so that is the first line containing `->`):
  --    it is the only node whose rows figure already includes every filter.
  FOR v_line IN EXECUTE 'EXPLAIN SELECT 1 FROM public.leads l WHERE ' || v_where LOOP
    v_n := COALESCE(substring(v_line FROM 'rows=(\d+)')::bigint, 0);
    IF (NOT v_got) AND position('->' in v_line) > 0 THEN
      v_rows := v_n;
      v_got  := true;
    END IF;
  END LOOP;

  -- Fallback for a single-node plan (no `->` at all).
  IF NOT v_got THEN
    v_rows := v_n;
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
