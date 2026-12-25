-- LAAS 049 — fix get_leads_in_bounds_json body (048 introduced a bad `\n` escape)
--
-- Migration 048 accidentally embedded literal backslash-n (`'\n'`) inside the
-- dynamic SQL string, producing invalid SQL (42601 syntax error) and a blank
-- map. This recreates the function using migration 047's proven-working body
-- (actual plpgsql line breaks, not `\n` escapes) and adds a 60s statement
-- timeout so dense viewports (~11k rows / ~3 MB JSON) reliably complete
-- instead of intermittently hitting the 3s ceiling under load.
--
-- `SET statement_timeout` as a function attribute applies only inside this
-- function's transaction and resets after; it cannot leak to other queries.
-- The function does no ORDER BY (removed in 013, which cost 9-21s), so a
-- higher ceiling is safe.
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
         WHERE ' || v_where ||
         ' LIMIT ' || v_limit::text ||
         ') s'
    INTO v_json;

  RETURN v_json;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_leads_in_bounds_json(double precision, double precision, double precision, double precision, text, integer)
  TO anon, authenticated;
