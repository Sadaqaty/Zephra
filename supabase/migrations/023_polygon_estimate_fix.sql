-- LAAS 023 — count_leads_in_polygon GETS THE SAME ESTIMATE FIX AS 013-021
--
-- 014 hoisted the rectangle test and inlined the geometry, but kept the
-- "largest rows= in the plan" parser that 015/016 proved wrong:
--   * it picks the Bitmap Index Scan's index-cond figure instead of the
--     scan's filtered figure (36834 instead of 428 for "dentists in Turkey");
--   * on a Seq Scan plan it finds no `->` line at all and reads 0, which
--     then looks like "small viewport" and triggers a full 343 MB count.
--
-- Same two-level shape as count_leads_in_bounds: EXPLAIN count(*) so the
-- Aggregate's single child always carries the fully-filtered estimate, take
-- the FIRST line containing `->`, and only count for real at <= 1000 rows.
--
-- Unlike count_leads_in_bounds there is no category to intersect, so the
-- estimate is used directly.
-- ------------------------------------------------------------------------------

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
  v_got     boolean := false;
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

  ------------------------------------------------- rectangular fences -----
  -- The bbox test IS the polygon test, so this is exactly the viewport count.
  IF v_is_rect THEN
    FOR v_line IN EXECUTE 'EXPLAIN SELECT count(*) FROM public.leads l WHERE ' || v_where LOOP
      v_n := COALESCE(substring(v_line FROM 'rows=(\d+)')::bigint, 0);
      IF (NOT v_got) AND position('->' in v_line) > 0 THEN
        v_rows := v_n;
        v_got  := true;
      END IF;
    END LOOP;

    IF NOT v_got THEN
      RETURN 0;
    END IF;

    IF v_rows <= 1000 THEN
      EXECUTE 'SELECT count(*) FROM public.leads l WHERE ' || v_where INTO v_exact;
      RETURN v_exact;
    END IF;

    RETURN v_rows;
  END IF;

  --------------------------------------------------------- real geometry --
  -- GiST bbox prefilter first, spheroid point-in-polygon only for the rows
  -- that survive it. Fences cover a neighbourhood or city, so that set is
  -- small by construction and the exact count is affordable.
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
