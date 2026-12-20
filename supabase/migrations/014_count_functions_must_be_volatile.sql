-- LAAS 014 — EXPLAIN REQUIRES A VOLATILE FUNCTION
--
-- 013 moved the two counting RPCs onto the planner's own row estimate, but
-- PostgreSQL refuses EXPLAIN inside a non-volatile function:
--   SQLSTATE 0A000 "EXPLAIN is not allowed in a non-volatile function"
-- Both functions are pure reads that touch no data (EXPLAIN is planning-only
-- here — no rows are fetched), so VOLATILE is a safe, honest-enough marking:
-- it only means PostgREST will not assume the result is constant within a
-- statement, which is exactly what we want for a viewport count anyway.
--
-- get_leads_in_bounds does not use EXPLAIN and stays STABLE.
-- ------------------------------------------------------------------------------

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

  -- 1. Planner's row estimate. Planning only, no rows fetched (~9 ms).
  --    Take the largest rows= in the plan tree — the Aggregate above the scan
  --    node always reports rows=1.
  FOR v_line IN EXECUTE 'EXPLAIN SELECT 1 FROM public.leads l WHERE ' || v_where LOOP
    v_n := COALESCE(substring(v_line FROM 'rows=(\d+)')::bigint, 0);
    IF v_n > v_rows THEN
      v_rows := v_n;
    END IF;
  END LOOP;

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

-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.count_leads_in_polygon(p_geojson jsonb)
RETURNS bigint
LANGUAGE plpgsql
VOLATILE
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

  -- Hoisted: was evaluated once per candidate row (211k times wide).
  v_is_rect := ST_Equals(v_poly, ST_Envelope(v_poly));
  v_ewkt    := ST_AsEWKT(v_poly);

  -- Inlined as a literal so the planner gets real selectivity for it.
  v_where := format('l.geom IS NOT NULL AND l.geom && ST_GeomFromEWKT(%L)', v_ewkt);

  ------------------------------------------------------------- rectangular --
  -- For a rectangle the bbox test IS the polygon test, so this is exactly the
  -- viewport count and gets the same estimate fast path.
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

  ------------------------------------------------------------ real geometry --
  -- GiST bbox prefilter first, spheroid point-in-polygon only for the rows
  -- that survive it. Fences cover a neighbourhood or city, so that set is
  -- small by construction.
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

NOTIFY pgrst, 'reload schema';
