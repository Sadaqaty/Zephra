-- LAAS 050 — location lookup RPCs for country/city explorer navigation
--
-- Adds read-only RPCs so the frontend can build cascading location
-- dropdowns (Country → City) and fly the map to a selected area.
-- All functions are STABLE, SECURITY DEFINER, and only expose
-- non-sensitive location metadata (no contact fields).
-- ==============================================================================

-- Distinct countries that have leads.
CREATE OR REPLACE FUNCTION public.get_countries()
RETURNS TABLE (c text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
    SELECT DISTINCT l.country
    FROM public.leads l
    WHERE l.country IS NOT NULL AND btrim(l.country) <> ''
    ORDER BY l.country;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_countries() TO anon, authenticated;

-- Distinct cities within a country.
CREATE OR REPLACE FUNCTION public.get_cities(p_country text DEFAULT NULL)
RETURNS TABLE (ct text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_country IS NULL OR btrim(p_country) = '' THEN
    RETURN QUERY
      SELECT DISTINCT l.city
      FROM public.leads l
      WHERE l.city IS NOT NULL AND btrim(l.city) <> ''
      ORDER BY l.city;
  ELSE
    RETURN QUERY
      SELECT DISTINCT l.city
      FROM public.leads l
      WHERE l.country = p_country
        AND l.city IS NOT NULL AND btrim(l.city) <> ''
      ORDER BY l.city;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_cities(text) TO anon, authenticated;

-- Bounding box for a country (and optionally a city) so the map can fly there.
-- Returns a single row: { south, west, north, east } or NULL when no leads exist.
CREATE OR REPLACE FUNCTION public.get_location_bounds(p_country text DEFAULT NULL, p_city text DEFAULT NULL)
RETURNS TABLE (south double precision, west double precision, north double precision, east double precision)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_where text := 'latitude IS NOT NULL AND longitude IS NOT NULL';
BEGIN
  IF p_country IS NOT NULL AND btrim(p_country) <> '' THEN
    v_where := v_where || format(' AND country = %L', p_country);
  END IF;
  IF p_city IS NOT NULL AND btrim(p_city) <> '' THEN
    v_where := v_where || format(' AND city = %L', p_city);
  END IF;

  RETURN QUERY EXECUTE
    'SELECT MIN(latitude)::double precision, MIN(longitude)::double precision, ' ||
    '       MAX(latitude)::double precision, MAX(longitude)::double precision ' ||
    'FROM public.leads WHERE ' || v_where;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_location_bounds(text, text) TO anon, authenticated;
