-- LAAS 051 — fix get_countries/get_cities column ambiguity (050 had RETURNS TABLE
-- output columns named `country`/`city` which clashed with the leads table columns).
-- Replaces the functions with non-conflicting output column names (`c` / `ct`).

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
