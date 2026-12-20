-- LAAS 013 — FIX THE VIEWPORT RPCs THAT BLOW THE 3s API STATEMENT TIMEOUT
--
-- Measured on the live project (211,243 rows, 343 MB, 2097 bytes/row, GiST
-- index that cannot do index-only scans):
--
--   * PostgREST hands p_category to the function as a *parameter*. PostgreSQL
--     therefore cannot fold `p_category IS NULL`, and it estimates
--     `standard_category = p_category` at 1/ndistinct (~0.07%) instead of the
--     real value (Dentist alone is 11.7%). The plan it picks for a large
--     viewport is a full sequential scan reading 20,955 pages off disk:
--     9.5-21 seconds against a 3 second timeout.
--   * `ORDER BY l.id` makes it worse: the sort forces a complete scan even
--     when LIMIT is 1500.
--
-- Fixes
--   1. Build the predicate with format(%L) literals so PostgreSQL's own
--      statistics for the real category value choose the plan.
--   2. Drop ORDER BY. LIMIT can then stop at the first N matches instead of
--      sorting the whole viewport; the N returned out of 211k rows is an
--      arbitrary subset either way, so nothing of value is lost.
--   3. count_leads_in_bounds answers large viewports from the planner's own
--      row estimate (EXPLAIN is planning-only, ~9 ms). Measured error: 0.03%
--      on the world bbox, 2.4% on a regional one. Viewports estimated at
--      <= 1000 rows are still counted exactly (~0.4 s).
--   4. count_leads_in_polygon hoists the rectangle test out of the per-row
--      predicate (it ran once per row, i.e. 211k times) and inlines the
--      geometry as a literal so the planner can cost it properly.
--   5. Drops the laas_diag() helper that was used to find all of this.
-- ------------------------------------------------------------------------------

-- ============================================================================
-- 1. get_leads_in_bounds — masked rows for the current viewport
-- ============================================================================
DROP FUNCTION IF EXISTS public.get_leads_in_bounds(
  double precision, double precision, double precision, double precision, text, integer);

CREATE FUNCTION public.get_leads_in_bounds(
  min_lat    double precision,
  min_lng    double precision,
  max_lat    double precision,
  max_lng    double precision,
  p_category text    DEFAULT NULL,
  p_limit    integer DEFAULT 1000
)
RETURNS TABLE (
  id                bigint,
  place_id          text,
  name              text,
  main_category     text,
  standard_category text,
  rating            text,
  reviews           text,
  latitude          text,
  longitude         text,
  city              text,
  country           text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 1000), 1), 5000);
  v_cat   text   := NULLIF(btrim(COALESCE(p_category, '')), '');
  v_where text;
BEGIN
  IF v_cat IS NOT NULL AND v_cat = 'All Categories' THEN
    v_cat := NULL;
  END IF;

  -- Inlined as literals on purpose: see header note 1.
  v_where := format(
    'l.geom IS NOT NULL AND l.geom && ST_MakeEnvelope(%L::double precision, %L::double precision, %L::double precision, %L::double precision, 4326)',
    min_lng, min_lat, max_lng, max_lat);

  IF v_cat IS NOT NULL THEN
    v_where := v_where || format(
      ' AND (l.standard_category = %L OR l.main_category = %L)', v_cat, v_cat);
  END IF;

  -- No ORDER BY: see header note 2.
  RETURN QUERY EXECUTE
    'SELECT l.id, l.place_id, l.name, l.main_category, l.standard_category,
            l.rating, l.reviews, l.latitude, l.longitude, l.city, l.country
       FROM public.leads l
      WHERE ' || v_where || '
      LIMIT ' || v_limit::text;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_leads_in_bounds(double precision, double precision, double precision, double precision, text, integer)
  TO anon, authenticated;

-- ============================================================================
-- 2. count_leads_in_bounds — "N in view" badge
-- ============================================================================
DROP FUNCTION IF EXISTS public.count_leads_in_bounds(
  double precision, double precision, double precision, double precision, text);

