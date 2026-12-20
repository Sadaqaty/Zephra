-- LAAS 042 — ORDER #2 DELIVERED LEADS FROM THE WRONG CONTINENT
--
-- Order #2 was placed against a Pakistan polygon (63.54-72.11 E,
-- 22.57-36.08 N) yet its 19 delivered snapshots contain 'Brisbane',
-- 'Jumeirah Lakes Towers' and eight Australian +61 phone numbers. The sort
-- is exonerated (041: top-19 by rating is 19/19 phone-ok, better than an
-- unsorted draw), so the fault is in the polygon predicate itself.
--
-- fulfil_order's WHERE clause reads:
--
--     v_poly IS NULL
--     OR l.geom IS NULL                      <-- bypasses the filter entirely
--     OR ( bbox AND ST_Covers(...) )
--
-- The middle disjunct means every lead with a NULL geometry is delivered
-- regardless of the requested territory -- so if the globally highest-rated
-- rows happen to be unmapped, they displace the in-polygon rows and the
-- customer pays for whatever those rows are. That is the leading suspect.
--
-- This reports, per delivered lead of order #2: where the row says it is
-- (latitude/longitude), where its geometry actually is, whether that
-- geometry even intersects the order's polygon, and -- decisively -- whether
-- the row would have passed the predicate fulfil_order used. Plus the count
-- of NULL-geometry leads available to that bypass, since that number sizes
-- the hole.
--
-- Read-only. Dropped in 043 along with every other diagnostic.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.laas_diag_order_geometry(p_order_id bigint DEFAULT 2)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_poly    geometry := NULL;
  v_rows    jsonb    := '[]'::jsonb;
  v_nullgeom bigint  := 0;
  v_inpoly  bigint  := 0;
  v_total   bigint   := 0;
BEGIN
  SELECT ST_Force2D(ST_SetSRID(
           ST_GeomFromGeoJSON(
             CASE WHEN o.polygon_geojson ? 'geometry'
                  THEN o.polygon_geojson->'geometry'
                  ELSE o.polygon_geojson
             END::text
           ), 4326))
    INTO v_poly
    FROM public.orders o
   WHERE o.id = p_order_id;

  IF v_poly IS NULL THEN
    RETURN jsonb_build_object('error', 'no polygon on order', 'order', p_order_id);
  END IF;

  -- How wide is the bypass? Every one of these rows is deliverable to ANY
  -- territory request, because l.geom IS NULL short-circuits the filter.
  SELECT count(*) INTO v_nullgeom FROM public.leads WHERE geom IS NULL;

  -- How many rows the polygon itself legitimately owns?
  SELECT count(*)
    INTO v_inpoly
    FROM public.leads l
   WHERE l.geom IS NOT NULL
     AND l.geom && v_poly
     AND ST_Covers(v_poly::geography, l.geom::geography);

  SELECT count(*) INTO v_total FROM public.leads;

  -- Per delivered lead: what it claims, where its geometry sits, and which
  -- branch of the predicate let it through.
  SELECT COALESCE(jsonb_agg(x ORDER BY x->>'id'), '[]'::jsonb)
    INTO v_rows
  FROM (
    SELECT jsonb_build_object(
             'id',            ol.lead_id,
             'name',          left(COALESCE(ol.lead_snapshot->>'name', '?'), 30),
             'lat',           ol.lead_snapshot->>'latitude',
             'lng',           ol.lead_snapshot->>'longitude',
             'geom_is_null',  (l.geom IS NULL),
             'geom_xy',       CASE WHEN l.geom IS NULL THEN NULL
                                   ELSE round(ST_X(l.geom)::numeric, 3) || ',' ||
                                        round(ST_Y(l.geom)::numeric, 3) END,
             'bbox_hit',      (l.geom IS NOT NULL AND l.geom && v_poly),
             'covers',        (l.geom IS NOT NULL
                               AND ST_Covers(v_poly::geography, l.geom::geography)),
             'passed_filter', (l.geom IS NULL
                               OR (l.geom && v_poly
                                   AND ST_Covers(v_poly::geography, l.geom::geography)))
           ) AS x
      FROM public.order_leads ol
      LEFT JOIN public.leads l ON l.id = ol.lead_id
     WHERE ol.order_id = p_order_id
  ) s;

  RETURN jsonb_build_object(
    'order',               p_order_id,
    'leads_total',         v_total,
    'leads_null_geom',     v_nullgeom,
    'leads_in_polygon',    v_inpoly,
    'delivered',           v_rows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.laas_diag_order_geometry(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laas_diag_order_geometry(bigint) TO authenticated;

NOTIFY pgrst, 'reload schema';
