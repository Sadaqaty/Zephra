-- LAAS 025 — ACCEPT A GEOJSON FEATURE, NOT JUST A BARE POLYGON
--
-- The fence drawing UI posts the shape as
--   { type: "Feature", properties: {}, geometry: { type: "Polygon", ... } }
-- and 013-023 handed that straight to ST_GeomFromGeoJSON, which raised
-- 'Invalid GeoJSON polygon' (P0001) -> HTTP 400 on every live count while
-- drawing. The panel then never left its "Leads inside —" placeholder.
--
-- Unwrap Feature here rather than changing the client: a fence saved by an
-- older build, a paste from QGIS/geojson.io, or a future caller all arrive
-- in one of these three shapes, and the database should accept all of them.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.count_leads_in_polygon(p_geojson jsonb)
RETURNS bigint
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_obj     jsonb;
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

  -- Accept bare geometry, Feature, or FeatureCollection-with-one-feature.
  v_obj := p_geojson;
  IF COALESCE(v_obj ->> 'type', '') = 'Feature' THEN
    v_obj := v_obj -> 'geometry';
  ELSIF COALESCE(v_obj ->> 'type', '') = 'FeatureCollection' THEN
    v_obj := (v_obj -> 'features' -> 0) -> 'geometry';
  END IF;

  IF v_obj IS NULL OR COALESCE(v_obj ->> 'type', '') <> 'Polygon' THEN
    RAISE EXCEPTION 'Invalid GeoJSON polygon';
  END IF;

  BEGIN
    v_poly := ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON(v_obj::text), 4326));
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