CREATE FUNCTION public.count_leads_in_bounds(
  min_lat    double precision,
  min_lng    double precision,
  max_lat    double precision,
  max_lng    double precision,
  p_category text DEFAULT NULL
)
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cat   text   := NULLIF(btrim(COALESCE(p_category, '')), '');
  v_where text;
  v_line  text;
  v_rows  bigint := 0;
  v_n     bigint := 0;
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

  -- 1. What the planner thinks this predicate matches. Planning only, no rows
  --    are touched: ~9 ms measured. Take the largest rows= in the plan tree
  --    (the scan node; the Aggregate above it always says rows=1).
  FOR v_line IN EXECUTE 'EXPLAIN SELECT 1 FROM public.leads l WHERE ' || v_where LOOP
    v_n := COALESCE(substring(v_line FROM 'rows=(\d+)')::bigint, 0);
    IF v_n > v_rows THEN
      v_rows := v_n;
    END IF;
  END LOOP;

  -- 2. Small viewport -> count exactly (index-driven, ~0.4 s at this size).
  --    Large viewport -> counting would have to read most of a 343 MB table
  --    (measured 9.5-21 s), so return the estimate instead. It is a display
  --    badge and a slider cap; GiST estimates were 0.03-2.4% off here.
  IF v_rows <= 1000 THEN
    EXECUTE 'SELECT count(*) FROM public.leads l WHERE ' || v_where INTO v_exact;
    RETURN v_exact;
  END IF;

  RETURN v_rows;
END;
$$;

GRANT EXECUTE ON FUNCTION public.count_leads_in_bounds(double precision, double precision, double precision, double precision, text)
  TO anon, authenticated;

-- ============================================================================
-- 3. count_leads_in_polygon — live count while drawing a fence
-- ============================================================================
DROP FUNCTION IF EXISTS public.count_leads_in_polygon(jsonb);

CREATE FUNCTION public.count_leads_in_polygon(p_geojson jsonb)
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_poly    geometry;
  v_is_rect boolean;
  v_ewkt    text;
  v_where   text;
  v_line    text;
  v_rows    bigint := 0;
  v_n       bigint := 0;
  v_exact   bigint := 0;
BEGIN
  IF p_geojson IS NULL THEN
    RETURN 0;
  END IF;

  BEGIN
    v_poly := ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON(p_geojson::text), 4326));
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Invalid GeoJSON polygon';
  END;

  -- Hoisted out of the per-row predicate: it used to be evaluated once per
  -- candidate row (211k times on a wide viewport) even though it never
  -- depends on the row.
  v_is_rect := ST_Equals(v_poly, ST_Envelope(v_poly));
  v_ewkt    := ST_AsEWKT(v_poly);

  -- Inlined as a literal so the planner gets real selectivity for it (a
  -- plpgsql variable arrives as an unknown Param and costs the same way the
  -- category parameter did).
  v_where := format('l.geom IS NOT NULL AND l.geom && ST_GeomFromEWKT(%L)', v_ewkt);

  ---------------------------------------------------------------- rectangular
  -- The bbox test IS the polygon test, so this is exactly the viewport count
  -- and gets the same estimate fast path.
  IF v_is_rect THEN
    FOR v_line IN EXECUTE 'EXPLAIN SELECT 1 FROM public.leads l WHERE ' || v_where LOOP
      v_n := COALESCE(substring(v_line FROM 'rows=(\d+)')::bigint, 0);
      IF v_n > v_rows THEN
        v_rows := v_n;
      END IF;
    END LOOP;

    IF v_rows <= 1000 THEN
      EXECUTE 'SELECT count(*) FROM public.leads l WHERE ' || v_where INTO v_exact;
      RETURN v_exact;
    END IF;

    RETURN v_rows;
  END IF;

  ------------------------------------------------------------- real geometry
  -- Bbox prefilter first (GiST), spheroid point-in-polygon only for the
  -- rows that survive it. Fences are drawn over a neighbourhood or city, so
  -- that set is small by construction.
  EXECUTE
    'SELECT count(*) FROM public.leads l
      WHERE ' || v_where || '
        AND ST_Covers(ST_GeomFromEWKT(' || quote_literal(v_ewkt) || ')::geography,
                      l.geom::geography)'
    INTO v_exact;

  RETURN COALESCE(v_exact, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.count_leads_in_polygon(jsonb) TO authenticated;

-- ============================================================================
-- 4. Drop the diagnostic helper + refresh PostgREST's schema cache
-- ============================================================================
DROP FUNCTION IF EXISTS public.laas_diag();

NOTIFY pgrst, 'reload schema';
