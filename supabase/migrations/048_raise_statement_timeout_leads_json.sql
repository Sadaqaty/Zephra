-- LAAS 048 — give get_leads_in_bounds_json a comfortable statement timeout
--
-- The function runs a plain GiST index scan + LIMIT + json_agg (no ORDER BY —
-- that was deliberately removed in migration 013 because sorting cost 9-21s).
-- Materialising a dense viewport (~11k rows / ~3 MB of JSON) takes about 2-3s,
-- which sits right on top of the project's 3s statement timeout. Under load
-- (StrictMode double-mount fires two requests at once) it intermittently
-- cancels with 57014 "canceling statement due to statement timeout", which left
-- the map blank.
--
-- SET LOCAL only applies inside this function's transaction and resets after,
-- so it cannot leak a longer timeout to other queries. This function does no
-- sorting, so a higher ceiling is safe.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.get_leads_in_bounds_json(
  min_lat    double precision,
  min_lng    double precision,
  max_lat    double precision,
  max_lng    double precision,
  p_category text    DEFAULT NULL,
  p_limit    integer DEFAULT 20000
)
RETURNS json
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '60s'
AS $$
DECLARE
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 20000), 1), 20000);
  v_cat   text   := NULLIF(btrim(COALESCE(p_category, '')), '');
  v_where text;
  v_json  json;
BEGIN
  IF v_cat IS NOT NULL AND v_cat = 'All Categories' THEN
    v_cat := NULL;
  END IF;

  -- Inlined as literals on purpose: see header note 1 of migration 013.
  v_where := format(
    'l.geom IS NOT NULL AND l.geom && ST_MakeEnvelope(%L::double precision, %L::double precision, %L::double precision, %L::double precision, 4326)',
    min_lng, min_lat, max_lng, max_lat);

  IF v_cat IS NOT NULL THEN
    v_where := v_where || format(
      ' AND (l.standard_category = %L OR l.main_category = %L)', v_cat, v_cat);
  END IF;

  -- No ORDER BY: see header note 2 of migration 013.
  EXECUTE
    'SELECT COALESCE(json_agg(json_build_object(
        ''id'', id,
        ''name'', name,
        ''main_category'', main_category,
        ''standard_category'', standard_category,
        ''rating'', rating,
        ''reviews'', reviews,
        ''latitude'', latitude,
        ''longitude'', longitude,
        ''city'', city,
        ''country'', country
      )), ''[]''::json)
      FROM (
        SELECT id, name, main_category, standard_category, rating, reviews,
               latitude, longitude, city, country
          FROM public.leads l
         WHERE ' || v_where || '\n         LIMIT ' || v_limit::text || '\n      ) s'
    INTO v_json;

  RETURN v_json;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_leads_in_bounds_json(double precision, double precision, double precision, double precision, text, integer)
  TO anon, authenticated;
