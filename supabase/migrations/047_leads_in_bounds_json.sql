-- LAAS 047 — VIEWPORT RPC THAT RETURNS THE WHOLE BOX IN ONE RESPONSE
--
-- Why a second function instead of tuning the existing one
--
--   PostgREST caps EVERY response at the project's `db-max-rows`, which
--   Supabase ships at 1000. That cap is applied on top of p_limit, so asking
--   for 1500 or 5000 rows still yields 1000. Measured on the live project:
--
--     p_limit   100   500  1000  1500  5000
--     rows      100   500  1000  1000  1000        <- 0-999/* in content-range
--
--   No migration clamps it: 013 allows up to 5000. It is purely PostgREST.
--
--   A function that RETURNS json comes back as a single row whose payload is
--   the array, so the row cap does not apply to the rows INSIDE it. That is
--   what lets one request carry an entire viewport.
--
-- Why this matters
--
--   get_leads_in_bounds also has no ORDER BY, on purpose — 013 removed it
--   because sorting a viewport cost 9-21s against a 3s statement timeout.
--   Without an ORDER BY the LIMIT picks an arbitrary subset, so each call
--   showed 1000 randomly chosen pins out of the thousands actually in view,
--   and *which* 1000 changed as the map moved. Realistic viewports are over
--   the cap at every zoom level that matters (measured: Lahore z13 = 1091,
--   Islamabad z11 = 1932, the default z6 view = 11134).
--
--   Together those two facts are why pins went missing and why they reshuffled
--   on every small pan.
--
-- Preserved from 013: the predicate is still built with format(%L) literals so
-- PostgreSQL's own statistics pick the plan, and there is still no ORDER BY —
-- the fast GiST plan is the whole point of that migration.
--
-- `place_id` is deliberately absent: nothing on the map reads it (it is only
-- used as a React key for purchased leads, which come from order_leads), and
-- at ~30 high-entropy characters per row it was a third of the gzipped payload.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.get_leads_in_bounds_json(
  min_lat    double precision,
  min_lng    double precision,
  max_lat    double precision,
  max_lng    double precision,
  p_category text    DEFAULT NULL,
  p_limit    integer DEFAULT 15000
)
RETURNS json
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 15000), 1), 20000);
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
         WHERE ' || v_where || '
         LIMIT ' || v_limit::text || '
      ) s'
    INTO v_json;

  RETURN v_json;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_leads_in_bounds_json(double precision, double precision, double precision, double precision, text, integer)
  TO anon, authenticated;
